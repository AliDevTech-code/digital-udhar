// Private ledger data is only stored as an AES-GCM encrypted IndexedDB record.
const DB='digital-udhar-private-offline',STORE='vault',KEY='device';
const encoder=new TextEncoder(),decoder=new TextDecoder();
const ITERATIONS=600000;
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function readVault(){const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get(KEY);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function writeVault(record,expected){const db=await open();try{await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),r=store.get(KEY);let conflict=false;
 r.onsuccess=()=>{if((r.result?.revision||null)!==expected){conflict=true;tx.abort();return;}if(record)store.put(record,KEY);else store.delete(KEY);};
 tx.oncomplete=resolve;tx.onabort=()=>reject(new Error(conflict?'Offline data changed in another tab. Lock and reopen to use the latest copy.':'Unable to save offline data. Check device storage.'));tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}}
async function derive(pass,salt){const p=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},p,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function encrypted(data,key,salt){const iv=crypto.getRandomValues(new Uint8Array(12)),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));return {version:1,salt,iv,ciphertext,revision:crypto.randomUUID()};}
export async function createVault(pass,data){if(typeof pass!=='string'||pass.length<12||pass.length>128)throw new Error('Choose an offline password with 12–128 characters.');const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pass,salt),record=await encrypted(data,key,salt);await writeVault(record,null);return {key,record};}
export async function unlockVault(pass,record){try{if(record.version!==1)throw Error();const key=await derive(pass,record.salt);const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},key,record.ciphertext);const data=JSON.parse(decoder.decode(raw));if(!data.snapshot?.user?.id||!Array.isArray(data.operations))throw Error();return {key,data,record};}catch{throw new Error('Offline password incorrect or copy damaged.');}}
export async function saveVault(data,key,old){const record=await encrypted(data,key,old.salt);await writeVault(record,old.revision);return record;}
export async function removeVault(old){await writeVault(null,old.revision);}
export async function backupVault(record){const b64=x=>{let s='';for(const byte of new Uint8Array(x))s+=String.fromCharCode(byte);return btoa(s);};return JSON.stringify({version:record.version,salt:b64(record.salt),iv:b64(record.iv),ciphertext:b64(record.ciphertext)});}
export async function restoreVault(raw){let r;try{const v=JSON.parse(raw),bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));if(v.version!==1||typeof v.salt!=='string'||typeof v.iv!=='string'||typeof v.ciphertext!=='string'||v.ciphertext.length>30000000)throw Error();r={version:1,salt:bytes(v.salt),iv:bytes(v.iv),ciphertext:bytes(v.ciphertext).buffer,revision:crypto.randomUUID()};if(r.salt.length!==16||r.iv.length!==12||r.ciphertext.byteLength<16)throw Error();}catch{throw new Error('Invalid encrypted backup file.');}return r;}
export async function saveRestoredVault(record){await writeVault(record,null);}
