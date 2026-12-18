// Only public app shells and versioned static assets are cached. Ledger/API
// responses, authentication and admin pages are never cached by this worker.
const CACHE='du-dashboard-shell-v4';
const SHELLS=['/','/offline'];
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const timeout=ms=>AbortSignal.timeout(ms);
const unavailable=()=>new Response('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Digital Udhar</title><body style="font:16px system-ui;padding:25px"><h1>Internet connection required</h1><p>Connect once, sign in and enable offline use on your phone.</p><a href="/">Open Digital Udhar</a></body>',{headers:{'Content-Type':'text/html;charset=utf-8'}});
async function prepare(){
 const cache=await caches.open(CACHE),pages=[],urls=new Set(['/muhammad-ali.webp','/icon-192.png','/icon-512.png']);
 for(const path of SHELLS){
  const res=await fetch(path,{credentials:'omit',cache:'reload',signal:timeout(15000)});
  if(!res.ok)throw Error('App shell not available');
  const html=await res.clone().text();
  for(const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g))urls.add(m[1].replaceAll('&amp;','&'));
  pages.push([path,res]);
 }
 if(urls.size<=3)throw Error('App assets missing');
 for(const url of urls){if(url.startsWith('/_next/static/')&&await cache.match(url))continue;const r=await fetch(url,{credentials:'omit',cache:'reload',signal:timeout(15000)});if(!r.ok)throw Error('Asset unavailable');await cache.put(url,r);}
 // Only replace the cached shell after all its assets are present.
 for(const [path,res] of pages)await cache.put(path,res);
}
self.addEventListener('message',event=>{if(event.data?.type==='PREPARE_OFFLINE')event.waitUntil(prepare().then(()=>event.ports[0]?.postMessage({ok:true})).catch(()=>event.ports[0]?.postMessage({ok:false})));});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/_next/static/')||['/muhammad-ali.webp','/icon-192.png','/icon-512.png'].includes(url.pathname)){
  event.respondWith(caches.open(CACHE).then(async c=>{const saved=await c.match(req);if(saved)return saved;const old=await caches.match(req);if(old)return old;const res=await fetch(req);if(res.ok)await c.put(req,res.clone());return res;}));return;
 }
 if(req.mode!=='navigate'||!SHELLS.includes(url.pathname))return;
 event.respondWith((async()=>{
  try{const res=await fetch(req,{signal:timeout(5000)});if(res.ok||res.status<500)return res;}catch{}
  const c=await caches.open(CACHE);const shell=await c.match(url.pathname);
  if(shell)return shell;
  for(const oldCache of ['du-dashboard-shell-v3','du-dashboard-shell-v2']){const previous=await caches.open(oldCache).then(c=>c.match(url.pathname));if(previous)return previous;}
  // Older encrypted copies remain recoverable; no account data is cached.
  if(url.pathname==='/offline'){const old=await caches.open('du-offline-shell-v1').then(c=>c.match('/offline'));if(old)return old;}
  return unavailable();
 })());
});
