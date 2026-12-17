import {readDevice,makeDevice,saveDevice,clearDevice} from './device-khata.js';
import {readVault} from './offline-vault.js';
import {prepareOfflineShell} from './offline-shell.js';
import {canWrite,project,makeCustomer,makeEntry,afterAck,dashboardProjection,localCsv} from './offline-model.js';

export async function request(path='',payload){
 let r;
 if(!navigator.onLine)throw Object.assign(Error('Internet connection unavailable.'),{connection:true});
 try{r=await fetch('/api/ledger'+path,{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(12000)});}
 catch{throw Object.assign(Error('Connection unavailable. Connect to the internet and retry.'),{connection:true});}
 const data=await r.json().catch(()=>({error:'Server returned an unexpected response.'}));
 if(!r.ok||data.error)throw Object.assign(Error(data.error||'Try again.'),{status:r.status,connection:r.status>=500,offlineOp:data.offlineOp});
 return data;
}
const same=(v,user)=>!!v&&!!user&&String(v.data.snapshot.user.id)===String(user.id);
const pathFor=(f={},offset=0)=>{const p=new URLSearchParams(Object.entries(f).filter(([,v])=>v));if(offset)p.set('offset',String(offset));return p.size?'?'+p:'';};
async function snapshot(account){const s=await request('?offline_snapshot=1&accountId='+encodeURIComponent(account));if(!s.user||String(s.user.id)!==String(account))throw Object.assign(Error('Sign in to the same shop account to sync.'),{status:401});return s;}
const localId=x=>String(x||'').startsWith('local:');
export class DashboardKhata{
 constructor(){this.tail=Promise.resolve();this.legacy=false;this.rejected=null;this.ids={};}
 run(fn){const invoke=()=>navigator.locks?.request?navigator.locks.request('du-dashboard-khata-v2',fn):fn();const next=this.tail.then(invoke,invoke);this.tail=next.catch(()=>{});return next;}
 async get(){try{return await readDevice();}catch(e){throw Error('Unable to open trusted-device storage. Your server data has not been changed. '+e.message);}}
 async inspectLegacy(){try{this.legacy=!!(await readVault());}catch{this.legacy=false;}return this.legacy;}
 status(current,user,offline=false,error='',extra={}){
  const own=same(current,user),enabled=!!(own&&!current.record.suspended);
  return {enabled,offline,pending:enabled?current.data.operations.length:0,legacy:this.legacy,otherCopy:!!current&&!own,warning:error,syncedAt:enabled?current.data.snapshot.syncedAt:null,rejected:enabled?this.rejected:null,...extra};
 }
 local(current,f,offset,offline,warning='',mapped={}){const data=dashboardProjection(current.data,f,offset);return {data,status:this.status(current,data.user,offline,warning||data.conflict||''),mapped};}
 async load(f={},offset=0){return this.run(()=>this.refresh(f,offset));}
 async refresh(f={},offset=0){
  if(this.ids[f.customer])f={...f,customer:this.ids[f.customer]};
  await this.inspectLegacy();
  let current=null,storageError='';
  try{current=await this.get();}catch(e){storageError=e.message;}
  let online;
  try{online=await request(localId(f.customer)?'':pathFor(f,offset));}
  catch(e){
   if(e.connection&&current&&!current.record.suspended)return this.local(current,f,offset,true,'');
   throw e;
  }
  const user=online.user;
  if(current&&(!user||!same(current,user))){
   // Online authentication is authoritative. Keep pending records for their
   // original owner only, but never unlock them for another account.
   if(current.data.operations.length){if(!current.record.suspended)current=await saveDevice(current,current.data,true);}
   else{await clearDevice(current);current=null;}
  }
  if(!user||!same(current,user))return {data:online,status:this.status(current,user,false,storageError||(current?'Another shop has pending records on this phone. Sign in to that shop to sync them.':'')),mapped:{}};
  if(current.record.suspended)current=await saveDevice(current,current.data,false);
  const account=String(user.id),mapped={};let updated=false;
  try{
   // A committed batch remains in the encrypted journal until both its
   // acknowledgement and fresh snapshot have been saved atomically.
   let n=0;
   while(current.data.operations.length&&n++<4){
    const batch=[];
    for(const op of current.data.operations.slice(0,20)){
     if(new TextEncoder().encode(JSON.stringify({action:'offline_sync',accountId:account,operations:[...batch,op]})).length>85000)break;
     batch.push(op);
    }
    if(!batch.length)throw Error('A pending record is too large to sync.');
    const reply=await request('',{action:'offline_sync',accountId:account,operations:batch});
    if(!Array.isArray(reply.results)||reply.results.length!==batch.length||batch.some(op=>!reply.results.some(r=>r.opId===op.opId)))throw Error('Unexpected sync response. Pending data retained.');
    const latest=await snapshot(account);
    current=await saveDevice(current,afterAck(current.data,reply.results,latest));
    for(const result of reply.results.filter(r=>r.kind==='customer')){
     const key='local:'+result.opId;mapped[key]=String(result.id);this.ids[key]=mapped[key];if(f.customer===key)f={...f,customer:mapped[key]};
    }
    updated=true;
   }
   this.rejected=null;
   if(current.data.operations.length)return this.local(current,f,offset,false,'More records waiting to sync.',mapped);
   if(!updated){const latest=await snapshot(account);current=await saveDevice(current,{snapshot:latest,operations:[]});}
   if(updated||localId(f.customer)){
    if(localId(f.customer))f={...f,customer:''};
    online=await request(pathFor(f,offset));
    if(!online.user||!same(current,online.user))throw Object.assign(Error('Sign in to the same shop account to continue.'),{status:401});
   }
   return {data:online,status:this.status(current,user),mapped};
  }catch(e){
   if(e.status===401||e.status===403){
    await saveDevice(current,current.data,true);
    return {data:{user:null},status:this.status(null,null,false,'Sign in to the same shop account to sync.'),mapped:{}};
   }
   this.rejected=e.offlineOp||null;
   if(current.data.operations.length||e.connection)return this.local(current,f,offset,!!e.connection,e.connection?'':e.message,mapped);
   // An oversized snapshot etc. must not break ordinary online usage.
   return {data:online,status:this.status(current,user,false,e.message),mapped};
  }
 }
 async enable(user,f,offset){return this.run(async()=>{
  if(await this.inspectLegacy())throw Error('An older offline copy exists. Sync and remove it using the recovery link first.');
  const current=await this.get();if(current)throw Error('An offline copy already exists on this phone. Refresh the page.');
  const latest=await snapshot(user.id);
  await prepareOfflineShell();
  const v=await makeDevice({snapshot:latest,operations:[]});
  try{return await this.refresh(f,offset);}catch{return this.local(v,f,offset,true);}
 });}
 async disable(user){return this.run(async()=>{
  const current=await this.get();if(!same(current,user))return;
  if(current.data.operations.length)throw Error('Sync all pending records before removing the offline copy.');
  await clearDevice(current);
 });}
 async mutate(body,user,f={},offset=0){return this.run(async()=>{
  let current=null;try{current=await this.get();}catch(e){if(body.action==='logout')throw e;}
  const own=same(current,user)&&!current.record.suspended;
  const add=body.action==='entry'||(body.action==='customer'&&!body.id);
  if(own&&add){
   const v=current.data;if(!canWrite(v.snapshot))throw Error('Subscription expired. Connect and renew before adding records.');
   if(v.operations.length>=500)throw Error('Sync the 500 pending records before adding more.');
   const op=body.action==='customer'?makeCustomer(body,crypto.randomUUID()):makeEntry(body,body.requestKey||crypto.randomUUID());
   // Prevent a repeated click from duplicating an already journaled operation.
   const next={...v,operations:v.operations.some(o=>o.opId===op.opId)?v.operations:[...v.operations,op]};
   project(next.snapshot,next.operations);
   current=await saveDevice(current,next);
   const initial=this.local(current,f,offset,!navigator.onLine);
   // The journal is durable before any network request. A failed sync is not
   // a failed save, and must never cause the form to create another operation.
   try{const result=await this.refresh(f,offset);return {...result,queued:!!result.status.pending||!result.data.user,localSaved:true};}
   catch(e){return {...initial,status:{...initial.status,warning:e.connection?'':e.message},queued:true,localSaved:true};}
  }
  if(!navigator.onLine)throw Error('Internet is required for this action.');
  if(own&&current.data.operations.length)throw Error('Sync pending records before editing, deleting or signing out.');
  const result=await request('',body);
  if(body.action==='logout'){
   if(same(current,user))await clearDevice(current);this.ids={};this.rejected=null;
   return {data:{user:null},status:this.status(null,null),mapped:{},result};
  }
  return {...await this.refresh(body.action==='delete_customer'?{}:f,offset),result};
 });}
 async discardRejected(user,f,offset){return this.run(async()=>{
  const current=await this.get();
  if(!same(current,user)||current.record.suspended||!this.rejected||current.data.operations.find(o=>o.opId===this.rejected)?.kind!=='entry')throw Error('Retry sync before removing a rejected entry.');
  const next={...current.data,operations:current.data.operations.filter(o=>o.opId!==this.rejected)};project(next.snapshot,next.operations);await saveDevice(current,next);this.rejected=null;return this.refresh(f,offset);
 });}
 async export(user){return this.run(async()=>{
  const current=await this.get();if(!same(current,user)||current.record.suspended)throw Error('No offline copy is available.');
  const view=project(current.data.snapshot,current.data.operations),url=URL.createObjectURL(new Blob([localCsv(view)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='digital-udhar-cached-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });}
}
