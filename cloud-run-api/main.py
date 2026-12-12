"""MaxRemont editing API — Cloud Run + Google Sign-In + Sheets.
No service-account keys, browser secrets, or trust in client-supplied email.
"""
import hashlib
import json
import logging
import os
import re
import threading
from urllib.parse import quote

import google.auth
from flask import Flask, jsonify, request, g
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024
logging.basicConfig(level=logging.INFO)

SHEET_ID = os.getenv("SHEET_ID", "").strip()
OAUTH_CLIENT_ID = os.getenv("OAUTH_CLIENT_ID", "").strip()
EDITORS = {x.strip().casefold() for x in os.getenv("EDITOR_EMAILS", "").split(",") if x.strip()}
ORIGINS = {x.strip().rstrip("/") for x in os.getenv(
    "ALLOWED_ORIGINS", "https://valentinvolkov.github.io"
).split(",") if x.strip()}
SCOPE = ["https://www.googleapis.com/auth/spreadsheets"]
LOCK = threading.RLock()

TABS = {
    "prices": ("Прайс", ["Категория", "Название работы", "Ед.", "Цена, ₽", "Показывать"]),
    "services": ("Услуги", ["Порядок", "Услуга", "Описание", "Показывать"]),
    "texts": ("Тексты", ["Ключ", "Текст"])
}
TEXT_KEYS = {
    "hero_title", "hero_description", "services_title", "services_description",
    "portfolio_title", "portfolio_description", "steps_title", "pricing_title",
    "contact_title", "contact_description"
}


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


@app.errorhandler(ApiError)
def handle_api_error(error):
    return jsonify(error=str(error)), error.status


@app.errorhandler(413)
def too_large(_error):
    return jsonify(error="Слишком большой запрос"), 413


@app.errorhandler(Exception)
def unhandled(error):
    app.logger.exception("Unhandled server error: %s", type(error).__name__)
    return jsonify(error="Серверная ошибка. Проверьте Cloud Run Logs."), 500


@app.after_request
def response_headers(response):
    origin = request.headers.get("Origin", "").rstrip("/")
    if origin and origin in ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response.headers["Access-Control-Max-Age"] = "600"
        response.headers["Vary"] = "Origin"
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.before_request
def verify_request():
    if not request.path.startswith("/api/"):
        return
    origin = request.headers.get("Origin", "").rstrip("/")
    if origin and origin not in ORIGINS:
        raise ApiError("Недопустимый источник запроса", 403)
    if request.method == "OPTIONS":
        if not origin or origin not in ORIGINS:
            raise ApiError("Недопустимый источник запроса", 403)
        return ("", 204)
    if not OAUTH_CLIENT_ID or not SHEET_ID or not EDITORS:
        raise ApiError("API ещё не настроено на Google Cloud Run", 503)

    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        raise ApiError("Требуется вход через Google", 401)
    token = authorization[7:].strip()
    if not token or len(token) > 16000:
        raise ApiError("Некорректный токен", 401)
    try:
        # Validates signature, issuer, expiration and intended Google OAuth client.
        payload = id_token.verify_oauth2_token(
            token, google_requests.Request(), OAUTH_CLIENT_ID, clock_skew_in_seconds=30
        )
    except (ValueError, Exception) as exc:
        # Never log the token.
        app.logger.info("Rejected Google ID token (%s)", type(exc).__name__)
        raise ApiError("Сессия истекла или токен недействителен", 401)
    email = str(payload.get("email", "")).casefold().strip()
    if payload.get("email_verified") not in (True, "true") or email not in EDITORS:
        raise ApiError("У этого Google-аккаунта нет прав редактора", 403)
    g.email = email
    g.google_sub = payload.get("sub", "")


@app.get("/health")
def health():
    return jsonify(status="ok", configured=bool(SHEET_ID and OAUTH_CLIENT_ID and EDITORS))


def sheet_session():
    credentials, _ = google.auth.default(scopes=SCOPE)
    return google_requests.AuthorizedSession(credentials)


def sheets_request(method, path, *, params=None, body=None):
    url = "https://sheets.googleapis.com/v4/spreadsheets/" + SHEET_ID + path
    session = sheet_session()
    response = session.request(method, url, params=params, json=body, timeout=30)
    if not response.ok:
        app.logger.error("Sheets API failure: status %s", response.status_code)
        if response.status_code == 403:
            raise ApiError("Сервисному аккаунту Cloud Run нужен доступ редактора к таблице и включённый Sheets API", 503)
        if response.status_code == 404:
            raise ApiError("Google Таблица не найдена или нет доступа", 503)
        raise ApiError("Ошибка Google Sheets API", 502)
    return response.json()


def a1(tab, span):
    return quote("'" + tab + "'!" + span, safe="!:'")


def section(key):
    if key not in TABS:
        raise ApiError("Неизвестный раздел", 404)
    return TABS[key]


def get_range(tab, span):
    return sheets_request("GET", "/values/" + a1(tab, span)).get("values", [])


def pad(row, length):
    return [str(v) if v is not None else "" for v in (list(row) + [""] * length)[:length]]


def fingerprint(values):
    payload = json.dumps(values, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def validate(section_key, raw, original=None):
    _tab, headers = section(section_key)
    if not isinstance(raw, list) or len(raw) != len(headers):
        raise ApiError("Количество полей не совпадает с формой")
    data = [str(x if x is not None else "").strip() for x in raw]
    if any(len(x) > 2000 for x in data):
        raise ApiError("Поле слишком длинное")
    if section_key == "prices":
        if not data[0] or not data[1] or not data[2]:
            raise ApiError("Укажите категорию, работу и единицу измерения")
        try:
            number = float(data[3].replace(" ", "").replace(",", "."))
        except ValueError:
            raise ApiError("Цена должна быть числом")
        if not 0 <= number <= 100_000_000 or number != number:
            raise ApiError("Цена вне допустимого диапазона")
        data[3] = str(int(number)) if number.is_integer() else str(number)
        data[4] = flag(data[4])
    elif section_key == "services":
        if not data[1]:
            raise ApiError("Название услуги обязательно")
        if not re.fullmatch(r"[0-9]{1,5}", data[0]):
            raise ApiError("Порядок должен быть числом от 0 до 99999")
        data[3] = flag(data[3])
    else:
        if data[0] not in TEXT_KEYS or not data[1]:
            raise ApiError("Неверный ключ или пустой текст")
        if original and data[0] != original[0]:
            raise ApiError("Системный ключ текста нельзя изменять")
    return data


def flag(value):
    v = value.casefold()
    if v in ("да", "true", "1", "yes"):
        return "Да"
    if v in ("нет", "false", "0", "no"):
        return "Нет"
    raise ApiError("Показывать: выберите Да или Нет")


def assert_headers(tab, headers):
    actual = pad(get_range(tab, "A1:" + chr(64 + len(headers)) + "1")[0], len(headers))
    if actual != headers:
        raise ApiError("Структура Google Таблицы изменилась: публикация отменена", 409)


@app.get("/api/me")
def me():
    return jsonify(email=g.email, canEdit=True)


@app.get("/api/<section_key>")
def read_section(section_key):
    tab, headers = section(section_key)
    assert_headers(tab, headers)
    end_col = chr(64 + len(headers))
    data = get_range(tab, "A2:" + end_col + "1000")
    result = []
    for index, row in enumerate(data, 2):
        values = pad(row, len(headers))
        if not any(x.strip() for x in values):
            continue
        result.append({"row": index, "values": values, "revision": fingerprint(values)})
    return jsonify(headers=headers, items=result, email=g.email)


@app.put("/api/<section_key>/<int:row>")
def write_section(section_key, row):
    tab, headers = section(section_key)
    if row < 2 or row > 1000:
        raise ApiError("Строка вне разрешённого диапазона")
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict) or not re.fullmatch(r"[0-9a-f]{64}", str(body.get("revision", ""))):
        raise ApiError("Необходима актуальная версия строки", 409)
    end_col = chr(64 + len(headers))
    with LOCK:
        assert_headers(tab, headers)
        old_rows = get_range(tab, f"A{row}:{end_col}{row}")
        if not old_rows or not any(x.strip() for x in pad(old_rows[0], len(headers))):
            raise ApiError("Строка уже удалена или перемещена", 409)
        old = pad(old_rows[0], len(headers))
        if fingerprint(old) != body["revision"]:
            raise ApiError("Строка изменилась. Обновите список перед сохранением", 409)
        values = validate(section_key, body.get("values"), old)
        sheets_request("PUT", "/values/" + a1(tab, f"A{row}:{end_col}{row}"),
                       params={"valueInputOption": "RAW"},
                       body={"range": f"'{tab}'!A{row}:{end_col}{row}",
                             "majorDimension": "ROWS", "values": [values]})
    app.logger.info("Edited %s row %d by %s", section_key, row, g.email)
    return jsonify(ok=True)


@app.post("/api/<section_key>")
def add_section(section_key):
    tab, headers = section(section_key)
    if section_key == "texts":
        raise ApiError("Системные текстовые поля нельзя добавлять", 403)
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        raise ApiError("Некорректный JSON")
    values = validate(section_key, body.get("values"))
    end_col = chr(64 + len(headers))
    with LOCK:
        assert_headers(tab, headers)
        sheets_request("POST", "/values/" + a1(tab, f"A:{end_col}") + ":append",
                       params={"valueInputOption": "RAW", "insertDataOption": "INSERT_ROWS"},
                       body={"majorDimension": "ROWS", "values": [values]})
    app.logger.info("Added %s row by %s", section_key, g.email)
    return jsonify(ok=True), 201


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
