(() => {
'use strict';
const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>Array.from(root.querySelectorAll(s));
const fmt=v=>Math.round(v).toLocaleString('ru-RU')+' ₽';
$('#year').textContent=new Date().getFullYear();
const menu=$('#menuToggle'),nav=$('#nav');
menu.addEventListener('click',()=>{let on=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(on));menu.setAttribute('aria-label',on?'Закрыть меню':'Открыть меню')});
$$('#nav a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false')}));

// Render owner-editable content safely without HTML injection.
const siteContent=window.MAX_SITE_CONTENT || {};
const trimSpaces=s=>String(s||'').replace(/\s+/g,' ').trim();
const textSelectors={
  hero_title:'.hero-text h1',
  hero_description:'.hero-text > p',
  services_title:'.services-section h2',
  services_description:'.services-section .section-heading > p',
  portfolio_title:'.portfolio-section h2',
  portfolio_description:'.portfolio-section .section-heading > p',
  steps_title:'.approach-info h2',
  pricing_title:'.prices-section h2',
  contact_title:'.contact-copy h2',
  contact_description:'.contact-copy > p'
};
const originalTexts={
  hero_title:'Ремонт, который видно по деталям.',
  hero_description:'От электрики и черновой подготовки до финального штриха. Показываем реальные объекты, подробно рассказываем об услугах и помогаем разобраться в стоимости работ.',
  services_title:'Работаем по всем фронтам',
  services_description:'От отдельных задач до комплексной отделки: для квартиры, дома или коммерческого помещения.',
  portfolio_title:'Не обещания. Реальные объекты.',
  portfolio_description:'Все фотографии — из предоставленного архива МаксРемонт. Нажмите на проект, чтобы посмотреть другие ракурсы.',
  steps_title:'Ремонт начинается с понятного плана',
  pricing_title:'Считаем по позициям',
  contact_title:'Есть задача? Разберём её вместе.',
  contact_description:'Опишите помещение и вид ремонта. Мы подготовили удобную форму заявки: её можно сформировать и скопировать, чтобы отправить мастеру по выбранному каналу связи.'
};
for(const [key,selector] of Object.entries(textSelectors)){
  const el=$(selector),value=siteContent.texts?.[key];
  if(!el || typeof value!=='string' || !value.trim())continue;
  // Keep the existing emphasized markup when original copy hasn't changed.
  if(trimSpaces(value).replace(/\s/g,'')!==trimSpaces(originalTexts[key]).replace(/\s/g,''))el.textContent=value;
}
if(Array.isArray(siteContent.services)&&siteContent.services.length){
  const grid=$('.services-grid');
  if(grid){
    grid.replaceChildren();
    const icons=['⌂','▦','⌁','◉','▤','⌗'];
    const ordered=siteContent.services.filter(x=>x.visible!==false).sort((a,b)=>(a.order||99)-(b.order||99));
    ordered.forEach((service,i)=>{
      const card=document.createElement('article');card.className='service-card';
      const num=document.createElement('span');num.className='service-number';num.textContent=String(i+1).padStart(2,'0');
      const icon=document.createElement('div');icon.className='service-icon';icon.textContent=icons[i%icons.length];
      const title=document.createElement('h3');title.textContent=service.title||'Услуга';
      const description=document.createElement('p');description.textContent=service.description||'';
      const link=document.createElement('a');link.href='#contact';link.textContent='Уточнить детали ↗';
      card.append(num,icon,title,description,link);grid.appendChild(card);
    });
  }
}

// Portfolios assembled from photographs supplied in the connected Google Drive.
const projects=(Array.isArray(window.MAX_DRIVE_PROJECTS)&&window.MAX_DRIVE_PROJECTS.length ? window.MAX_DRIVE_PROJECTS : window.MAX_PROJECTS)||[];
const categories=['Все','Квартиры','Санузлы','Дома','Инженерия','Плитка','Металл'];
let currentFilter='Все',activeProject=0,activePhoto=0;
const grid=$('#projectsGrid');
function drawFilters(){
 const holder=$('#projectFilters');holder.replaceChildren();
 for(const c of categories){const b=document.createElement('button');b.type='button';b.textContent=c;b.className=(c===currentFilter?'active':'');b.setAttribute('aria-pressed',String(c===currentFilter));b.addEventListener('click',()=>{currentFilter=c;drawFilters();drawProjects()});holder.appendChild(b)}
}
function drawProjects(){
 grid.replaceChildren();let filtered=projects.map((p,i)=>({...p,idx:i})).filter(p=>currentFilter==='Все'||p.category===currentFilter);
 for(const p of filtered){
  const card=document.createElement('button');card.type='button';card.className='project-card';card.setAttribute('aria-label','Открыть фотографии: '+p.title);
  card.innerHTML='<div class="project-photo"><span class="frame-id">MR / '+String(p.idx+1).padStart(2,'0')+'</span><img loading="lazy" decoding="async" src="'+p.images[0].thumb+'" alt="'+p.images[0].alt+'"><span class="photocount">'+p.images.length+' фото</span></div><div class="project-description"><small>'+p.category+'</small><h3>'+p.title+'</h3><p>'+p.description+'</p></div>';
  card.addEventListener('click',()=>openProject(p.idx));grid.appendChild(card);
 }
 $('#projectsCount').textContent='Показано '+filtered.length+' из '+projects.length+' подборок';
}
const dialog=$('#galleryDialog');
function openProject(i){activeProject=i;activePhoto=0;updateGallery();dialog.showModal()}
function updateGallery(){const p=projects[activeProject],im=p.images[activePhoto];$('#galleryCategory').textContent=p.category;$('#galleryTitle').textContent=p.title;$('#galleryPhoto').src=im.full;$('#galleryPhoto').alt=im.alt;$('#galleryCount').textContent=(activePhoto+1)+' / '+p.images.length;$('#galleryDescription').textContent=p.description;$('#galleryFull').href=im.full;const thumbs=$('#galleryThumbs');thumbs.replaceChildren();p.images.forEach((photo,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Фото '+(i+1));b.setAttribute('aria-pressed',String(i===activePhoto));const img=document.createElement('img');img.src=photo.thumb;img.alt='';b.append(img);b.onclick=()=>{activePhoto=i;updateGallery()};thumbs.append(b)});$('#prevPhoto').disabled=p.images.length<2;$('#nextPhoto').disabled=p.images.length<2}
function movePhoto(d){const n=projects[activeProject].images.length;activePhoto=(activePhoto+d+n)%n;updateGallery()}
$('#closeGallery').addEventListener('click',()=>dialog.close());$('#prevPhoto').addEventListener('click',()=>movePhoto(-1));$('#nextPhoto').addEventListener('click',()=>movePhoto(1));dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});document.addEventListener('keydown',e=>{if(!dialog.open)return;if(e.key==='ArrowRight')movePhoto(1);if(e.key==='ArrowLeft')movePhoto(-1)});
drawFilters();drawProjects();

// Prices are reference figures from the sample URL provided by the project owner.
// These are not verified as МаксРемонт's approved prices.
const raw=(window.MAX_SITE_CONTENT && Array.isArray(window.MAX_SITE_CONTENT.prices) && window.MAX_SITE_CONTENT.prices.length)
  ? window.MAX_SITE_CONTENT.prices.filter(p=>p.visible !== false).map(p=>[p.category,p.name,p.unit,Number(p.price)])
  : [
['Демонтаж','Демонтаж плинтуса ПВХ (без сохранения)','пог. м',55],
['Демонтаж','Демонтаж плинтуса ПВХ (с сохранением)','пог. м',80],
['Демонтаж','Демонтаж линолеума или ковролина','м²',80],
['Демонтаж','Демонтаж ламината без сохранения','м²',120],
['Демонтаж','Демонтаж напольной плитки','м²',280],
['Демонтаж','Демонтаж стяжки до 5 см','м²',320],
['Демонтаж','Демонтаж стяжки до 8 см','м²',380],
['Демонтаж','Демонтаж пола из досок до 32 мм','м²',260],
['Демонтаж','Снятие старых обоев (1 слой)','м²',120],
['Демонтаж','Демонтаж плитки со стен','м²',280],
['Демонтаж','Отбивка штукатурки (обычная)','м²',200],
['Демонтаж','Демонтаж стены в полкирпича','м²',360],
['Демонтаж','Демонтаж кирпичной стены в кирпич','м²',480],
['Демонтаж','Демонтаж перегородки из ГКЛ в 1 слой','м²',270],
['Демонтаж','Демонтаж подвесного потолка','м²',210],
['Полы','Грунтовка пола','м²',50],
['Полы','Гидроизоляция пола битумной мастикой','м²',160],
['Полы','Монтаж керамического плинтуса','пог. м',800],
['Полы','Монтаж декоративного порожка до 1 м','шт.',370],
['Полы','Окраска пола масляной краской в 2 слоя','м²',330],
['Стены','Грунтовка стен','м²',55],
['Стены','Обработка стен бетоноконтактом','м²',120],
['Стены','Обработка стен антиплесенью','м²',105],
['Стены','Выравнивание стен по маякам до 30 мм','м²',550],
['Стены','Монтаж армирующей сетки','м²',240],
['Стены','Шпаклёвка стен под обои','м²',260],
['Стены','Шпаклёвка стен под покраску','м²',320],
['Стены','Шлифовка стен','м²',130],
['Стены','Окраска стен в 2 слоя','м²',330],
['Стены','Поклейка флизелиновых обоев (без подгонки)','м²',350],
['Стены','Поклейка бумажных обоев','м²',540],
['Стены','Поклейка стеклохолста','м²',290],
['Стены','Нанесение жидких обоев','м²',480],
['Стены','Монтаж перегородки из ГКЛ в 1 слой','м²',700],
['Стены','Монтаж перегородки из ГКЛ в 2 слоя','м²',880],
['Стены','Обшивка стен ГКЛ по металлокаркасу','м²',550],
['Стены','Монтаж перфорированного уголка','пог. м',160],
['Плитка','Облицовка стен керамической плиткой 15–35 см','м²',2400],
['Плитка','Облицовка кухонного фартука','м²',2200],
['Плитка','Затирка швов плитки','м²',130],
['Плитка','Облицовка керамическим бордюром','пог. м',650],
['Плитка','Обработка торца плитки под 45°','пог. м',850],
['Плитка','Сверление отверстия в плитке коронкой','шт.',420],
['Потолки','Грунтовка потолка','м²',60],
['Потолки','Шпаклёвка потолка под обои','м²',300],
['Потолки','Шпаклёвка потолка под покраску','м²',370],
['Потолки','Шлифовка потолка','м²',150],
['Потолки','Окраска потолка в 2 слоя','м²',380],
['Потолки','Поклейка стеклохолста на потолок','м²',340],
['Потолки','Монтаж потолочного плинтуса','пог. м',190],
['Потолки','Монтаж потолка из ГКЛ в 1 уровне','м²',790],
['Потолки','Монтаж потолка из ГКЛ в 2 уровнях','м²',960],
['Потолки','Монтаж стандартного натяжного потолка','м²',950],
['Сантехника','Монтаж труб ХВС / ГВС (открыто)','пог. м',300],
['Сантехника','Монтаж канализационных труб (открыто)','пог. м',440],
['Сантехника','Установка счётчика ХВС / ГВС с краном и фильтром','шт.',1600],
['Сантехника','Монтаж канализационного тройника','шт.',450],
['Сантехника','Штробление бетона под трубы до 32 мм','пог. м',350],
['Сантехника','Монтаж радиатора отопления (без байпаса)','место',3500],
['Сантехника','Монтаж фильтра грубой очистки воды','шт.',450],
['Сантехника','Монтаж редуктора давления','шт.',780],
['Сантехника','Монтаж фильтра питьевой воды','шт.',1050],
['Сантехника','Монтаж ревизионного люка ПВХ','шт.',550],
['Электрика','Демонтаж старой открытой проводки','пог. м',50],
['Электрика','Демонтаж люстры','шт.',240],
['Электрика','Демонтаж розетки или выключателя','шт.',160],
['Электрика','Демонтаж автомата','шт.',260],
['Электрика','Монтаж бра настенного','шт.',1500],
['Электрика','Монтаж светодиодной ленты','пог. м',650],
['Электрика','Монтаж электровентилятора','шт.',900],
['Электрика','Монтаж кабельного тёплого пола','м²',1000],
['Электрика','Монтаж тёплого пола на матах','м²',960],
['Дополнительно','Прокладка вентиляции из ПВХ элементов','пог. м',590],
['Дополнительно','Монтаж стандартного экрана под ванну','шт.',1000],
['Дополнительно','Крепление настенного карниза для штор','пог. м',500],
['Дополнительно','Установка подоконника ПВХ','пог. м',460]
];
const prices=raw.map(([category,name,unit,price],id)=>({category,name,unit,price,id}));
const qty=new Map();const catSelect=$('#priceCategory'),body=$('#priceBody');
for(const c of [...new Set(prices.map(x=>x.category))]){let o=document.createElement('option');o.value=c;o.textContent=c;catSelect.appendChild(o)}
function drawPrices(){
 const term=$('#priceSearch').value.toLocaleLowerCase('ru').trim();const c=catSelect.value;
 const rows=prices.filter(p=>(c==='all'||p.category===c)&&p.name.toLocaleLowerCase('ru').includes(term));
 body.replaceChildren();let last='';
 for(const p of rows){
  if(p.category!==last){last=p.category;const tr=document.createElement('tr');tr.className='group-row';const td=document.createElement('td');td.colSpan=5;td.textContent=p.category.toUpperCase();tr.appendChild(td);body.appendChild(tr)}
  const tr=document.createElement('tr');tr.className=qty.get(p.id)?'selected-row':'';
  const name=document.createElement('td');name.textContent=p.name;const unit=document.createElement('td');unit.textContent=p.unit;const price=document.createElement('td');price.textContent=fmt(p.price);
  const vol=document.createElement('td');const input=document.createElement('input');input.className='volume';input.type='number';input.inputMode='decimal';input.min='0';input.max='100000';input.step='any';input.value=qty.get(p.id)||'';input.placeholder='0';input.setAttribute('aria-label','Объём: '+p.name+', '+p.unit);vol.appendChild(input);
  const sum=document.createElement('td');sum.textContent=qty.get(p.id)?fmt(p.price*qty.get(p.id)):'—';if(!qty.get(p.id))sum.className='zero-sum';
  input.addEventListener('input',()=>{let v=Number(input.value);if(!Number.isFinite(v)||v<=0)qty.delete(p.id);else qty.set(p.id,Math.min(v,100000));sum.textContent=qty.get(p.id)?fmt(p.price*qty.get(p.id)):'—';sum.className=qty.get(p.id)?'':'zero-sum';tr.classList.toggle('selected-row',!!qty.get(p.id));drawTotal()});
  tr.append(name,unit,price,vol,sum);body.appendChild(tr)
 }
 $('#priceEmpty').hidden=rows.length!==0;
}
function drawTotal(){let total=0,n=0;for(const p of prices){if(qty.has(p.id)){total+=p.price*qty.get(p.id);n++}}$('#estimateTotal').textContent=fmt(total);$('#estimateItems').textContent=n?n+' '+(n===1?'позиция':(n<5?'позиции':'позиций'))+' в расчёте':'Укажите объём хотя бы одной работы'}
$('#priceSearch').addEventListener('input',drawPrices);catSelect.addEventListener('change',drawPrices);
$('#clearEstimate').addEventListener('click',()=>{qty.clear();drawPrices();drawTotal()});
$('#printEstimate').addEventListener('click',()=>{if(!qty.size){alert('Сначала укажите объём нужных работ в прайсе.');return}const oldSearch=$('#priceSearch').value,oldCat=catSelect.value;$('#priceSearch').value='';catSelect.value='all';drawPrices();window.print();$('#priceSearch').value=oldSearch;catSelect.value=oldCat;drawPrices()});
drawPrices();drawTotal();
const form=$('#contactForm');
const attachments=Array.from(form.querySelectorAll('.lead-attachment'));
const status=$('#leadStatus');
const submit=$('#sendLead');
const ENDPOINT=String(window.MAX_LEAD_ENDPOINT||'').trim();
const endpointOk=/^https:\/\/script\.google\.com\/macros\/s\/[-\w]+\/exec$/.test(ENDPOINT);
const allowedExtensions=new Set(['jpg','jpeg','png','webp','pdf','doc','docx','xls','xlsx']);
const types={
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',
 pdf:'application/pdf',doc:'application/msword',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xls:'application/vnd.ms-excel',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const MAX_FILE_BYTES=10*1024*1024;
const formOpened=Date.now();
let sending=false;
function notify(msg,error=false){
 status.hidden=!msg;
 status.textContent=msg;
 status.classList.toggle('upload-error',error);
 status.setAttribute('role',error?'alert':'status');
}
function attachmentInfo(){
 let total=0,count=0,bad=[];
 for(const input of attachments){
  for(const file of input.files){
   total+=file.size;count++;
   const ext=file.name.split('.').pop()?.toLowerCase();
   if(!allowedExtensions.has(ext)||!file.size)bad.push(file.name);
  }
 }
 return {total,count,bad};
}
function attachmentSummary(){
 const info=attachmentInfo(),el=$('#attachmentSummary');
 el.textContent=info.count
   ? info.count+' файл(ов), '+(info.total/1048576).toFixed(2)+' МБ из 10 МБ'
   : 'Файлы не выбраны';
 el.classList.toggle('upload-error',info.total>MAX_FILE_BYTES||info.bad.length>0);
 return info;
}
attachments.forEach(el=>el.addEventListener('change',()=>{
 const info=attachmentSummary();
 if(info.total>MAX_FILE_BYTES)notify('Общий размер файлов превышает 10 МБ.',true);
 else if(info.bad.length)notify('Допускаются JPG, PNG, WebP, PDF, DOC/DOCX и XLS/XLSX.',true);
 else notify('');
}));
function encodeFile(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(Error('Не удалось прочитать файл '+file.name));
  reader.onload=()=>{
   const base64=String(reader.result).split(',')[1]||'';
   resolve({name:file.name.slice(0,120),type:types[file.name.split('.').pop().toLowerCase()],base64});
  };
  reader.readAsDataURL(file);
 });
}
function gatewayReply(nonce){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{cleanup();reject(Error('Google не подтвердил получение. Проверьте соединение и не отправляйте заявку повторно, пока не убедитесь, что письмо не пришло.'))},60000);
  function cleanup(){clearTimeout(timer);removeEventListener('message',onMessage)}
  function onMessage(e){
   if(!/^https:\/\/(?:[a-z0-9-]+\.)*googleusercontent\.com$/.test(e.origin)&&
      e.origin!=='https://script.google.com')return;
   const data=e.data;
   if(!data||data.channel!=='maxremont-leads-v1'||data.nonce!==nonce)return;
   cleanup();
   if(data.ok===true)resolve();
   else reject(Error(String(data.error||'Отправка не завершена.').slice(0,200)));
  }
  addEventListener('message',onMessage);
 });
}
function postThroughIframe(payload){
 const frame=$('#leadTransportFrame');
 if(!frame)throw Error('Не настроен безопасный канал отправки.');
 const transport=document.createElement('form');
 transport.method='POST';
 transport.action=ENDPOINT;
 transport.target=frame.name;
 transport.enctype='application/x-www-form-urlencoded';
 transport.acceptCharset='UTF-8';
 transport.style.display='none';
 const input=document.createElement('input');
 input.type='hidden';input.name='payload';input.value=JSON.stringify(payload);
 transport.append(input);
 document.body.append(transport);
 try{transport.submit()}
 finally{transport.remove()}
}
if(!endpointOk){
 notify('Приём заявок временно не настроен. Форма не отправляет личные данные до подключения Google.',true);
 submit.disabled=true;
}else{
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(sending)return;
  const name=$('#leadName').value.trim(),phone=$('#leadPhone').value.trim(),
        email=$('#leadEmail').value.trim(),message=$('#leadMessage').value.trim(),
        honey=form.querySelector('input[name="_honey"]')?.value||'';
  const info=attachmentSummary();
  if(!name||!phone||!message||!form.reportValidity()){
   notify('Укажите имя, телефон, описание задачи и согласие на обработку данных.',true);return;
  }
  if(!/^[+\d\s()\-]{7,25}$/.test(phone)){
   notify('Проверьте номер телефона.',true);return;
  }
  if(info.total>MAX_FILE_BYTES||info.bad.length){
   notify('Удалите недопустимые или слишком большие вложения.',true);return;
  }
  const selected=prices.filter(p=>qty.has(p.id));
  const estimate=selected.length
   ? selected.map(p=>p.name+' — '+qty.get(p.id)+' '+p.unit+' × '+fmt(p.price)+' = '+fmt(qty.get(p.id)*p.price)).join('\n')
     +'\nИтого: '+fmt(selected.reduce((total,p)=>total+qty.get(p.id)*p.price,0))
     +'\n(цены ориентировочные, требуют подтверждения)'
   : 'Позиции прайса не выбраны';
  $('#leadEstimate').value=estimate;
  sending=true;submit.disabled=true;
  const initial=submit.innerHTML;
  submit.textContent='Отправляем заявку и файлы…';
  notify('Подготавливаем вложения и передаём заявку через Google.');
  try{
   const files=[];
   for(const input of attachments)for(const file of input.files)files.push(await encodeFile(file));
   const nonce=crypto.randomUUID();
   const payload={nonce,name,phone,email,service:$('#leadService').value,
     message,estimate,files,honey,elapsedMs:Date.now()-formOpened};
   const confirmation=gatewayReply(nonce);
   postThroughIframe(payload);
   await confirmation;
   form.reset();attachmentSummary();
   notify('Заявка и файлы отправлены. Спасибо! Мы свяжемся с Вами.');
  }catch(err){
   notify(err.message||'Не удалось отправить заявку. Повторите позже.',true);
  }finally{
   sending=false;submit.disabled=false;submit.innerHTML=initial;
  }
 });
}

})();


document.addEventListener('click', e => {const a=e.target.closest('a[href="#top"]');if(!a)return;e.preventDefault();document.getElementById('nav')?.classList.remove('open');const m=document.getElementById('menuToggle');m?.setAttribute('aria-expanded','false');m?.setAttribute('aria-label','Открыть меню');window.scrollTo({top:0,left:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});
