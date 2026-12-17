// Cache only the public offline app shell and versioned static assets — never API responses.
const CACHE='du-offline-shell-v1';
const OFFLINE='/offline';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const sleepTimeout=(ms)=>AbortSignal.timeout(ms);
const unavailable=()=>new Response('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Digital Udhar</title><body style="font:16px system-ui;padding:25px"><h1>Internet connection required</h1><p>Connect once and enable Offline Khata in the app before visiting your shop.</p><a href="/offline">Open Offline Khata</a></body>',{headers:{'Content-Type':'text/html;charset=utf-8'}});
async function prepare(){
 const cache=await caches.open(CACHE);
 const res=await fetch(OFFLINE,{credentials:'omit',cache:'reload',signal:sleepTimeout(15000)});
 if(!res.ok)throw Error('Offline shell not available');
 const html=await res.clone().text();
 // Only versioned, same-origin Next.js public bundles. HTML contains no ledger information.
 const urls=[...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&')))];
 if(!urls.length)throw Error('Assets missing');
 urls.push('/muhammad-ali.webp');
 for(const url of urls){const r=await fetch(url,{credentials:'omit',cache:'reload',signal:sleepTimeout(15000)});if(!r.ok)throw Error('Asset unavailable');await cache.put(url,r);}
 await cache.put(OFFLINE,res);
 return true;
}
self.addEventListener('message',event=>{if(event.data?.type==='PREPARE_OFFLINE'){event.waitUntil(prepare().then(()=>event.ports[0]?.postMessage({ok:true})).catch(()=>event.ports[0]?.postMessage({ok:false})));}});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/_next/static/')||url.pathname==='/muhammad-ali.webp'){
  event.respondWith(caches.open(CACHE).then(async c=>{const saved=await c.match(req);if(saved)return saved;const res=await fetch(req);if(res.ok)await c.put(req,res.clone());return res;}));return;
 }
 if(req.mode!=='navigate')return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{return await fetch(req,{signal:sleepTimeout(5000)});}catch{
   if(url.pathname===OFFLINE){const shell=await cache.match(OFFLINE);if(shell)return shell;}
   if(url.pathname==='/'&&await cache.match(OFFLINE))return Response.redirect(new URL(OFFLINE,self.location.origin).href,302);
   return unavailable();
  }
 })());
});
