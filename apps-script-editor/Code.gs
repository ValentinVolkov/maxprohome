/**
 * МаксРемонт — защищённый редактор содержимого сайта.
 *
 * ОБЯЗАТЕЛЬНЫЕ НАСТРОЙКИ WEB APP:
 * Execute as: User accessing the web app (Пользователь, открывающий приложение).
 * Who has access: Anyone with Google account (или более ограниченный вариант).
 *
 * ВАЖНО: если Session.getActiveUser().getEmail() пуст, доступ запрещается.
 * Каждый серверный метод проверяет пользователя, не только doGet().
 */
const MAX_CONFIG = Object.freeze({
  spreadsheetId: '1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0',
  editors: [
    'studia182@gmail.com',
    'max_5425@mail.ru'
  ],
  tabs: {
    prices: {name: 'Прайс', headers: ['Категория', 'Название работы', 'Ед.', 'Цена, ₽', 'Показывать'], width: 5},
    services: {name: 'Услуги', headers: ['Порядок', 'Услуга', 'Описание', 'Показывать'], width: 4},
    texts: {name: 'Тексты', headers: ['Ключ', 'Текст'], width: 2}
  }
});

function authorizedEmail_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!email || MAX_CONFIG.editors.indexOf(email) === -1) {
    throw new Error('Доступ запрещён: войдите через разрешённый аккаунт Google.');
  }
  return email;
}

function allowedTab_(tabName) {
  const tab = MAX_CONFIG.tabs[String(tabName)];
  if (!tab) throw new Error('Неизвестный раздел редактора.');
  return tab;
}

function spreadsheet_() {
  authorizedEmail_();
  return SpreadsheetApp.openById(MAX_CONFIG.spreadsheetId);
}

function sheet_(tabName) {
  const cfg = allowedTab_(tabName);
  const sheet = spreadsheet_().getSheetByName(cfg.name);
  if (!sheet) throw new Error('Лист «' + cfg.name + '» не найден.');
  return {sheet, cfg};
}

function doGet() {
  try {
    authorizedEmail_();
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('МаксРемонт — защищённая панель управления')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (error) {
    return HtmlService.createHtmlOutput(
      '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Доступ запрещён</title>' +
      '<body style="font:16px system-ui;background:#090f1d;color:#eef8ff;padding:32px">' +
      '<h1>Доступ закрыт</h1><p>Для управления сайтом войдите через Google-аккаунт с разрешённым доступом.</p>' +
      '<p>Если Вы владелец, проверьте настройки развёртывания Web App.</p></body></html>'
    ).setTitle('Доступ запрещён');
  }
}

function getEditorData(tabName) {
  const {sheet, cfg} = sheet_(tabName);
  const last = sheet.getLastRow();
  if (last < 2) return {rows: [], headers: cfg.headers, email: authorizedEmail_()};
  const data = sheet.getRange(2, 1, last - 1, cfg.width).getValues();
  return {
    email: authorizedEmail_(),
    headers: cfg.headers,
    rows: data.map((values, i) => ({
      row: i + 2,
      values: values.map(v => v === null || v === undefined ? '' : String(v))
    })).filter(o => o.values.some(v => v.trim() !== ''))
  };
}

function validateCells_(tabName, values) {
  const cfg = allowedTab_(tabName);
  if (!Array.isArray(values) || values.length !== cfg.width) {
    throw new Error('Неверное количество полей.');
  }
  const clean = values.map(v => String(v ?? '').trim());
  if (clean.some(v => v.length > 2000)) throw new Error('Максимум 2000 символов в поле.');

  if (tabName === 'prices') {
    if (!clean[0] || !clean[1]) throw new Error('Заполните категорию и название работы.');
    const n = Number(clean[3].replace(/\s/g, '').replace(',', '.'));
    if (!clean[3] || !Number.isFinite(n) || n < 0 || n > 100000000) {
      throw new Error('Цена должна быть числом от 0 до 100 000 000.');
    }
    clean[3] = n;
    clean[4] = flag_(clean[4]);
  } else if (tabName === 'services') {
    if (!clean[1]) throw new Error('Укажите название услуги.');
    if (!/^\d{1,5}$/.test(clean[0])) throw new Error('Порядок — целое число от 0 до 99999.');
    clean[0] = Number(clean[0]);
    clean[3] = flag_(clean[3]);
  } else {
    if (!clean[0] || !clean[1]) throw new Error('Ключ и текст обязательны.');
    // Первичный ключ текстового поля менять нельзя в интерфейсе редактирования.
    const allowed = [
      'hero_title', 'hero_description', 'services_title', 'services_description',
      'portfolio_title', 'portfolio_description', 'steps_title', 'pricing_title',
      'contact_title', 'contact_description'
    ];
    if (!allowed.includes(clean[0])) throw new Error('Неизвестный текстовый ключ.');
  }
  return clean;
}

function flag_(s) {
  const value = String(s || '').trim().toLowerCase();
  if (['да', '1', 'true', 'yes', 'вкл'].includes(value)) return 'Да';
  if (['нет', '0', 'false', 'no', 'выкл'].includes(value)) return 'Нет';
  throw new Error('Для видимости используйте «Да» или «Нет».');
}

function saveEditorRow(tabName, rowIndex, values, previousValues) {
  authorizedEmail_();
  const {sheet, cfg} = sheet_(tabName);
  const row = Number(rowIndex);
  if (!Number.isInteger(row) || row < 2 || row > sheet.getLastRow()) {
    throw new Error('Строка не найдена.');
  }
  const clean = validateCells_(tabName, values);
  if (tabName === 'texts') {
    const actualKey = String(sheet.getRange(row, 1).getValue());
    if (clean[0] !== actualKey) throw new Error('Ключ текста нельзя менять.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const range = sheet.getRange(row, 1, 1, cfg.width);
    const current = range.getValues()[0].map(v => String(v ?? '').trim());
    if (Array.isArray(previousValues) &&
        (previousValues.length !== cfg.width ||
         previousValues.some((v, i) => String(v ?? '').trim() !== current[i]))) {
      throw new Error('Данные уже изменены другим редактором. Обновите список перед сохранением.');
    }
    range.setValues([clean]);
    SpreadsheetApp.flush();
    return {ok: true, row};
  } finally {
    lock.releaseLock();
  }
}

function addEditorRow(tabName, values) {
  authorizedEmail_();
  if (tabName === 'texts') throw new Error('Новые системные ключи добавляются разработчиком.');
  const {sheet, cfg} = sheet_(tabName);
  const clean = validateCells_(tabName, values);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.appendRow(clean);
    SpreadsheetApp.flush();
    return {ok: true, row: sheet.getLastRow()};
  } finally {
    lock.releaseLock();
  }
}
