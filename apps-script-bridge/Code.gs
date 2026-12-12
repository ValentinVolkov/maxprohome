/**
 * MaxRemont: keyless Google Sheets bridge for a Cloudflare Worker.
 * Deploy as a Web App:
 *   Execute as: Me (the Google Sheets owner)
 *   Who has access: Anyone
 *
 * All requests must have a valid HMAC-SHA256 signature and a fresh nonce.
 * Never deploy this without first running setupBridge() in the editor.
 */
const MAXREMONT_SHEET_ID = '1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0';
const MAXREMONT_HEADERS = {
  'Прайс': ['Категория', 'Название работы', 'Ед.', 'Цена, ₽', 'Показывать'],
  'Услуги': ['Порядок', 'Услуга', 'Описание', 'Показывать'],
  'Тексты': ['Ключ', 'Текст']
};
const MAXREMONT_TEXT_KEYS = [
  'hero_title', 'hero_description', 'services_title', 'services_description',
  'portfolio_title', 'portfolio_description', 'steps_title', 'pricing_title',
  'contact_title', 'contact_description'
];

/**
 * RUN ONCE MANUALLY in the Apps Script editor.
 * Creates a random 128-character bridge secret in Script Properties.
 * Copy the BRIDGE_SECRET from Project Settings -> Script properties
 * into Cloudflare secret GAS_BRIDGE_SECRET. Do NOT post it in chats.
 */
function setupBridge() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('BRIDGE_SECRET')) {
    const secret = Array.from({length: 4}, function () {
      return Utilities.getUuid().replace(/-/g, '');
    }).join('');
    props.setProperty('BRIDGE_SECRET', secret);
  }
  props.setProperty('SHEET_ID', MAXREMONT_SHEET_ID);
  // Forces the owner to consent to spreadsheet access before public use.
  const sheet = SpreadsheetApp.openById(MAXREMONT_SHEET_ID);
  Logger.log('Bridge setup: OK; spreadsheet: ' + sheet.getName() + '. Secret stored in Script Properties.');
}

function bridgeReply_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    return ('0' + (b & 255).toString(16)).slice(-2);
  }).join('');
}

function hashRow_(values) {
  return bytesToHex_(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(values.map(function (x) { return String(x == null ? '' : x); })),
    Utilities.Charset.UTF_8
  ));
}

function safeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readSpec_(raw) {
  const match = /^'(Прайс|Услуги|Тексты)'!([A-E])(\d+):([A-E])(\d+)$/.exec(raw);
  const append = /^'(Прайс|Услуги)'!A:([D-E])$/.exec(raw);
  if (!match && !append) throw new Error('Недопустимый диапазон');
  const name = match ? match[1] : append[1];
  const headers = MAXREMONT_HEADERS[name];
  if (!headers) throw new Error('Неизвестный раздел');
  if (append) {
    if (append[2].charCodeAt(0) - 64 !== headers.length) throw new Error('Неверные столбцы');
    return {name: name, headers: headers, append: true};
  }
  const firstCol = match[2].charCodeAt(0) - 64;
  const lastCol = match[4].charCodeAt(0) - 64;
  const firstRow = Number(match[3]), lastRow = Number(match[5]);
  if (firstCol !== 1 || lastCol !== headers.length ||
      firstRow < 1 || lastRow < firstRow || lastRow > 1000) throw new Error('Недопустимый диапазон');
  return {name: name, headers: headers, firstRow: firstRow, lastRow: lastRow, append: false};
}

function ensureHeaders_(sheet, spec) {
  const headers = sheet.getRange(1, 1, 1, spec.headers.length).getValues()[0].map(String);
  for (let i = 0; i < spec.headers.length; i++) {
    if (headers[i] !== spec.headers[i]) throw new Error('Заголовки таблицы изменились');
  }
}

function normalizeValues_(name, values) {
  const headers = MAXREMONT_HEADERS[name];
  if (!Array.isArray(values) || values.length !== 1 || !Array.isArray(values[0]) ||
      values[0].length !== headers.length) throw new Error('Неверный формат полей');
  const cells = values[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  if (cells.some(function (v) {return v.length > 2000;})) throw new Error('Поле слишком длинное');
  if (name === 'Прайс') {
    if (!cells[0] || !cells[1] || !cells[2] ||
        !/^\d+(?:\.\d+)?$/.test(cells[3]) ||
        Number(cells[3]) > 100000000 || !['Да', 'Нет'].includes(cells[4]))
      throw new Error('Неверные данные прайса');
  } else if (name === 'Услуги') {
    if (!/^\d{1,5}$/.test(cells[0]) || !cells[1] ||
        !['Да', 'Нет'].includes(cells[3])) throw new Error('Неверные данные услуг');
  } else if (name === 'Тексты') {
    if (MAXREMONT_TEXT_KEYS.indexOf(cells[0]) < 0 || !cells[1]) {
      throw new Error('Неверные данные текстового поля');
    }
  }
  return cells;
}

function executeBridge_(data) {
  const spec = readSpec_(String(data.range || ''));
  const book = SpreadsheetApp.openById(MAXREMONT_SHEET_ID);
  const sheet = book.getSheetByName(spec.name);
  if (!sheet) throw new Error('Лист не найден');
  ensureHeaders_(sheet, spec);

  if (data.method === 'READ') {
    if (spec.append) throw new Error('Неверный диапазон чтения');
    return {ok: true, values: sheet.getRange(
      spec.firstRow, 1, spec.lastRow - spec.firstRow + 1, spec.headers.length
    ).getValues()};
  }

  if (data.method !== 'WRITE' && data.method !== 'APPEND') {
    throw new Error('Операция запрещена');
  }
  const cells = normalizeValues_(spec.name, data.values);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('Таблица занята. Повторите операцию.');
  try {
    ensureHeaders_(sheet, spec);
    if (data.method === 'WRITE') {
      if (spec.append || spec.firstRow !== spec.lastRow || spec.firstRow < 2) {
        throw new Error('Недопустимая строка');
      }
      if (!/^[a-f0-9]{64}$/.test(String(data.expectedRevision || ''))) {
        throw new Error('Не указан контроль изменений');
      }
      const cellRange = sheet.getRange(spec.firstRow, 1, 1, spec.headers.length);
      const old = cellRange.getValues()[0];
      if (!old.some(function (v) {return String(v).trim();}) ||
          !safeEqual_(hashRow_(old), data.expectedRevision)) {
        return {ok: false, code: 'CONFLICT', error: 'Данные уже изменены. Обновите список.'};
      }
      if (spec.name === 'Тексты' && cells[0] !== String(old[0])) {
        throw new Error('Ключ текстового поля менять нельзя');
      }
      cellRange.setValues([cells]);
    } else {
      if (!spec.append || spec.name === 'Тексты') throw new Error('Добавление запрещено');
      if (sheet.getLastRow() >= 1000) throw new Error('Превышено ограничение строк');
      sheet.appendRow(cells);
    }
    SpreadsheetApp.flush();
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('BRIDGE_SECRET');
    if (!secret || secret.length < 64) {
      return bridgeReply_({ok: false, code: 'UNAUTHORIZED', error: 'Bridge не настроен'});
    }
    const input = JSON.parse(e.postData.contents);
    if (!input || typeof input.payload !== 'string' || typeof input.signature !== 'string' ||
        input.payload.length > 30000 || !/^[a-f0-9]{64}$/.test(input.signature)) {
      return bridgeReply_({ok: false, code: 'UNAUTHORIZED', error: 'Подпись отсутствует'});
    }
    const expected = bytesToHex_(Utilities.computeHmacSha256Signature(
      input.payload, secret, Utilities.Charset.UTF_8
    ));
    if (!safeEqual_(expected, input.signature)) {
      return bridgeReply_({ok: false, code: 'UNAUTHORIZED', error: 'Недопустимая подпись'});
    }
    const data = JSON.parse(input.payload);
    if (!Number.isFinite(data.ts) || Math.abs(Date.now() - data.ts) > 5 * 60 * 1000 ||
        typeof data.nonce !== 'string' || !/^[0-9a-f-]{36}$/.test(data.nonce)) {
      return bridgeReply_({ok: false, code: 'UNAUTHORIZED', error: 'Запрос устарел'});
    }
    const cache = CacheService.getScriptCache();
    const nonceLock = LockService.getScriptLock();
    if (!nonceLock.tryLock(15000)) {
      return bridgeReply_({ok: false, error: 'Сервис занят'});
    }
    try {
      if (cache.get('nonce:' + data.nonce)) {
        return bridgeReply_({ok: false, code: 'UNAUTHORIZED', error: 'Повторный запрос'});
      }
      cache.put('nonce:' + data.nonce, '1', 600);
    } finally {
      nonceLock.releaseLock();
    }
    return bridgeReply_(executeBridge_(data));
  } catch (error) {
    // Don't expose stack traces or configuration values in the HTTP response.
    const msg = String(error && error.message || 'Ошибка сервера');
    Logger.log('Bridge error: ' + msg);
    return bridgeReply_({ok: false, error: msg.slice(0, 160)});
  }
}

// No public GET endpoint: health is checked directly on the Cloudflare Worker.
