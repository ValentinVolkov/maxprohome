#!/usr/bin/env python3
"""Read owner-editable Google Sheets content and publish validated static JS.
Reads data only; never alters the spreadsheet. Secrets stay in GitHub Actions.
"""
import json
import os
import io
from pathlib import Path
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/js/site-content.js"
SHEET_ID = os.getenv("GOOGLE_SHEET_ID", "1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0")
SCOPE = ["https://www.googleapis.com/auth/drive.readonly"]

def sheet_rows(workbook, name, limit):
    if name not in workbook.sheetnames:
        raise RuntimeError(f"Tab {name} not found in owner spreadsheet")
    sheet = workbook[name]
    rows = []
    for row in sheet.iter_rows(min_row=1, max_row=limit, values_only=True):
        values=list(row)
        while values and values[-1] is None:
            values.pop()
        rows.append(["" if v is None else v for v in values])
    return rows

def enabled(s):
    return str(s if s is not None else "да").strip().casefold() not in ("нет", "false", "0", "no", "выкл", "скрыть")

def require_text(value, limit=500):
    return str(value or "").strip()[:limit]

def main():
    key = os.getenv("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON", "")
    if not key:
        raise RuntimeError("Missing GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON")
    credentials = service_account.Credentials.from_service_account_info(json.loads(key), scopes=SCOPE)
    session = AuthorizedSession(credentials)
    # Google Drive export uses the already-working Drive API and permissions.
    # No separate Google Sheets API activation is required.
    url=f"https://www.googleapis.com/drive/v3/files/{SHEET_ID}/export"
    response=session.get(url, params={"mimeType":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}, timeout=90)
    if not response.ok:
        raise RuntimeError(f"Could not export editor Sheet through Drive: {response.status_code} {response.text[:600]}")
    workbook=load_workbook(io.BytesIO(response.content), read_only=True, data_only=True)
    price_rows=sheet_rows(workbook, "Прайс", 1000)
    service_rows=sheet_rows(workbook, "Услуги", 500)
    text_rows=sheet_rows(workbook, "Тексты", 200)
    workbook.close()
    if len(price_rows) < 2 or len(service_rows) < 2 or len(text_rows) < 2:
        raise RuntimeError("Sheet is missing data; keeping previously published website")
    if price_rows[0][:4] != ["Категория", "Название работы", "Ед.", "Цена, ₽"]:
        raise RuntimeError("Unexpected price sheet headers; website left unchanged")

    prices = []
    for line, row in enumerate(price_rows[1:], 2):
        if len(row) < 2 or not (row[0] and row[1]):
            continue
        if len(row) < 4:
            raise ValueError(f"Missing price on row {line}")
        try:
            price = float(str(row[3]).replace(" ", "").replace(",", "."))
        except (ValueError, TypeError):
            raise ValueError(f"Invalid price on row {line}: {row[3]!r}")
        if not 0 <= price <= 100000000:
            raise ValueError(f"Price out of range at row {line}")
        prices.append({
            "category":require_text(row[0],100),
            "name":require_text(row[1],300),
            "unit":require_text(row[2] if len(row)>2 else "шт.",30),
            "price":price,
            "visible":enabled(row[4] if len(row)>4 else None)
        })
    services = []
    for line,row in enumerate(service_rows[1:],2):
        if len(row)<2 or not str(row[1]).strip():
            continue
        services.append({
            "order":int(row[0]) if row[0] and str(row[0]).isdigit() else line,
            "title":require_text(row[1],150),
            "description":require_text(row[2] if len(row)>2 else "",800),
            "visible":enabled(row[3] if len(row)>3 else None)
        })
    texts={}
    allowed={"hero_title","hero_description","services_title","services_description",
             "portfolio_title","portfolio_description","steps_title","pricing_title",
             "contact_title","contact_description"}
    for row in text_rows[1:]:
        if len(row)>1 and row[0] in allowed and str(row[1]).strip():
            texts[row[0]]=require_text(row[1],1000)

    if not prices or not services:
        raise RuntimeError("No price rows or services; refusing to publish an empty catalog")
    data={"prices":prices,"services":services,"texts":texts}
    output="// Generated from owner Google Sheet. Do not edit by hand.\nwindow.MAX_SITE_CONTENT = "+json.dumps(data,ensure_ascii=False,indent=2)+";\n"
    if not OUT.exists() or OUT.read_text(encoding="utf-8") != output:
        OUT.parent.mkdir(parents=True,exist_ok=True)
        OUT.write_text(output,encoding="utf-8")
        print(f"Updated prices={len(prices)}, services={len(services)}, texts={len(texts)}")
    else:
        print("Site content unchanged")

if __name__=="__main__":
    main()
