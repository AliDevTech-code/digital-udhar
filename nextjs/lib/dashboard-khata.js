import {readDevice,makeDevice,saveDevice,clearDevice} from './device-khata.js';
import {readVault} from './offline-vault.js';
import {prepareOfflineShell} from './offline-shell.js';
import {canWrite,project,makeCustomer,makeEntry,afterAck,dashboardProjection,localCsv} from './offline-model.js';

export async function request(path='',payload,timeout=12000){
 let r;
 if(!navigator.onLine)throw Object.assign(Error('Internet connection unavailable.'),{connection:true});
 try{r=await fetch('/api/ledger'+path,{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(timeout)});}
 catch{throw Object.assign(Error('Connection unavailable. Connect to the internet and retry.'),{connection:true});}
 const data=await r.json().catch(()=>({error:'Server returned an unexpected response.'}));
 if(!r.ok||data.error)throw Object.assign(Error(data.error||'Try again.'),{status:r.status,connection:r.status>=500,offlineOp:data.offlineOp});
 return data;
}
const same=(v,user)=>!!v&&!!user&&String(v.data.snapshot.user.id)===String(user.id);
const deviceId=v=>v?.data.deviceId||v?.record.revision;
const pathFor=(f={},offset=0)=>{const p=new URLSearchParams(Object.entries(f).filter(([,v])=>v));if(offset)p.set('offset',String(offset));return p.size?'?'+p:'';};
async function snapshot(account){const s=await request('?offline_snapshot=1&accountId='+encodeURIComponent(account));if(!s.user||String(s.user.id)!==String(account))throw Object.assign(Error('Sign in to the same shop account to sync.'),{status:401});return s;}
const localId=x=>String(x||'').startsWith('local:');
export class DashboardKhata{
 constructor(){this.tail=Promise.resolve();this.networkTail=Promise.resolve();this.legacy=false;this.rejected=null;this.ids={};}
 // Device lock is ONLY for short IndexedDB transactions. A hanging network
 // request must never own this lock or keep the offline Save button waiting.
 run(fn){const invoke=()=>navigator.locks?.request?navigator.locks.request('du-dashboard-khata-v2',fn):fn();const next=this.tail.then(invoke,invoke);this.tail=next.catch(()=>{});return next;}
 network(fn){const invoke=()=>navigator.locks?.request?navigator.locks.request('du-dashboard-network-v3',fn):fn();const next=this.networkTail.then(invoke,invoke);this.networkTail=next.catch(()=>{});return next;}
 async get(){try{return await readDevice();}catch(e){throw Error('Unable to open trusted-device storage. Your server data has not been changed. '+e.message);}}
 async inspectLegacy(){try{this.legacy=!!(await readVault());}catch{this.legacy=false;}return this.legacy;}
 status(current,user,offline=false,error='',extra={}){
  const own=same(current,user),enabled=!!(own&&!current.record.suspended);
  return {enabled,offline,pending:enabled?current.data.operations.length:0,legacy:this.legacy,otherCopy:!!current&&!own,warning:error,syncedAt:enabled?current.data.snapshot.syncedAt:null,rejected:enabled?this.rejected:null,...extra};
 }
 local(current,f,offset,offline,warning='',mapped={}){const data=dashboardProjection(current.data,f,offset);return {data,status:this.status(current,data.user,offline,warning||data.conflict||''),mapped:{...current.data.aliases,...mapped}};}
 // Used by navigation and locally saved forms. No API, even if Wi-Fi lies
 // about having internet. Account and suspended-state checks still apply.
 async readLocal(user,f={},offset=0,offlineHint=false){return this.run(async()=>{
  const current=await this.get();
  if(!same(current,user)||current.record.suspended)return null;
  return this.local(current,f,offset,offlineHint||!navigator.onLine);
 });}
 async load(f={},offset=0){return this.network(()=>this.refresh(f,offset));}
 async refresh(f={},offset=0){
  await this.inspectLegacy();
  let current=null,storageError='';
  try{current=await this.run(()=>this.get());}catch(e){storageError=e.message;}
  const initialId=deviceId(current);
  const alias=current?.data.aliases?.[f.customer]||this.ids[f.customer];if(alias)f={...f,customer:alias};
  let online;
  try{online=await request(localId(f.customer)?'':pathFor(f,offset),undefined,current?4000:12000);}
  catch(e){
   if(e.connection){current=await this.run(()=>this.get()).catch(()=>null);if(current&&!current.record.suspended&&deviceId(current)===initialId)return this.local(current,f,offset,true);}
   throw e;
  }
  const user=online.user;
  // Re-read under the device lock: another tab/form may have saved while
  // authentication was in flight. Never discard a pending journal.
  current=await this.run(async()=>{
   let latest=await this.get().catch(()=>null);
   if(latest&&(!user||!same(latest,user))){
    if(latest.data.operations.length){if(!latest.record.suspended)latest=await saveDevice(latest,latest.data,true);}
    else{await clearDevice(latest);latest=null;}
   }else if(latest?.record.suspended)latest=await saveDevice(latest,latest.data,false);
   return latest;
  });
  if(!user||!same(current,user))return {data:online,status:this.status(current,user,false,storageError||(current?'Another shop has pending records on this phone. Sign in to that shop to sync them.':'')),mapped:{}};
  const account=String(user.id),generation=deviceId(current),mapped={};let updated=false;
  const latestCopy=async()=>{const v=await this.get();if(!same(v,user)||v.record.suspended||deviceId(v)!==generation)throw Object.assign(Error('Offline copy changed. Refresh and try again.'),{copyChanged:true});return v;};
  try{
   let n=0;
   while(n++<4){
    current=await this.run(latestCopy);
    if(!current.data.operations.length)break;
    const batch=[];
    for(const op of current.data.operations.slice(0,20)){
     if(new TextEncoder().encode(JSON.stringify({action:'offline_sync',accountId:account,operations:[...batch,op]})).length>85000)break;
     batch.push(op);
    }
    if(!batch.length)throw Error('A pending record is too large to sync.');
    // No device lock is held over these requests. New operations can be
    // durably appended at any time, even during a slow/lost server response.
    const reply=await request('',{action:'offline_sync',accountId:account,operations:batch});
    if(!Array.isArray(reply.results)||reply.results.length!==batch.length||batch.some(op=>!reply.results.some(r=>r.opId===op.opId)))throw Error('Unexpected sync response. Pending data retained.');
    const latest=await snapshot(account);
    current=await this.run(async()=>{
     const live=await latestCopy();
     return saveDevice(live,afterAck(live.data,reply.results,latest));
    });
    for(const result of reply.results.filter(r=>r.kind==='customer')){
     const key='local:'+result.opId;mapped[key]=String(result.id);this.ids[key]=mapped[key];if(f.customer===key)f={...f,customer:mapped[key]};
    }
    updated=true;
   }
   this.rejected=null;
   if(!updated){
    const latest=await snapshot(account);
    current=await this.run(async()=>{
     const live=await latestCopy();
     return saveDevice(live,{...live.data,snapshot:latest});
    });
   }
   current=await this.run(latestCopy);
   if(current.data.operations.length)return this.local(current,f,offset,false,'',mapped);
   if(updated||localId(f.customer)){
    if(localId(f.customer))f={...f,customer:''};
    online=await request(pathFor(f,offset));
    if(!online.user||!same(current,online.user))throw Object.assign(Error('Sign in to the same shop account to continue.'),{status:401});
   }
   // An entry may have been saved while the final online history was loading.
   current=await this.run(latestCopy);
   if(current.data.operations.length)return this.local(current,f,offset,false,'',mapped);
   return {data:online,status:this.status(current,user),mapped:{...current.data.aliases,...mapped}};
  }catch(e){
   if(e.status===401||e.status===403){
    await this.run(async()=>{const live=await this.get();if(same(live,user)&&deviceId(live)===generation)await saveDevice(live,live.data,true);});
    return {data:{user:null},status:this.status(null,null,false,'Sign in to the same shop account to sync.'),mapped:{}};
   }
   if(e.copyChanged)throw e;
   this.rejected=e.offlineOp||null;
   current=await this.run(latestCopy);
   if(current.data.operations.length||e.connection)return this.local(current,f,offset,!!e.connection,e.connection?'':e.message,mapped);
   return {data:online,status:this.status(current,user,false,e.message),mapped};
  }
 }
 async enable(user,f,offset){return this.network(async()=>{
  if(await this.inspectLegacy())throw Error('An older offline copy exists. Sync and remove it using the recovery link first.');
  const latest=await snapshot(user.id);
  await prepareOfflineShell();
  const v=await this.run(async()=>{if(await this.get())throw Error('An offline copy already exists on this phone. Refresh the page.');return makeDevice({snapshot:latest,operations:[]});});
  return this.local(v,f,offset,false);
 });}
 async disable(user){return this.network(()=>this.run(async()=>{
  const current=await this.get();if(!same(current,user))return;
  if(current.data.operations.length)throw Error('Sync all pending records before removing the offline copy.');
  await clearDevice(current);
 }));}
 async mutate(body,user,f={},offset=0,expectLocal=false,offlineHint=false){
  const add=body.action==='entry'||(body.action==='customer'&&!body.id);
  if(add){
   const saved=await this.run(async()=>{
    const current=await this.get();
    const own=same(current,user)&&!current.record.suspended;
    if(!own){if(expectLocal||!navigator.onLine)throw Error('Offline copy is not ready. Connect once and enable offline on this phone.');return null;}
    const v=current.data;if(!canWrite(v.snapshot))throw Error('Subscription expired. Connect and renew before adding records.');
    if(v.operations.length>=500)throw Error('Sync the 500 pending records before adding more.');
    const customerId=v.aliases?.[body.customerId]||this.ids[body.customerId]||body.customerId;
    const op=body.action==='customer'?makeCustomer(body,body.requestKey||crypto.randomUUID()):makeEntry({...body,customerId},body.requestKey||crypto.randomUUID());
    const next={...v,operations:v.operations.some(o=>o.opId===op.opId)?v.operations:[...v.operations,op]};
    project(next.snapshot,next.operations);
    const persisted=await saveDevice(current,next);
    // Success means IndexedDB committed, NOT that the network responded.
    // Show the selected customer's history immediately, with updated balance.
    const target=body.action==='entry'?{customer:customerId}:f;
    return {...this.local(persisted,target,0,offlineHint||!navigator.onLine),queued:true,localSaved:true};
   });
   if(saved)return saved;
  }
  if(!navigator.onLine)throw Error('Internet is required for this action.');
  return this.network(async()=>{
   let current=await this.run(()=>this.get());
   const own=same(current,user)&&!current.record.suspended;
   if(own&&current.data.operations.length)throw Error('Sync pending records before editing, deleting or signing out.');
   const result=await request('',body);
   if(body.action==='logout'){
    await this.run(async()=>{const live=await this.get();if(same(live,user)){if(live.data.operations.length)await saveDevice(live,live.data,true);else await clearDevice(live);}});
    this.ids={};this.rejected=null;return {data:{user:null},status:this.status(null,null),mapped:{},result};
   }
   return {...await this.refresh(body.action==='delete_customer'?{}:f,offset),result};
  });
 }
 async discardRejected(user,f,offset){return this.network(async()=>{
  await this.run(async()=>{
   const current=await this.get();
   if(!same(current,user)||current.record.suspended||!this.rejected||current.data.operations.find(o=>o.opId===this.rejected)?.kind!=='entry')throw Error('Retry sync before removing a rejected entry.');
   const next={...current.data,operations:current.data.operations.filter(o=>o.opId!==this.rejected)};project(next.snapshot,next.operations);await saveDevice(current,next);this.rejected=null;
  });
  return this.refresh(f,offset);
 });}
 async export(user){return this.run(async()=>{
  const current=await this.get();if(!same(current,user)||current.record.suspended)throw Error('No offline copy is available.');
  const view=project(current.data.snapshot,current.data.operations),url=URL.createObjectURL(new Blob([localCsv(view)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='digital-udhar-cached-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });}
}
