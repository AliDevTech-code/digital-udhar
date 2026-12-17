export async function prepareOfflineShell(){
 if(!('serviceWorker' in navigator)||!crypto.subtle||!('indexedDB' in window))throw new Error('Offline mode needs a supported secure browser.');
 const reg=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});await reg.update().catch(()=>{});
 const pending=reg.installing||reg.waiting;if(pending&&pending.state!=='activated'){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Offline worker update timed out. Reload and try again.')),20000);const changed=()=>{if(pending.state==='activated'||pending.state==='redundant'){clearTimeout(timer);pending.removeEventListener('statechange',changed);resolve();}};pending.addEventListener('statechange',changed);changed();});}
 const ready=await navigator.serviceWorker.ready;
 const sw=ready.active;
 if(!sw)throw new Error('Offline app is not ready. Reload and try again.');
 await new Promise((resolve,reject)=>{const channel=new MessageChannel(),timer=setTimeout(()=>reject(new Error('Offline download timed out. Connect and try again.')),60000);
 channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data?.ok?resolve():reject(new Error('Unable to download offline app. Try again online.'));};sw.postMessage({type:'PREPARE_OFFLINE'},[channel.port2]);});
 await navigator.storage?.persist?.().catch(()=>false);
}
