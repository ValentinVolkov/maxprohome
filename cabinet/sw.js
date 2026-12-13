const name='maxremont-cabinet-v1';
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(['./','./icon192.png','./icon512.png','./icon180.png','./manifest.webmanifest'])).then(()=>self.skipWaiting()));
self.onactivate=e=>e.waitUntil(self.clients.claim());
self.onfetch=e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||!u.href.startsWith(self.registration.scope)||u.search)return;
 e.respondWith(fetch(e.request).then(async r=>{if(r.ok){let c=await caches.open(name);await c.put(e.request,r.clone())}return r}).catch(()=>caches.match(e.request)));
};
