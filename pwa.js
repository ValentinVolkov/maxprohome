(()=>{
 const root=new URL('./',document.currentScript.src);
 const mode=matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
 let installed=false,offer=null;
 const inApp=()=>installed||mode.matches||navigator.standalone===true||document.referrer.startsWith('android-app://');
 function sync(){
  const hide=inApp();
  document.documentElement.classList.toggle('mr-installed',hide);
  document.querySelectorAll('[data-mr-install]').forEach(el=>{el.hidden=hide});
  if(hide)document.getElementById('mr-guide')?.close();
 }
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;sync()});
 addEventListener('appinstalled',()=>{installed=true;offer=null;sync()});
 mode.addEventListener?.('change',sync);
 addEventListener('pageshow',sync);
 addEventListener('DOMContentLoaded',()=>{
  sync();
  document.querySelectorAll('[data-mr-install]').forEach(el=>el.onclick=async()=>{
   if(inApp())return;
   if(offer){
    const current=offer;offer=null;
    try{await current.prompt();if((await current.userChoice).outcome==='accepted'){installed=true;sync()}return}catch{}
   }
   let dialog=document.getElementById('mr-guide');
   if(!dialog){
    dialog=document.createElement('dialog');dialog.id='mr-guide';dialog.setAttribute('aria-labelledby','mr-in-title');
    dialog.innerHTML='<img width="58" height="58" alt=""><h2 id="mr-in-title">МаксРемонт</h2><p>Открывайте сайт с главного экрана. В приложении доступны портфолио, смета, запись и личный кабинет.</p><details><summary>iPhone и iPad</summary><p>В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить».</p></details><details><summary>Android</summary><p>В Chrome откройте меню ⋮ → «Добавить на главный экран» → «Установить».</p></details><details><summary>Компьютер</summary><p>В Chrome или Edge нажмите значок установки в адресной строке. На Mac в Safari откройте «Файл» → «Добавить в Dock».</p></details><p>В Telegram сначала откройте сайт во внешнем браузере.</p><button type="button">Понятно</button>';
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
