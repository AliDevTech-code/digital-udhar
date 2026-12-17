import {NextResponse} from 'next/server';
import {offlineSnapshot,syncOffline} from '../../../lib/offline-sync.js';
import {query,transaction} from '../../../lib/db.js';
import {currentUser,hashPassword,verifyPassword,dummyHash,session,logout,throttle,adminSetupConfigured,verifyAdminSetupCode} from '../../../lib/auth.js';
import {InputError,field,email,password,phone,id,entryInput,csvCell,validDate,decimalMoney} from '../../../lib/validation.js';
import {adminEmail,isAdmin,mode as billingMode,billingStatus,assertWriteAllowed,submitPayment,reviewPayment,adminData} from '../../../lib/billing.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>NextResponse.json(data,{status,headers});
const error=(message,status=400)=>json({error:message},status);
function fail(err){
 if(err instanceof InputError)return err.offlineOp?json({error:err.message,offlineOp:err.offlineOp},409):error(err.message);
 if(err?.code==='23505')return error('This email or entry already exists.',409);
 if(err.message==='DATABASE_NOT_CONFIGURED')return error('Database setup pending. Connect PostgreSQL to Vercel.',503);
 console.error('Digital Udhar operation failed:',err?.code||err?.name||'unknown');
 return error('Unable to complete the request. Please try again.',500);
}
async function data(user,params){
 const uid=user.id,values=[uid],where=['e.user_id=$1','e.deleted_at IS NULL','c.deleted_at IS NULL'];
 const add=(sql,v)=>{values.push(v);where.push(sql.replaceAll('?', '$'+values.length));};
 if(params.get('customer'))add('e.customer_id=?',id(params.get('customer')));
 if(['credit','payment'].includes(params.get('kind')))add('e.kind=?',params.get('kind'));
 const q=field(params.get('q'),100,'search',false);
 if(q)add("(c.name ILIKE '%'||?||'%' OR c.phone ILIKE '%'||?||'%' OR e.note ILIKE '%'||?||'%')",q);
 if(params.get('from'))add('e.entry_date>=?::date',validDate(params.get('from')));
 if(params.get('to'))add('e.entry_date<=?::date',validDate(params.get('to')));
 const offset=Math.min(10000000,Math.max(0,parseInt(params.get('offset')||'0',10)||0));
 const [customers,totals,entries,billing]=await Promise.all([
  query(`SELECT c.id,c.name,c.phone,c.address,COALESCE(SUM(CASE WHEN e.kind='credit' THEN e.total ELSE -e.total END),0) AS balance, COALESCE(SUM(e.total) FILTER(WHERE e.kind='credit'),0) AS credit, COALESCE(SUM(e.total) FILTER(WHERE e.kind='payment'),0) AS payment, COUNT(e.id) AS entry_count, MAX(e.entry_date)::text AS last_activity FROM du_customers c LEFT JOIN du_entries e ON e.customer_id=c.id AND e.user_id=c.user_id AND e.deleted_at IS NULL WHERE c.user_id=$1 AND c.deleted_at IS NULL GROUP BY c.id ORDER BY c.name`,[uid]),
  query(`SELECT COALESCE(SUM(total) FILTER(WHERE kind='credit'),0) AS credit,COALESCE(SUM(total) FILTER(WHERE kind='payment'),0) AS payment,COUNT(*) AS count FROM du_entries WHERE user_id=$1 AND deleted_at IS NULL`,[uid]),
  query(`SELECT e.id,e.customer_id,e.kind,e.total,e.balance_after,e.version,e.entry_date::text AS entry_date,e.note,c.name AS customer_name,c.phone AS customer_phone,
  COALESCE((SELECT json_agg(json_build_object('name',i.name,'qty',i.qty::text,'price',i.price::text,'total',i.total::text) ORDER BY i.id) FROM du_items i WHERE i.entry_id=e.id),'[]'::json) AS items
  FROM du_entries e JOIN du_customers c ON c.id=e.customer_id AND c.user_id=e.user_id WHERE ${where.join(' AND ')} ORDER BY e.entry_date DESC,e.id DESC LIMIT 101 OFFSET $${values.length+1}`,[...values,offset]), billingStatus(user)
 ]);
 return {user,billing,customers:customers.rows,totals:totals.rows[0],entries:entries.rows.slice(0,100),more:entries.rows.length>100,offset};
}
export async function GET(req){
 try{
  const user=await currentUser(req);
  const p=req.nextUrl.searchParams;
  if(p.get('admin_session')==='1')return json({admin:isAdmin(user),enabled:billingMode()!=='disabled',setupAvailable:!!adminEmail()&&adminSetupConfigured()});
  if(!user)return json({user:null});
  if(p.get('offline_snapshot')==='1'){if(p.get('accountId')&&p.get('accountId')!==String(user.id))return error('Sign in to the same shop account to sync.',403);return json(await offlineSnapshot(user));}
  if(p.get('admin')==='1'){if(!isAdmin(user))return error('Admin access required.',403);return json(await adminData(user,p));}
  if(p.get('billing')==='1')return json(await billingStatus(user));
  if(p.get('export')==='csv'){
   const {rows}=await query(`SELECT e.id,e.entry_date::text AS date,c.name AS customer,e.kind,e.total::text AS amount,e.balance_after::text AS balance,e.note FROM du_entries e JOIN du_customers c ON c.id=e.customer_id AND c.user_id=e.user_id WHERE e.user_id=$1 AND e.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY e.entry_date DESC,e.id DESC`,[user.id]);
   const content=[['Receipt','Date','Customer','Type','Amount PKR','Balance PKR','Note'],...rows.map(r=>[r.id,r.date,r.customer,r.kind,decimalMoney(r.amount),decimalMoney(r.balance),r.note])].map(r=>r.map(csvCell).join(',')).join('\r\n');
   return new Response('\uFEFF'+content,{headers:{...headers,'Content-Type':'text/csv;charset=utf-8','Content-Disposition':'attachment; filename="digital-udhar-transactions.csv"'}});
  }
  return json(await data(user,p));
 }catch(err){return fail(err);}
}
export async function POST(req){
 try{
  const origin=req.headers.get('origin'),host=req.headers.get('host'),site=req.headers.get('sec-fetch-site');
  let sameOrigin=false;
  try {
   const o=new URL(origin);
   const loopback=['localhost','127.0.0.1','[::1]'].includes(o.hostname);
   sameOrigin=o.host===host&&(o.protocol==='https:'||(o.protocol==='http:'&&loopback))&&(!site||site==='same-origin');
  }catch{}
  if(!sameOrigin)return error('Invalid request origin.',403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return error('Invalid request.',415);
  if(Number(req.headers.get('content-length')||0)>100000)return error('Request too large.',413);
  const text=await req.text();if(text.length>100000)return error('Request too large.',413);
  let b;try{b=JSON.parse(text);}catch{return error('Invalid request.');}
  if(!b||typeof b!=='object')return error('Invalid request.');
  const action=b.action;
  if(action==='admin_setup'){
   await throttle(req,'admin-setup',6);
   const mail=email(b.email);
   // Never expose the configured email or reveal whether an account exists until the secret matches.
   if(!adminEmail()||mail!==adminEmail()||!verifyAdminSetupCode(b.setupCode))return error('Setup code or email is incorrect. Check the Vercel settings.',403);
   const secret=password(b.password);
   if(secret.length<12)return error('Choose an admin password with at least 12 characters.');
   if(secret===b.setupCode)return error('Choose a password different from the setup code.');
   // One-time account creation, not a password reset. UNIQUE email prevents concurrent reuse.
   const r=await query('INSERT INTO du_users(shop,owner,email,phone,password_hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT(email) DO NOTHING RETURNING id',['Digital Udhar Admin','Administrator',mail,'',await hashPassword(secret)]);
   if(!r.rows.length)return error('Admin account already exists. Sign in with your existing password.',409);
   return session(json({ok:true}),r.rows[0].id,req);
  }
  if(action==='signup'){
   await throttle(req,'signup',8);const mail=email(b.email),secret=password(b.password);
   if(adminEmail()&&mail===adminEmail())return error('This account is reserved. Open the admin portal to sign in or complete first-time setup.',403);
   const shop=field(b.shop,120,'shop name'),owner=field(b.owner,100,'owner name'),mobile=phone(b.phone);
   const r=await query('INSERT INTO du_users(shop,owner,email,phone,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id',[shop,owner,mail,mobile,await hashPassword(secret)]);
   return session(json({ok:true}),r.rows[0].id,req);
  }
  if(action==='login'||action==='admin_login'){
   const mail=email(b.email);await throttle(req,'login-ip',30);await throttle(req,'login-'+mail,8);
   const record=(await query('SELECT id,email,password_hash FROM du_users WHERE email=$1',[mail])).rows[0];
   if(!(await verifyPassword(b.password,record?.password_hash||dummyHash))||!record)return error('Email or password is incorrect.',401);
   if(action==='admin_login'&&!isAdmin(record))return error('Email or password is incorrect.',401);
   return session(json({ok:true}),record.id,req);
  }
  const user=await currentUser(req);if(!user)return error('Please sign in first.',401);
  const uid=user.id;
  if(action==='logout')return logout(json({ok:true}),req);
  if(action==='offline_sync')return json(await syncOffline(user,b));
  if(action==='submit_payment'){await throttle(req,'payment-'+uid,12);return json(await submitPayment(user,b));}
  if(action==='review_payment'){if(!isAdmin(user))return error('Admin access required.',403);return json(await reviewPayment(user,b));}
  if(['customer','delete_customer','entry','edit_entry','delete_entry'].includes(action))await assertWriteAllowed(user);
  if(action==='customer'){
   const name=field(b.name,120,'customer name'),mobile=phone(b.phone),address=field(b.address,255,'address',false);
   const r=b.id?await query('UPDATE du_customers SET name=$1,phone=$2,address=$3 WHERE id=$4 AND user_id=$5 AND deleted_at IS NULL RETURNING id',[name,mobile,address,id(b.id),uid]):await query('INSERT INTO du_customers(user_id,name,phone,address) VALUES($1,$2,$3,$4) RETURNING id',[uid,name,mobile,address]);
   if(!r.rows.length)return error('Customer not found.',404);return json({ok:true,id:r.rows[0].id});
  }
  if(action==='delete_customer'){
   const customerId=id(b.id);
   await transaction(async c=>{
    const customer=(await c.query('SELECT id FROM du_customers WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL FOR UPDATE',[customerId,uid])).rows[0];
    if(!customer)throw new InputError('Customer not found.');
    const count=(await c.query('SELECT COUNT(*) AS count FROM du_entries WHERE customer_id=$1 AND user_id=$2 AND deleted_at IS NULL',[customerId,uid])).rows[0].count;
    if(BigInt(count)>0n)throw new InputError('This customer has khata history. Delete individual entries first if they were recorded by mistake.');
    await c.query('UPDATE du_customers SET deleted_at=now() WHERE id=$1 AND user_id=$2',[customerId,uid]);
   });
   return json({ok:true});
  }
  if(action==='edit_entry'||action==='delete_entry'){
   const customerId=id(b.customerId),entryId=id(b.id),version=Number(b.version);
   if(!Number.isSafeInteger(version)||version<1)throw new InputError('Refresh the khata and try again.');
   const editing=action==='edit_entry', x=editing?entryInput(b):null;
   await transaction(async c=>{
    // Every write takes the same customer lock, including inserts and deletes.
    const customer=(await c.query('SELECT id FROM du_customers WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL FOR UPDATE',[customerId,uid])).rows[0];
    if(!customer)throw new InputError('Customer not found.');
    const old=(await c.query('SELECT * FROM du_entries WHERE id=$1 AND user_id=$2 AND customer_id=$3 AND deleted_at IS NULL FOR UPDATE',[entryId,uid,customerId])).rows[0];
    if(!old)throw new InputError('Transaction not found.');
    if(old.version!==version)throw new InputError('This transaction has changed. Refresh before editing again.');
    const oldItems=(await c.query('SELECT name,qty,price,total FROM du_items WHERE entry_id=$1 ORDER BY id',[entryId])).rows;
    await c.query('INSERT INTO du_entry_revisions(user_id,entry_id,operation,snapshot) VALUES($1,$2,$3,$4::jsonb)',[uid,entryId,editing?'edit':'delete',JSON.stringify({entry:old,items:oldItems})]);
    if(editing){
     await c.query('UPDATE du_entries SET kind=$1,total=$2,entry_date=$3,note=$4,version=version+1 WHERE id=$5 AND user_id=$6',[x.kind,x.total,x.date,x.note,entryId,uid]);
     await c.query('DELETE FROM du_items WHERE entry_id=$1',[entryId]);
     for(const item of x.items)await c.query('INSERT INTO du_items(entry_id,name,qty,price,total) VALUES($1,$2,$3,$4,$5)',[entryId,item.name,item.qty,item.price,item.total]);
    }else await c.query('UPDATE du_entries SET deleted_at=now(),version=version+1 WHERE id=$1 AND user_id=$2',[entryId,uid]);
    // Preserve recorded transaction order, so historical balances remain internally consistent.
    const result=await c.query("SELECT id,balance_after,SUM(CASE WHEN kind='credit' THEN total ELSE -total END) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS next_balance FROM du_entries WHERE user_id=$1 AND customer_id=$2 AND deleted_at IS NULL ORDER BY id",[uid,customerId]);
    for(const row of result.rows){const balance=BigInt(row.next_balance);if(balance<0n)throw new InputError('This change would make a payment exceed the outstanding udhar. Edit or delete that wasooli first.');if(balance>99999999999999n)throw new InputError('Balance limit exceeded.');}
    await c.query("WITH balances AS (SELECT id,SUM(CASE WHEN kind='credit' THEN total ELSE -total END) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS next_balance FROM du_entries WHERE user_id=$1 AND customer_id=$2 AND deleted_at IS NULL) UPDATE du_entries e SET balance_after=b.next_balance FROM balances b WHERE e.id=b.id AND e.user_id=$1 AND e.balance_after<>b.next_balance",[uid,customerId]);
   });
   return json({ok:true});
  }
  if(action==='entry'){
   const x=entryInput(b);
   const entryId=await transaction(async c=>{
    const customer=(await c.query('SELECT id FROM du_customers WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL FOR UPDATE',[x.customerId,uid])).rows[0];
    if(!customer)throw new InputError('Customer not found.');
    const duplicate=(await c.query('SELECT id,customer_id,deleted_at FROM du_entries WHERE user_id=$1 AND request_key=$2',[uid,x.key])).rows[0];
    if(duplicate){if(duplicate.deleted_at)throw new InputError('This request was deleted. Start a new entry.');if(duplicate.customer_id!==x.customerId)throw new InputError('Invalid repeated request.');return duplicate.id;}
    const r=(await c.query("SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN total ELSE -total END),0) AS balance FROM du_entries WHERE user_id=$1 AND customer_id=$2 AND deleted_at IS NULL",[uid,x.customerId])).rows[0];
    const balance=BigInt(r.balance),total=BigInt(x.total);
    if(x.kind==='payment'&&total>balance)throw new InputError('Wasooli cannot exceed remaining udhar.');
    const after=balance+(x.kind==='credit'?total:-total);if(after>99999999999999n)throw new InputError('Balance limit exceeded.');
    const entry=(await c.query('INSERT INTO du_entries(user_id,customer_id,kind,total,balance_after,entry_date,note,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[uid,x.customerId,x.kind,x.total,after.toString(),x.date,x.note,x.key])).rows[0];
    for(const i of x.items)await c.query('INSERT INTO du_items(entry_id,name,qty,price,total) VALUES($1,$2,$3,$4,$5)',[entry.id,i.name,i.qty,i.price,i.total]);
    return entry.id;
   });
   const receipt=(await query(`SELECT e.id,e.customer_id,e.kind,e.total,e.balance_after,e.version,e.entry_date::text AS entry_date,e.note,c.name AS customer_name,c.phone AS customer_phone,COALESCE((SELECT json_agg(json_build_object('name',i.name,'qty',i.qty::text,'price',i.price::text,'total',i.total::text) ORDER BY i.id) FROM du_items i WHERE i.entry_id=e.id),'[]'::json) AS items FROM du_entries e JOIN du_customers c ON c.id=e.customer_id AND c.user_id=e.user_id WHERE e.id=$1 AND e.user_id=$2 AND e.deleted_at IS NULL AND c.deleted_at IS NULL`,[entryId,uid])).rows[0];
   return json({ok:true,receipt});
  }
  if(action==='profile'){
   await query('UPDATE du_users SET shop=$1,owner=$2,phone=$3 WHERE id=$4',[field(b.shop,120,'shop'),field(b.owner,100,'owner'),phone(b.phone),uid]);return json({ok:true});
  }
  if(action==='password'){
   await throttle(req,'password-'+uid,6);const record=(await query('SELECT password_hash FROM du_users WHERE id=$1',[uid])).rows[0];
   if(!await verifyPassword(b.currentPassword,record.password_hash))return error('Current password is incorrect.',400);
   const next=await hashPassword(password(b.newPassword));
   await transaction(async c=>{await c.query('UPDATE du_users SET password_hash=$1 WHERE id=$2',[next,uid]);await c.query('DELETE FROM du_sessions WHERE user_id=$1',[uid]);});
   return session(json({ok:true}),uid,req);
  }
  return error('Invalid action.');
 }catch(err){return fail(err);}
}
