import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from "jose";

// Public Google signing keys. jose validates RS256 signature, aud, iss, exp, nbf.
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const FIELDS = {
  prices: { tab: "Прайс", headers: ["Категория", "Название работы", "Ед.", "Цена, ₽", "Показывать"] },
  services: { tab: "Услуги", headers: ["Порядок", "Услуга", "Описание", "Показывать"] },
  texts: { tab: "Тексты", headers: ["Ключ", "Текст"] }
};
const TEXT_KEYS = new Set([
  "hero_title", "hero_description", "services_title", "services_description",
  "portfolio_title", "portfolio_description", "steps_title", "pricing_title",
  "contact_title", "contact_description"
]);
const SHEET_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_SHEETS_BASE = "https://sheets.googleapis.com/v4/spreadsheets/";
let googleAccessTokenCache = null;

class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function cleanEmail(text) {
  return String(text || "").trim().toLowerCase();
}

function allowedOrigins(env) {
  return new Set(String(env.ALLOWED_ORIGINS || "https://valentinvolkov.github.io")
    .split(",").map(x => x.trim().replace(/\/$/, "")).filter(Boolean));
}

function headersFor(request, env) {
  const headers = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer"
  };
  const origin = request.headers.get("origin")?.replace(/\/$/, "");
  if (origin && allowedOrigins(env).has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, POST, PUT, OPTIONS";
    headers["access-control-allow-headers"] = "Authorization, Content-Type";
    headers["access-control-max-age"] = "600";
    headers.vary = "Origin";
  }
  return headers;
}

function wrapResponse(response, request, env) {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(headersFor(request, env))) out.headers.set(k, v);
  return out;
}

function requireConfig(env) {
  if (!env.SHEET_ID || !env.GOOGLE_OAUTH_CLIENT_ID || !env.EDITOR_EMAILS ||
      !env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    throw new ApiError("Worker ещё не настроен: проверьте Cloudflare secrets и variables.", 503);
  }
}

async function authenticate(request, env) {
  const authorization = request.headers.get("authorization") || "";
  const match = /^Bearer ([^\s]+)$/.exec(authorization);
  if (!match || match[1].length > 12000) {
    throw new ApiError("Требуется вход через Google", 401);
  }
  let claims;
  try {
    const verified = await jwtVerify(match[1], googleKeys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.GOOGLE_OAUTH_CLIENT_ID,
      algorithms: ["RS256"],
      clockTolerance: 30
    });
    claims = verified.payload;
  } catch {
    throw new ApiError("Сессия истекла или Google ID-токен недействителен", 401);
  }
  if (claims.email_verified !== true || !claims.sub) {
    throw new ApiError("Google-адрес не подтверждён", 403);
  }
  const email = cleanEmail(claims.email);
  const allow = new Set(String(env.EDITOR_EMAILS).split(",").map(cleanEmail).filter(Boolean));
  if (!allow.has(email)) {
    throw new ApiError("У этого Google-аккаунта нет прав редактора", 403);
  }
  return { email, sub: claims.sub };
}

function getServiceAccount(env) {
  let service;
  try {
    service = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw new ApiError("Некорректный секрет Google Service Account", 503);
  }
  // Explicit field-name diagnostics; never echo key material or its values.
  const required = ["type", "client_email", "private_key", "private_key_id"];
  const missing = required.filter(field => typeof service?.[field] !== "string" ||
    service[field].trim() === "");
  if (missing.length || service.type !== "service_account") {
    const hint = service?.type === "authorized_user" || service?.web || service?.installed
      ? " Загружен OAuth client JSON, а нужен JSON-ключ Service Account."
      : "";
    const details = missing.length ? " Отсутствуют поля: " + missing.join(", ") + "." : "";
    throw new ApiError("Неверный GOOGLE_SERVICE_ACCOUNT_JSON." + details + hint +
      " Проверьте Cloudflare Secret: вставьте полный JSON-ключ сервисного аккаунта, не OAuth Client ID.", 503);
  }
  return service;
}

async function googleAccessToken(env) {
  const svc = getServiceAccount(env);
  const now = Math.floor(Date.now() / 1000);
  if (googleAccessTokenCache?.email === svc.client_email && googleAccessTokenCache.expires > now + 90) {
    return googleAccessTokenCache.value;
  }
  let privateKey;
  try {
    privateKey = await importPKCS8(svc.private_key, "RS256");
  } catch {
    throw new ApiError("Сервисный ключ Google не читается", 503);
  }
  const assertion = await new SignJWT({
    scope: SHEET_SCOPE
  }).setProtectedHeader({ alg: "RS256", typ: "JWT", kid: svc.private_key_id })
    .setIssuer(svc.client_email).setSubject(svc.client_email)
    .setAudience(GOOGLE_TOKEN_ENDPOINT).setIssuedAt(now).setExpirationTime(now + 3500)
    .sign(privateKey);

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) {
    console.error("Google OAuth token exchange returned", response.status);
    throw new ApiError("Google не выдал токен доступа к таблице", 503);
  }
  googleAccessTokenCache = {
    email: svc.client_email,
    value: result.access_token,
    expires: now + Math.min(Number(result.expires_in) || 3500, 3500)
  };
  return result.access_token;
}

function section(name) {
  if (!Object.hasOwn(FIELDS, name)) throw new ApiError("Неизвестный раздел", 404);
  return FIELDS[name];
}

function range(tab, cells) {
  return encodeURIComponent("'" + tab + "'!" + cells);
}

async function sheetsRequest(env, method, suffix, body) {
  const token = await googleAccessToken(env);
  const res = await fetch(GOOGLE_SHEETS_BASE + encodeURIComponent(env.SHEET_ID) + suffix, {
    method,
    headers: {
      authorization: "Bearer " + token,
      ...(body ? { "content-type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Google Sheets error status", res.status);
    if (res.status === 401 || res.status === 403) {
      googleAccessTokenCache = null;
      throw new ApiError("Сервисному аккаунту нужен доступ редактора к таблице и включённый Google Sheets API", 503);
    }
    if (res.status === 404) throw new ApiError("Google Таблица не найдена или недоступна", 503);
    throw new ApiError("Ошибка Google Sheets API", 502);
  }
  return data;
}

async function getValues(env, tab, cells) {
  const data = await sheetsRequest(env, "GET", "/values/" + range(tab, cells) +
    "?valueRenderOption=UNFORMATTED_VALUE");
  return data.values || [];
}

function padded(values, count) {
  return Array.from({ length: count }, (_, i) => String(values[i] ?? ""));
}

async function ensureHeaders(env, spec) {
  const last = String.fromCharCode(64 + spec.headers.length);
  const actual = padded((await getValues(env, spec.tab, "A1:" + last + "1"))[0] || [], spec.headers.length);
  if (actual.some((v, i) => v !== spec.headers[i])) {
    throw new ApiError("Заголовки таблицы изменились. Сохранение отменено.", 409);
  }
}

async function digest(values) {
  const bytes = new TextEncoder().encode(JSON.stringify(values));
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(result)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function flag(value) {
  const str = String(value).trim().toLowerCase();
  if (["да", "true", "1", "yes"].includes(str)) return "Да";
  if (["нет", "false", "0", "no"].includes(str)) return "Нет";
  throw new ApiError("В поле «Показывать» выберите Да или Нет");
}

function validate(name, values, previous) {
  const spec = section(name);
  if (!Array.isArray(values) || values.length !== spec.headers.length) {
    throw new ApiError("Количество полей не совпадает с формой");
  }
  const clean = values.map(v => String(v ?? "").trim());
  if (clean.some(x => x.length > 2000)) throw new ApiError("Максимум 2000 символов в поле");
  if (name === "prices") {
    if (!clean[0] || !clean[1] || !clean[2]) throw new ApiError("Заполните категорию, название и единицу");
    const number = Number(clean[3].replace(/\s/g, "").replace(",", "."));
    if (!clean[3] || !Number.isFinite(number) || number < 0 || number > 100000000) {
      throw new ApiError("Цена должна быть числом от 0 до 100 000 000");
    }
    clean[3] = String(number);
    clean[4] = flag(clean[4]);
  } else if (name === "services") {
    if (!/^\d{1,5}$/.test(clean[0]) || !clean[1]) {
      throw new ApiError("Укажите порядок (0–99999) и название услуги");
    }
    clean[0] = String(Number(clean[0]));
    clean[3] = flag(clean[3]);
  } else {
    if (!TEXT_KEYS.has(clean[0]) || !clean[1]) throw new ApiError("Неверный ключ или пустой текст");
    if (previous && clean[0] !== previous[0]) throw new ApiError("Ключ текстового поля менять нельзя");
  }
  return clean;
}

async function readSection(env, name) {
  const spec = section(name);
  await ensureHeaders(env, spec);
  const last = String.fromCharCode(64 + spec.headers.length);
  const rows = await getValues(env, spec.tab, "A2:" + last + "1000");
  const items = await Promise.all(rows.map(async (row, index) => {
    const values = padded(row, spec.headers.length);
    return { row: index + 2, values, revision: await digest(values) };
  }));
  return json({ headers: spec.headers, items: items.filter(item => item.values.some(x => x.trim())) });
}

async function writeSection(env, name, row, request, identity) {
  if (!Number.isInteger(row) || row < 2 || row > 1000) throw new ApiError("Строка вне диапазона");
  const spec = section(name);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !/^[a-f0-9]{64}$/.test(String(body.revision || ""))) {
    throw new ApiError("Необходима актуальная версия строки", 409);
  }
  await ensureHeaders(env, spec);
  const last = String.fromCharCode(64 + spec.headers.length);
  const cells = "A" + row + ":" + last + row;
  const rows = await getValues(env, spec.tab, cells);
  const old = padded(rows[0] || [], spec.headers.length);
  if (!old.some(v => v.trim())) throw new ApiError("Строка удалена или перемещена", 409);
  if ((await digest(old)) !== body.revision) {
    throw new ApiError("Строка уже изменена. Обновите список перед сохранением.", 409);
  }
  const values = validate(name, body.values, old);
  await sheetsRequest(env, "PUT", "/values/" + range(spec.tab, cells) +
    "?valueInputOption=RAW", {
      range: "'" + spec.tab + "'!" + cells,
      majorDimension: "ROWS",
      values: [values]
    });
  console.log("Admin updated", name, "row", row, "by", identity.email);
  return json({ ok: true });
}

async function addSection(env, name, request, identity) {
  if (name === "texts") throw new ApiError("Нельзя добавлять системные текстовые поля", 403);
  const spec = section(name);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") throw new ApiError("Неверный запрос");
  const values = validate(name, body.values);
  await ensureHeaders(env, spec);
  const last = String.fromCharCode(64 + spec.headers.length);
  await sheetsRequest(env, "POST", "/values/" + range(spec.tab, "A:" + last) +
    ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", {
      majorDimension: "ROWS",
      values: [values]
    });
  console.log("Admin added", name, "by", identity.email);
  return json({ ok: true }, 201);
}

export async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin")?.replace(/\/$/, "");
  if (request.method === "OPTIONS") {
    if (!origin || !allowedOrigins(env).has(origin)) throw new ApiError("Источник не разрешён", 403);
    return new Response(null, { status: 204 });
  }
  if (url.pathname === "/health" && request.method === "GET") {
    return json({
      status: "ok",
      configured: Boolean(env.SHEET_ID && env.GOOGLE_OAUTH_CLIENT_ID &&
        env.EDITOR_EMAILS && env.GOOGLE_SERVICE_ACCOUNT_JSON)
    });
  }
  if (!url.pathname.startsWith("/api/")) throw new ApiError("Маршрут не найден", 404);
  // Origin isn't authentication; the signed Google ID token is. Restrict browser origins too.
  if (origin && !allowedOrigins(env).has(origin)) throw new ApiError("Недопустимый источник", 403);
  if (!["GET", "PUT", "POST"].includes(request.method)) throw new ApiError("Метод не поддерживается", 405);
  requireConfig(env);
  const identity = await authenticate(request, env);
  if (url.pathname === "/api/me" && request.method === "GET") {
    return json({ email: identity.email, canEdit: true });
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length === 2) {
    const name = parts[1];
    if (request.method === "GET") return readSection(env, name);
    if (request.method === "POST") return addSection(env, name, request, identity);
  } else if (parts.length === 3 && request.method === "PUT") {
    const row = Number(parts[2]);
    return writeSection(env, parts[1], row, request, identity);
  }
  throw new ApiError("Маршрут не найден", 404);
}

export default {
  async fetch(request, env) {
    try {
      return wrapResponse(await handle(request, env), request, env);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        console.error("Unhandled Worker error", error?.name || "Error");
      }
      return wrapResponse(json({
        error: error instanceof ApiError ? error.message : "Ошибка сервера. Проверьте Cloudflare Worker Logs."
      }, error instanceof ApiError ? error.status : 500), request, env);
    }
  }
};
export { validate, padded, flag, digest, section, ApiError };
