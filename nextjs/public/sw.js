// Cache only public app shells and static assets; never ledger, stats, or auth.
const CACHE='du-dashboard-shell-v5';
const SHELLS=['/','/offline'];
const IMAGES=['/muhammad-ali.webp','/icon-192.png','/icon-512.png'];
const READY='/__du_shell_ready_v5';
const OLD=['du-dashboard-shell-v4','du-dashboard-shell-v3','du-dashboard-shell-v2','du-offline-shell-v1'];
const timeout=ms=>AbortSignal.timeout(ms);
let preparing=null,lastPrepared=0;
const unavailable=()=>new Response('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0b493c"><title>Digital Udhar</title><body style="font:16px system-ui;background:#f5f8f6;color:#173c32;padding:25px"><h1>Offline app not downloaded yet</h1><p>Connect once, open Digital Udhar and wait for Offline ready. Your saved ledger will not be deleted.</p><a href="/">Try again</a></body>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
async function complete(cache){
 try{
  const marker=await cache.match(READY);
  if(!marker)return false;
  const {urls}=await marker.json();
  return Array.isArray(urls)&&urls.length>IMAGES.length&&
   (await Promise.all([...SHELLS,...urls].map(u=>cache.match(u)))).every(Boolean);
 }catch{return false;}
}
async function download(){
 const cache=await caches.open(CACHE);
 // Do not redownload on every message or navigation, but recover from eviction.
 if(Date.now()-lastPrepared<60000&&await complete(cache))return;
 const urls=new Set(IMAGES);
 const pages=await Promise.all(SHELLS.map(async path=>{
  const res=await fetch(path,{credentials:'omit',cache:'reload',signal:timeout(15000)});
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error('App shell not available');
  const html=await res.clone().text();
  if(!html.includes('/_next/static/'))throw Error('App assets missing');
  for(const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g))urls.add(m[1].replaceAll('&amp;','&'));
  return [path,res];
 }));
 if(urls.size<=IMAGES.length)throw Error('App assets missing');
 const queue=[...urls];
 // Bounded parallel downloads so a slow mobile connection doesn't require
 // a separate round trip for every asset.
 await Promise.all(Array.from({length:6},async()=>{
  while(queue.length){
   const url=queue.shift();
   if(await cache.match(url))continue;
   const r=await fetch(url,{credentials:'omit',cache:'reload',signal:timeout(15000)});
   if(!r.ok)throw Error('Asset unavailable');
   await cache.put(url,r);
  }
 }));
 // Commit the public shell only once every required asset is present.
 for(const [path,res] of pages)await cache.put(path,res);
 await cache.put(READY,new Response(JSON.stringify({urls:[...urls]})));
 if(!await complete(cache))throw Error('Offline download incomplete');
 lastPrepared=Date.now();
}
function prepare(){if(!preparing)preparing=download().finally(()=>{preparing=null;});return preparing;}
// Warm the public shell during installation, even before an account enables
// its private device copy. A failed download must not erase an older shell.
self.addEventListener('install',event=>event.waitUntil(prepare().catch(()=>{}).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data?.type==='PREPARE_OFFLINE')event.waitUntil(prepare().then(()=>event.ports[0]?.postMessage({ok:true})).catch(()=>event.ports[0]?.postMessage({ok:false})));
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/_next/static/')||IMAGES.includes(url.pathname)){
  event.respondWith(caches.open(CACHE).then(async c=>{const saved=await c.match(req);if(saved)return saved;const old=await caches.match(req);if(old)return old;const res=await fetch(req);if(res.ok)await c.put(req,res.clone());return res;}));return;
 }
 if(req.mode!=='navigate'||!SHELLS.includes(url.pathname))return;
 const result=(async()=>{
  try{const res=await fetch(req,{signal:timeout(5000)});if(res.ok||res.status<500)return {res,online:res.ok};}catch{}
  // Cache names survive app upgrades; never clear IndexedDB or old shells.
  const c=await caches.open(CACHE);const shell=await c.match(url.pathname);
  if(shell)return {res:shell,online:false};
  for(const name of OLD){if(name==='du-offline-shell-v1'&&url.pathname!=='/offline')continue;const previous=await caches.match(url.pathname,{cacheName:name});if(previous)return {res:previous,online:false};}
  return {res:unavailable(),online:false};
 })();
 event.respondWith(result.then(x=>x.res));
 // Every successful app launch repairs missing public assets in the
 // background. It must not delay displaying the online dashboard.
 event.waitUntil(result.then(x=>x.online?prepare().catch(()=>{}):undefined).catch(()=>{}));
});
