self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Never cache customer information or authenticated responses.
self.addEventListener('fetch',event=>{if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Digital Udhar</title><body style="font:18px system-ui;padding:30px"><h1>You are offline</h1><p>Apna khata secure rakhne ke liye internet connection zaroori hai.</p><a href="/">Try again</a></body>',{headers:{"Content-Type":"text/html"}})));}});
