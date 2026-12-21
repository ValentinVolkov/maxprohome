(()=>{
 const style=document.createElement('style');style.textContent='[data-open-app][hidden]{display:none!important}';document.head.append(style);
 const root=new URL('./',document.currentScript.src);
 const mode=matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
 let installed=false,offer=null;
 const standalone=()=>matchMedia('(display-mode: standalone),(display-mode: window-controls-overlay),(display-mode: minimal-ui)').matches||navigator.standalone===true;
 function mark(){installed=true;try{localStorage.setItem('mr-installed','1')}catch{}}
 try{installed=localStorage.getItem('mr-installed')==='1'}catch{}
 if(standalone())mark();
 if(standalone()&&new URLSearchParams(location.search).has('open')){
 const target=new URLSearchParams(location.search).get('open');
 location.replace(new URL(target==='web+maxremont:account'?'cabinet/':'./',root));return}
 addEventListener('storage',e=>{if(e.key==='mr-installed'){installed=e.newValue==='1';sync()}});
 navigator.getInstalledRelatedApps?.().then(list=>{if(list.some(a=>a.platform==='webapp'&&a.url===new URL('manifest.webmanifest',root).href)){mark();sync()}}).catch(()=>{});
 const inApp=()=>installed||mode.matches||navigator.standalone===true||document.referrer.startsWith('android-app://');
 function sync(){
  const mini=document.documentElement.classList.contains('tg-mini')||!!window.Telegram?.WebApp?.initData;
  const hide=inApp()||mini;
  document.querySelectorAll('[data-mr-install]').forEach(el=>{
    if(!el.nextElementSibling?.hasAttribute('data-open-app')){
      const a=document.createElement('a');a.dataset.openApp='';a.textContent='Открыть в приложении';a.href='web+maxremont:'+(location.pathname.includes('/cabinet/')?'account':'home');el.after(a)
    }
    el.nextElementSibling.hidden=!installed||mini||mode.matches||standalone();
  });
  document.documentElement.classList.toggle('mr-installed',hide);
  document.querySelectorAll('[data-mr-install]').forEach(el=>{el.hidden=hide});
  if(hide)document.getElementById('mr-guide')?.close();
 }
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;if(!standalone()){installed=false;try{localStorage.removeItem('mr-installed')}catch{}}sync()});
 addEventListener('appinstalled',()=>{mark();offer=null;sync()});
 mode.addEventListener?.('change',sync);
 addEventListener('pageshow',sync);
 addEventListener('DOMContentLoaded',()=>{
  sync();
  document.querySelectorAll('[data-mr-install]').forEach(el=>el.onclick=async()=>{
   if(inApp())return;
   if(offer){
    const current=offer;offer=null;
    try{await current.prompt();if((await current.userChoice).outcome==='accepted'){mark();sync()}return}catch{}
   }
   let dialog=document.getElementById('mr-guide');
   if(!dialog){
    dialog=document.createElement('dialog');dialog.id='mr-guide';dialog.setAttribute('aria-labelledby','mr-in-title');
    dialog.innerHTML='<img width="58" height="58" alt=""><h2 id="mr-in-title">Otdelki</h2><p>Открывайте сайт с главного экрана. В приложении доступны портфолио, смета, запись и личный кабинет.</p><details><summary>iPhone и iPad</summary><p>В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить».</p></details><details><summary>Android</summary><p>В Chrome откройте меню ⋮ → «Добавить на главный экран» → «Установить».</p></details><details><summary>Компьютер</summary><p>В Chrome или Edge нажмите значок установки в адресной строке. На Mac в Safari откройте «Файл» → «Добавить в Dock».</p></details><p>В Telegram сначала откройте сайт во внешнем браузере.</p><button type="button">Понятно</button>';
    dialog.querySelector('img').src=new URL('cabinet/icon192.png',root);
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelectorAll('details')[/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?0:/Android/.test(navigator.userAgent)?1:2].open=true;
    document.body.append(dialog);
   }
   dialog.showModal();
  });
  if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.href,updateViaCache:'none'}).then(async reg=>{
   if(!reg.active)await navigator.serviceWorker.ready;
   const old=await navigator.serviceWorker.getRegistrations();
   for(const r of old)if(r.scope===new URL('cabinet/',root).href)await r.unregister();
   await caches.delete('maxremont-cabinet-v1');
  }).catch(()=>{});
 });
})();
