const name='maxremont-site-v14',base=new URL(self.registration.scope);
const files=['./','./cabinet/','./app.css?v=13','./pwa.js?v=3','./manifest.webmanifest?v=8','./assets/favicon.svg?v=6','./cabinet/icon192.png?v=5','./cabinet/icon512.png?v=5','./cabinet/icon180.png?v=5','./assets/logo.svg?v=6','./assets/css/style.css?v=18','./assets/js/app.js?v=18','./assets/js/data.js','./assets/js/drive-projects.js?v=3','./assets/js/site-content.js','./assets/js/lead-config.js','./assets/js/effects.js?v=12','./assets/js/brush.js?v=6','./assets/js/gallery.js?v=8','./assets/images/full/project-01-01.webp'];
self.oninstall=e=>e.waitUntil((async()=>{const cache=await caches.open(name);await Promise.allSettled(files.map(f=>cache.add(f)));await self.skipWaiting()})());
self.onactivate=e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k==='maxremont-cabinet-v1'||k.startsWith('maxremont-site-')&&k!==name)await caches.delete(k);await self.clients.claim()})());
self.onfetch=e=>{
 const req=e.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==base.origin||!u.pathname.startsWith(base.pathname)||req.headers.has('authorization'))return;
 const path=u.pathname.slice(base.pathname.length);
 if(!['','index.html','cabinet/','cabinet/index.html','pwa.js','app.css','manifest.webmanifest'].includes(path)&&!path.startsWith('assets/')&&!/^cabinet\/icon\d+.png$/.test(path))return;
 if(u.search&&!/^\?v=\d+$/.test(u.search))return;
 const key=u.href.replace(/\/index\.html$/,'/'),photo=path.startsWith('assets/images/');
 e.respondWith((async()=>{
  const cache=await caches.open(name),saved=await cache.match(key);
  if(photo&&saved)return saved;
  try{
   const res=await fetch(req);
   if(res.ok&&!res.redirected&&res.status===200&&!/private|no-store/.test(res.headers.get('cache-control')||'')){
    try{
     if(photo){const list=(await cache.keys()).filter(k=>k.url.includes('/assets/images/'));if(list.length>=48)await cache.delete(list[0])}
     await cache.put(key,res.clone())
    }catch{}
   }
   return res
  }catch{return saved||new Response('Нет сети. Откройте страницу после подключения.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
 })())
};
