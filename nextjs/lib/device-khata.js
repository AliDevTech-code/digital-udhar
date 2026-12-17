// Trusted-device storage. The non-extractable key lives in this browser's
// IndexedDB, never on the server. Anyone with access to the unlocked browser
// profile can use its offline copy; it is not a second password or a login bypass.
const DB='digital-udhar-dashboard-v2',STORE='copy',KEY='trusted-device';
const enc=new TextEncoder(),dec=new TextDecoder();
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function raw(){const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get(KEY);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function write(record,expected){const db=await open();try{await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),r=store.get(KEY);let conflict=false;r.onsuccess=()=>{if((r.result?.revision||null)!==expected){conflict=true;tx.abort();return;}if(record)store.put(record,KEY);else store.delete(KEY);};tx.oncomplete=resolve;tx.onabort=()=>reject(Error(conflict?'Khata updated in another tab. Refresh and try again.':'Unable to save on this device. Check storage.'));tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function seal(data,key,suspended=false){const iv=crypto.getRandomValues(new Uint8Array(12)),revision=crypto.randomUUID();const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(revision+':'+suspended)},key,enc.encode(JSON.stringify(data)));return {version:2,key,iv,ciphertext,revision,suspended};}
export async function readDevice(){const record=await raw();if(!record)return null;const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:enc.encode(record.revision+':'+record.suspended)},record.key,record.ciphertext);const data=JSON.parse(dec.decode(plaintext));if(!data.snapshot?.user?.id||!Array.isArray(data.operations))throw Error('Offline copy could not be opened.');return {record,data};}
export async function makeDevice(data){data={...data,deviceId:crypto.randomUUID()};const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),record=await seal(data,key);await write(record,null);return {record,data};}
export async function saveDevice(current,data,suspended=false){data={...data,deviceId:current.data.deviceId||current.record.revision};const record=await seal(data,current.record.key,suspended);await write(record,current.record.revision);return {record,data};}
export async function clearDevice(current){await write(null,current.record.revision);}

export async function endTrustedDeviceSession(){
 if(!('indexedDB' in window)||!crypto.subtle)return;
 const finish=async()=>{const current=await readDevice();if(!current)return;if(current.data.operations.length)await saveDevice(current,current.data,true);else await clearDevice(current);};
 if(navigator.locks?.request)await navigator.locks.request('du-dashboard-network-v3',()=>navigator.locks.request('du-dashboard-khata-v2',finish));else await finish();
}
