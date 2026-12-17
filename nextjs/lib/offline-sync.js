import {createHash} from 'node:crypto';
import {query,transaction} from './db.js';
import {billingStatus,assertWriteAllowed} from './billing.js';
import {InputError,field,phone,entryInput,id} from './validation.js';
export const OFFLINE_HISTORY_LIMIT=500;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const opKey=v=>{if(typeof v!=='string'||!uuid.test(v))throw new InputError('Invalid offline operation.');return v.toLowerCase();};
const fingerprint=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
export async function offlineSnapshot(user){
 const billing=await billingStatus(user);
 const snapshot=await transaction(async c=>{
  await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows:customers}=await c.query("SELECT c.id,c.name,c.phone,c.address,COALESCE(SUM(CASE WHEN e.kind='credit' THEN e.total ELSE -e.total END),0) AS balance,COALESCE(SUM(e.total) FILTER(WHERE e.kind='credit'),0) AS credit,COALESCE(SUM(e.total) FILTER(WHERE e.kind='payment'),0) AS payment,COUNT(e.id) AS entry_count,MAX(e.entry_date)::text AS last_activity FROM du_customers c LEFT JOIN du_entries e ON e.customer_id=c.id AND e.user_id=c.user_id AND e.deleted_at IS NULL WHERE c.user_id=$1 AND c.deleted_at IS NULL GROUP BY c.id ORDER BY c.name",[user.id]);
  if(customers.length>5000)throw new InputError('This shop has too many customers for the offline copy.');
  const {rows:entries}=await c.query(`SELECT e.id,e.customer_id,e.kind,e.total,e.balance_after,e.version,e.entry_date::text AS entry_date,e.note,c.name AS customer_name,c.phone AS customer_phone,COALESCE((SELECT json_agg(json_build_object('name',i.name,'qty',i.qty::text,'price',i.price::text,'total',i.total::text) ORDER BY i.id) FROM du_items i WHERE i.entry_id=e.id),'[]'::json) AS items FROM du_entries e JOIN du_customers c ON c.id=e.customer_id AND c.user_id=e.user_id WHERE e.user_id=$1 AND e.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY e.entry_date DESC,e.id DESC LIMIT $2`,[user.id,OFFLINE_HISTORY_LIMIT+1]);
  return {user,billing,customers,entries:entries.slice(0,OFFLINE_HISTORY_LIMIT),historyComplete:entries.length<=OFFLINE_HISTORY_LIMIT,syncedAt:new Date().toISOString()};
 });
 // Keep below the deployment's response limit; retain complete balances and clearly mark truncated history.
 while(Buffer.byteLength(JSON.stringify(snapshot),'utf8')>3000000&&snapshot.entries.length>0){snapshot.entries=snapshot.entries.slice(0,Math.floor(snapshot.entries.length/2));snapshot.historyComplete=false;}
 if(Buffer.byteLength(JSON.stringify(snapshot),'utf8')>3000000)throw new InputError('This shop is too large for an offline copy.');
 return snapshot;
}
export async function syncOffline(user,body){
 if(String(body.accountId)!==String(user.id))throw new InputError('Sign in to the same shop account before syncing.');
 if(!Array.isArray(body.operations)||!body.operations.length||body.operations.length>20)throw new InputError('Invalid offline sync batch.');
 // All new operations are checked against the current subscription on the server.
 await assertWriteAllowed(user);
 return transaction(async c=>{
  const uid=user.id;
  await c.query('SELECT id FROM du_users WHERE id=$1 FOR UPDATE',[uid]);
  const results=[];
  for(const op of body.operations){
   const key=opKey(op?.opId);if(!['customer','entry'].includes(op.kind)||!op.payload||typeof op.payload!=='object')throw new InputError('Invalid offline operation.');
   const digest=fingerprint({kind:op.kind,payload:op.payload});
   const existing=(await c.query('SELECT kind,payload_hash,result_id FROM du_offline_operations WHERE user_id=$1 AND op_id=$2',[uid,key])).rows[0];
   if(existing){if(existing.payload_hash!==digest||existing.kind!==op.kind)throw new InputError('An offline operation changed after submission. Keep your backup and contact support.');results.push({opId:key,kind:op.kind,id:String(existing.result_id)});continue;}
   let resultId;
   try{
    if(op.kind==='customer'){
     const name=field(op.payload.name,120,'customer name'),mobile=phone(op.payload.phone),address=field(op.payload.address,255,'address',false);
     resultId=(await c.query('INSERT INTO du_customers(user_id,name,phone,address) VALUES($1,$2,$3,$4) RETURNING id',[uid,name,mobile,address])).rows[0].id;
    }else{
     let customerId=op.payload.customerId;
     if(typeof customerId==='string'&&customerId.startsWith('local:')){
      const parent=opKey(customerId.slice(6));const customerOp=(await c.query("SELECT result_id FROM du_offline_operations WHERE user_id=$1 AND op_id=$2 AND kind='customer'",[uid,parent])).rows[0];
      if(!customerOp)throw new InputError('The offline customer must sync before this transaction.');customerId=String(customerOp.result_id);
     }
     const x=entryInput({...op.payload,customerId:id(customerId),requestKey:key});
     const cust=(await c.query('SELECT id FROM du_customers WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL FOR UPDATE',[x.customerId,uid])).rows[0];
     if(!cust)throw new InputError('Customer is no longer available on the server.');
     const r=(await c.query("SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN total ELSE -total END),0) AS balance FROM du_entries WHERE user_id=$1 AND customer_id=$2 AND deleted_at IS NULL",[uid,x.customerId])).rows[0];
     const after=BigInt(r.balance)+(x.kind==='credit'?BigInt(x.total):-BigInt(x.total));
     if(after<0n)throw new InputError('Wasooli exceeds the current online balance.');
     if(after>99999999999999n)throw new InputError('Balance limit exceeded.');
     resultId=(await c.query('INSERT INTO du_entries(user_id,customer_id,kind,total,balance_after,entry_date,note,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[uid,x.customerId,x.kind,x.total,after.toString(),x.date,x.note,key])).rows[0].id;
     if(x.items.length){const values=[resultId];const rows=x.items.map(i=>{const n=values.length;values.push(i.name,i.qty,i.price,i.total);return '($1,$'+(n+1)+',$'+(n+2)+',$'+(n+3)+',$'+(n+4)+')';});await c.query('INSERT INTO du_items(entry_id,name,qty,price,total) VALUES '+rows.join(','),values);}

    }
   }catch(e){if(e instanceof InputError){const err=new InputError(e.message);err.offlineOp=key;throw err;}throw e;}
   await c.query('INSERT INTO du_offline_operations(user_id,op_id,kind,payload_hash,result_id) VALUES($1,$2,$3,$4,$5)',[uid,key,op.kind,digest,resultId]);
   results.push({opId:key,kind:op.kind,id:String(resultId)});
  }
  return {results};
 });
}
