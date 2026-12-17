import {entryInput,field,phone,InputError,decimalMoney,csvCell} from './validation.js';
const compare=(a,b)=>a===b?0:a>b?1:-1;
export function canWrite(snapshot,now=Date.now()){
 const b=snapshot?.billing;if(!b)return false;if(b.admin||b.mode==='disabled')return true;
 return b.writeAllowed===true&&Number.isFinite(Date.parse(b.activeUntil))&&Date.parse(b.activeUntil)>now;
}
export function project(snapshot,operations){
 const customers=structuredClone(snapshot.customers).map(c=>({...c,id:String(c.id)})),entries=structuredClone(snapshot.entries).map(e=>({...e,id:String(e.id),customer_id:String(e.customer_id)}));
 const byId=new Map(customers.map(c=>[c.id,c]));
 for(const op of operations){
  if(op.kind==='customer'){
   const c={id:'local:'+op.opId,...op.payload,credit:'0',payment:'0',balance:'0',entry_count:'0',last_activity:null,offlinePending:true};customers.push(c);byId.set(c.id,c);
  }else{
   const c=byId.get(String(op.payload.customerId));if(!c)throw new InputError('Pending transaction has a missing customer.');
   const x=entryInput({...op.payload,customerId:'1',requestKey:op.opId});
   const total=BigInt(x.total),balance=BigInt(c.balance)+(x.kind==='credit'?total:-total);
   if(balance<0n)throw new InputError('Local Wasooli exceeds the outstanding udhar. Review pending entries.');
   if(balance>99999999999999n)throw new InputError('Balance limit exceeded.');
   c.balance=String(balance);c[x.kind]=String(BigInt(c[x.kind])+total);c.entry_count=String(BigInt(c.entry_count)+1n);c.last_activity=[c.last_activity||'',x.date].sort().at(-1);c.offlinePending=true;
   entries.unshift({id:'local:'+op.opId,customer_id:c.id,customer_name:c.name,customer_phone:c.phone,kind:x.kind,total:x.total,balance_after:c.balance,entry_date:x.date,note:x.note,items:x.items,offlinePending:true});
  }
 }
 customers.sort((a,b)=>a.name.localeCompare(b.name));entries.sort((a,b)=>compare(b.entry_date,a.entry_date)||Number(!!b.offlinePending)-Number(!!a.offlinePending));
 const totals=customers.reduce((t,c)=>({credit:t.credit+BigInt(c.credit),payment:t.payment+BigInt(c.payment),balance:t.balance+BigInt(c.balance)}),{credit:0n,payment:0n,balance:0n});
 return {customers,entries,totals};
}
export function makeCustomer(payload,opId){return {opId,kind:'customer',payload:{name:field(payload.name,120,'customer name'),phone:phone(payload.phone),address:field(payload.address,255,'address',false)}};}
export function makeEntry(payload,opId){entryInput({...payload,customerId:'1',requestKey:opId});return {opId,kind:'entry',payload:{customerId:String(payload.customerId),kind:payload.kind,date:payload.date,note:payload.note||'',items:payload.items||[],payment:payload.payment||''}};}
export function afterAck(vault,results,snapshot){
 const acknowledged=new Set(results.map(r=>r.opId)),customers=new Map(results.filter(r=>r.kind==='customer').map(r=>['local:'+r.opId,r.id]));
 if(results.length!==acknowledged.size||String(snapshot.user.id)!==String(vault.snapshot.user.id))throw new Error('Invalid sync response.');
 // Preserve any queued operations that were not in this acknowledged batch.
 const operations=vault.operations.filter(op=>!acknowledged.has(op.opId)).map(op=>op.kind==='entry'&&customers.has(op.payload.customerId)?{...op,payload:{...op.payload,customerId:customers.get(op.payload.customerId)}}:op);
 const aliases=Object.fromEntries(Object.entries({...vault.aliases,...Object.fromEntries(customers)}).slice(-5000));
 return {...vault,snapshot,operations,aliases};
}
export function localCsv(view){
 return '\uFEFF'+[['Receipt','Date','Customer','Kind','Amount PKR','Balance PKR','Note','Sync status'],...view.entries.map(r=>[r.offlinePending?'Pending':r.id,r.entry_date,r.customer_name,r.kind,decimalMoney(r.total),decimalMoney(r.balance_after),r.note,r.offlinePending?'Pending sync':'Last synced'])].map(r=>r.map(csvCell).join(',')).join('\r\n');
}

// Adapt the existing projection to the original dashboard's paged data shape.
// The cached history can be partial; customer summaries always use full balances.
export function dashboardProjection(v,filters={},offset=0){
 if(v.aliases?.[filters.customer])filters={...filters,customer:v.aliases[filters.customer]};
 let view,conflict=null;
 try{view=project(v.snapshot,v.operations);}catch(e){view=project(v.snapshot,[]);conflict=e.message;}
 const q=String(filters.q||'').toLowerCase().trim();
 const entries=view.entries.filter(e=>(!filters.customer||e.customer_id===filters.customer)&&(!filters.kind||e.kind===filters.kind)&&(!filters.from||e.entry_date>=filters.from)&&(!filters.to||e.entry_date<=filters.to)&&(!q||[e.customer_name,e.customer_phone,e.note].some(x=>String(x||'').toLowerCase().includes(q))));
 const customers=view.customers.map(c=>({...c,offlineSnapshot:v.snapshot.syncedAt}));
 const billing={...v.snapshot.billing,writeAllowed:canWrite(v.snapshot)&&!conflict};
 if(!billing.writeAllowed&&billing.state!=='expired'&&!conflict)billing.state='expired';
 return {user:v.snapshot.user,billing,customers,entries:entries.slice(offset,offset+100),offset,more:entries.length>offset+100,totals:{credit:String(view.totals.credit),payment:String(view.totals.payment),count:String(customers.reduce((n,c)=>n+BigInt(c.entry_count||0),0n))},historyComplete:v.snapshot.historyComplete,local:true,conflict};
}
