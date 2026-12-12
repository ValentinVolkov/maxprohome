// MaxRemont lead intake: Cloudflare Email Service + Turnstile.
// No recipient, sender or secret is stored in this source or the public website.
export const ORIGIN = "https://valentinvolkov.github.io";
export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_REQUEST_BYTES = 12 * 1024 * 1024;
const ALLOWED = {
  jpg: {mime: "image/jpeg", magic: [255, 216, 255]},
  jpeg: {mime: "image/jpeg", magic: [255, 216, 255]},
  png: {mime: "image/png", magic: [137, 80, 78, 71, 13, 10, 26, 10]},
  webp: {mime: "image/webp", magic: [82, 73, 70, 70], riff: true},
  pdf: {mime: "application/pdf", magic: [37, 80, 68, 70, 45]},
  doc: {mime: "application/msword", magic: [208, 207, 17, 224, 161, 177, 26, 225]},
  docx: {mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [80, 75, 3, 4]},
  xls: {mime: "application/vnd.ms-excel", magic: [208, 207, 17, 224, 161, 177, 26, 225]},
  xlsx: {mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: [80, 75, 3, 4]}
};
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d\s()\-]{7,25}$/;
const clean = (x, max) => String(x ?? "").replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, max);
function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json;charset=utf-8",
      "access-control-allow-origin": ORIGIN,
      "access-control-allow-methods": "POST,OPTIONS,GET",
      "access-control-allow-headers": "content-type",
      "vary": "Origin",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
function error(text, status) {
  return response({ok: false, error: text}, status);
}
export function ready(env) {
  return Boolean(env.EMAIL && EMAIL_PATTERN.test(env.LEAD_RECIPIENT || "") &&
    EMAIL_PATTERN.test(env.LEAD_SENDER || "") && env.TURNSTILE_SECRET);
}
export function validateFileBytes(name, bytes) {
  const ext = name.split(".").pop().toLowerCase();
  const rule = ALLOWED[ext];
  if (!rule || bytes.length < rule.magic.length ||
      !rule.magic.every((c, i) => bytes[i] === c)) return false;
  return !rule.riff || (bytes.length >= 12 &&
    [87, 69, 66, 80].every((c,i) => bytes[i + 8] === c));
}
async function verifyTurnstile(token, ip, env) {
  if (!token || token.length > 2048) return false;
  try {
    const body = new FormData();
    body.set("secret", env.TURNSTILE_SECRET);
    body.set("response", token);
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body, signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return false;
    const value = await res.json();
    return value.success === true && value.hostname === "valentinvolkov.github.io";
  } catch {
    return false;
  }
}
async function handleSubmit(request, env) {
  if (!ready(env)) return error("Отправка заявок пока не настроена.", 503);
  const size = Number(request.headers.get("content-length") || 0);
  if (size > MAX_REQUEST_BYTES) return error("Общий размер файлов превышен.", 413);
  if (!(request.headers.get("content-type") || "").startsWith("multipart/form-data;"))
    return error("Неверный формат отправки.", 415);

  let form;
  try { form = await request.formData(); }
  catch { return error("Не удалось прочитать данные формы.", 400); }
  if (clean(form.get("honey"), 100)) return error("Проверка заявки не пройдена.", 400);
  const elapsed = Number(form.get("elapsedMs"));
  if (!Number.isFinite(elapsed) || elapsed < 3000 || elapsed > 86400000)
    return error("Пожалуйста, заполните форму заново.", 400);
  const name = clean(form.get("name"), 80);
  const phone = clean(form.get("phone"), 25);
  const senderEmail = clean(form.get("email"), 150);
  const service = clean(form.get("service"), 120);
  const message = clean(form.get("message"), 2000);
  const estimate = clean(form.get("estimate"), 6000);
  if (!name || !message || !PHONE_PATTERN.test(phone) ||
      (senderEmail && !EMAIL_PATTERN.test(senderEmail)))
    return error("Проверьте имя, телефон и описание.", 400);

  const files = form.getAll("files");
  if (files.length > MAX_FILES) return error("Можно прикрепить не более трёх файлов.", 400);
  const attachments = [];
  let total = 0;
  for (const file of files) {
    if (!(file instanceof File) || !file.name) return error("Неверное вложение.", 400);
    const filename = clean(file.name, 120).replace(/[\\/<>:"|?*]/g, "_");
    const extension = filename.split(".").pop().toLowerCase();
    const meta = ALLOWED[extension];
    if (!meta || file.size === 0 || total + file.size > MAX_FILE_BYTES)
      return error("Вложение недопустимо или превышен лимит 10 МБ.", 413);
    const content = await file.arrayBuffer();
    const bytes = new Uint8Array(content);
    if (!validateFileBytes(filename, bytes))
      return error("Содержимое файла не соответствует его формату.", 400);
    total += file.size;
    attachments.push({filename, type: meta.mime, disposition: "attachment", content});
  }
  const token = clean(form.get("cf-turnstile-response"), 2048);
  const ok = await verifyTurnstile(token, request.headers.get("CF-Connecting-IP"), env);
  if (!ok) return error("Не удалось подтвердить проверку безопасности. Попробуйте ещё раз.", 403);

  const body = [
    "Новая заявка с сайта МаксРемонт",
    "Имя: " + name,
    "Телефон: " + phone,
    "Email клиента: " + (senderEmail || "не указан"),
    "Услуги: " + service,
    "",
    "Описание:",
    message,
    "",
    "Предварительная смета:",
    estimate || "Позиции не выбраны",
    "",
    "Вложений: " + attachments.length,
    "Принято: " + new Date().toISOString()
  ].join("\n");
  try {
    const result = await env.EMAIL.send({
      to: env.LEAD_RECIPIENT,
      from: env.LEAD_SENDER,
      subject: "МаксРемонт — заявка с сайта",
      text: body,
      ...(senderEmail ? {replyTo: senderEmail} : {}),
      attachments
    });
    return response({ok: true, requestId: result.messageId || null});
  } catch (e) {
    // Don't disclose recipient, sender, raw provider errors or submitted data.
    console.error("Email Service failed:", e?.code || "UNKNOWN");
    return error("Сервис почты отклонил отправку. Попробуйте позднее.", 502);
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (origin && origin !== ORIGIN) return error("Доступ запрещён.", 403);
    if (request.method === "OPTIONS") {
      return origin === ORIGIN ? response({ok: true}, 200) : error("Доступ запрещён.", 403);
    }
    if (request.method === "GET" && url.pathname === "/health")
      return response({status: "ok", configured: ready(env)});
    if (request.method === "POST" && url.pathname === "/api/lead")
      return handleSubmit(request, env);
    return error("Не найдено.", 404);
  }
};
