/**
 * MaxRemont lead receiver — Google Apps Script Web App.
 * The destination address MUST exist only in Script Properties (LEAD_RECIPIENT).
 * Deploy as: Execute as "Me", Access "Anyone".
 * This project does not need Google Cloud billing or a service-account JSON key.
 *
 * Browser sends 1 application/x-www-form-urlencoded field "payload" containing
 * JSON and base64 files via a hidden iframe. The success message is dispatched
 * only after MailApp.sendEmail() returns without throwing.
 */
const SITE_ORIGIN_ = 'https://valentinvolkov.github.io';
const MAX_BYTES_ = 10 * 1024 * 1024;
const MAX_FILES_ = 3;
const ALLOWED_TYPES_ = Object.freeze({
  'image/jpeg': ['jpg','jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
  'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx']
});

function setupLeadReceiver() {
  const recipient = PropertiesService.getScriptProperties().getProperty('LEAD_RECIPIENT');
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
    throw new Error('В настройках проекта задайте свойство LEAD_RECIPIENT с рабочим адресом получателя.');
  }
  const remaining = MailApp.getRemainingDailyQuota();
  Logger.log('Настройка действительна. Доступно получателей почты сегодня: ' + remaining);
}

function safeReply_(result) {
  // Trusted origin is constant; neither recipient, message nor attachments
  // are ever inserted into the response page.
  const data = JSON.stringify(result).replace(/</g,'\\u003c');
  const html = '<!doctype html><meta charset="UTF-8"><title>MaxRemont</title>' +
    '<script>window.top.postMessage(' + data + ',' +
    JSON.stringify(SITE_ORIGIN_) + ');</script>';
  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function error_(nonce, message) {
  return safeReply_({channel:'maxremont-leads-v1',nonce:String(nonce||'').slice(0,100),
    ok:false,error:message});
}

function clean_(v, len) {
  return String(v == null ? '' : v).trim().slice(0,len).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
}

function sha_(v) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(v))
    .map(function(n){return ('0'+(n&255).toString(16)).slice(-2);}).join('');
}

function fileMagicOk_(bytes,ext) {
  if(bytes.length < 8)return false;
  const u = bytes.map(function(n){return n&255;});
  const is = function(a){return a.every(function(x,i){return u[i]===x;});};
  if(ext==='jpg'||ext==='jpeg')return is([255,216,255]);
  if(ext==='png')return is([137,80,78,71,13,10,26,10]);
  if(ext==='webp')return is([82,73,70,70])&&u.slice(8,12).join(',')==='87,69,66,80';
  if(ext==='pdf')return is([37,80,68,70,45]);
  if(ext==='doc'||ext==='xls')return is([208,207,17,224,161,177,26,225]);
  if(ext==='docx'||ext==='xlsx')return is([80,75,3,4]);
  return false;
}

function readAttachments_(items) {
  if(!Array.isArray(items)||items.length>MAX_FILES_)throw new Error('Допустимо не более трёх файлов.');
  let total=0;
  return items.map(function(item){
    const rawName = clean_(item.name,120).replace(/[\\/<>:"|?*]/g,'_');
    const mime = clean_(item.type,140).toLowerCase();
    const ext = rawName.split('.').pop().toLowerCase();
    if(!rawName||!ALLOWED_TYPES_[mime]||ALLOWED_TYPES_[mime].indexOf(ext)<0)
      throw new Error('Недопустимый формат вложения.');
    if(typeof item.base64 !== 'string'||!item.base64.length||
       item.base64.length>Math.ceil(MAX_BYTES_*4/3)+8||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.base64))
      throw new Error('Недопустимый файл.');
    const bytes=Utilities.base64Decode(item.base64);
    total+=bytes.length;
    if(bytes.length===0||total>MAX_BYTES_)throw new Error('Общий размер вложений превышает 10 МБ.');
    if(!fileMagicOk_(bytes,ext))throw new Error('Формат файла не соответствует содержимому.');
    return Utilities.newBlob(bytes,mime,rawName);
  });
}

function doGet() {
  return ContentService.createTextOutput('MaxRemont form receiver. No public admin interface.');
}

function doPost(e) {
  let nonce = '';
  try {
    const raw = e && e.parameter && e.parameter.payload;
    if(typeof raw !== 'string' || raw.length > 15000000)
      return error_('', 'Размер заявки превышен.');
    const data = JSON.parse(raw);
    nonce=clean_(data.nonce,100);
    if(!/^[a-f0-9-]{36}$/i.test(nonce))
      return error_('', 'Ошибка идентификатора заявки.');

    // A filled hidden trap indicates an automatic spam submission.
    if(clean_(data.honey,200))
      return error_(nonce,'Заявка не прошла проверку.');
    if(!Number.isFinite(data.elapsedMs)||data.elapsedMs<3000||data.elapsedMs>86400000)
      return error_(nonce,'Пожалуйста, заполните форму заново.');
    const name=clean_(data.name,80),phone=clean_(data.phone,25),
      email=clean_(data.email,150),service=clean_(data.service,120),
      message=clean_(data.message,2000),estimate=clean_(data.estimate,6000);
    if(!name||!phone||!message || !/^[+\d\s()\-]{7,25}$/.test(phone) ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
      return error_(nonce,'Проверьте обязательные поля и номер телефона.');

    const attachments=readAttachments_(data.files||[]);
    const recipient=PropertiesService.getScriptProperties().getProperty('LEAD_RECIPIENT');
    if(!recipient||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim()))
      return error_(nonce,'Приём заявок ещё не настроен.');

    const lock=LockService.getScriptLock();
    if(!lock.tryLock(15000))return error_(nonce,'Сервис занят, повторите запрос.');
    try{
      const cache=CacheService.getScriptCache();
      const finger='lead_'+sha_(phone+'|'+message).slice(0,45);
      if(cache.get('nonce_'+nonce)||cache.get(finger))
        return error_(nonce,'Такая заявка уже отправлена. Повторите позднее.');
      const current=Number(cache.get('global_count')||0);
      if(current>=30)return error_(nonce,'Слишком много заявок. Попробуйте позже.');
      if(MailApp.getRemainingDailyQuota()<1)
        return error_(nonce,'Лимит отправки писем исчерпан. Попробуйте позже.');

      const body=[
        'Новая заявка с сайта МаксРемонт',
        'Имя: '+name,
        'Телефон: '+phone,
        'Email заявителя: '+(email||'не указан'),
        'Работы: '+service,
        'Описание задачи:',
        message,
        '',
        'Предварительная смета:',
        estimate||'Не выбраны позиции прайса',
        '',
        'Файлов: '+attachments.length,
        'Дата получения: '+new Date().toISOString()
      ].join('\n');
      const options={
        to:recipient.trim(),
        subject:'МаксРемонт — новая заявка с сайта',
        body:body,
        name:'МаксРемонт',
        attachments:attachments
      };
      if(email)options.replyTo=email;
      MailApp.sendEmail(options);
      cache.put('nonce_'+nonce,'1',600);
      cache.put(finger,'1',120);
      cache.put('global_count',String(current+1),600);
      return safeReply_({channel:'maxremont-leads-v1',nonce:nonce,ok:true});
    }finally{
      lock.releaseLock();
    }
  }catch(err){
    // Avoid returning stack traces, address or message contents to the visitor.
    console.error('Lead receiver failed: '+(err && err.name||'Error'));
    return error_(nonce,'Не удалось отправить заявку. Проверьте вложения и повторите позже.');
  }
}
