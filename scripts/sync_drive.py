#!/usr/bin/env python3
"""Read-only Google Drive -> optimized static WebP gallery.
The site only publishes files after a successful complete inventory.
Existing manual gallery remains the fallback if this script has never run.
"""
import io
import json
import os
import re
import hashlib
from pathlib import Path
from urllib.parse import quote

from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/images/drive"
MANIFEST = ROOT / "assets/js/drive-projects.js"
CACHE = ROOT / "assets/drive-sync-cache.json"
FOLDER = os.getenv("GOOGLE_DRIVE_FOLDER_ID", "1WkqYHSXc_MWA9HMtxic9Yq4Dk5Tg2J95")
SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]
IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}
MAX_FILE_BYTES = 35 * 1024 * 1024
MAX_PER_PROJECT = int(os.getenv("MAX_PHOTOS_PER_PROJECT", "100"))
DRY_RUN = os.getenv("DRY_RUN", "") == "1"
API = "https://www.googleapis.com/drive/v3/files"

def session():
    raw = os.getenv("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON", "")
    if not raw:
        raise RuntimeError("Missing GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON GitHub Actions secret")
    credentials = service_account.Credentials.from_service_account_info(json.loads(raw), scopes=SCOPES)
    return AuthorizedSession(credentials)

def get_items(s, folder_id):
    items = []
    token = None
    while True:
        params = {
            "q": "'" + folder_id.replace("'", "\\'") + "' in parents and trashed = false",
            "fields": "nextPageToken,files(id,name,mimeType,modifiedTime,size)",
            "pageSize": 1000,
            "supportsAllDrives": "true",
            "includeItemsFromAllDrives": "true",
        }
        if token:
            params["pageToken"] = token
        r = s.get(API, params=params, timeout=60)
        r.raise_for_status()
        d = r.json()
        items += d.get("files", [])
        token = d.get("nextPageToken")
        if not token:
            break
    return sorted(items, key=lambda x: (x.get("name", "").casefold(), x["id"]))

def collect(s, folder_id, visited=None, depth=0):
    if visited is None:
        visited = set()
    if depth > 12:
        raise RuntimeError("Folder nesting too deep: " + folder_id)
    if folder_id in visited:
        return []
    visited.add(folder_id)
    images = []
    for item in get_items(s, folder_id):
        if item["mimeType"] == "application/vnd.google-apps.folder":
            images += collect(s, item["id"], visited, depth + 1)
        elif item["mimeType"] in IMAGE_MIMES:
            images.append(item)
    return images

def category(root_name, title):
    a = (root_name + " " + title).casefold()
    if "металл" in a or "ворот" in a:
        return "Металл"
    if "электрик" in a or "инженер" in a or "коммуникац" in a:
        return "Инженерия"
    if "сануз" in a or "ванн" in a:
        return "Санузлы"
    if "гараж" in a or "плитк" in a:
        return "Плитка"
    if "коттедж" in a or "дом " in a or "баня" in a:
        return "Дома"
    return "Квартиры"

def safe_part(name):
    x = re.sub(r"[^a-zA-Z0-9_-]+", "-", name).strip("-")
    return x[:50] or "project"

def load_cache():
    try:
        return json.loads(CACHE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}

def image_urls(project_id, image_id):
    basename = safe_part(project_id) + "-" + safe_part(image_id)
    return {
        "thumb": "assets/images/drive/thumbs/" + basename + ".webp",
        "full": "assets/images/drive/full/" + basename + ".webp",
    }

def render_image(s, item, paths, watermark):
    url = API + "/" + quote(item["id"], safe="") + "?alt=media"
    resp = s.get(url, timeout=120)
    resp.raise_for_status()
    if len(resp.content) > MAX_FILE_BYTES:
        print("Skipping large image:", item["name"])
        return False
    try:
        with Image.open(io.BytesIO(resp.content)) as source:
            base = ImageOps.exif_transpose(source)
            if base.mode != "RGB":
                base = base.convert("RGB")
            for label, max_size, quality in (("full", 1800, 83), ("thumb", 600, 75)):
                im = base.copy()
                im.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
                if watermark is not None:
                    mark = watermark.copy()
                    mark.thumbnail((max(90, int(im.width * .28)), max(28, int(im.height * .15))), Image.Resampling.LANCZOS)
                    if mark.width < im.width and mark.height < im.height:
                        im_rgba = im.convert("RGBA")
                        im_rgba.alpha_composite(mark, (im.width-mark.width-14, im.height-mark.height-14))
                        im = im_rgba.convert("RGB")
                dest = ROOT / paths[label]
                dest.parent.mkdir(parents=True, exist_ok=True)
                im.save(dest, "WEBP", quality=quality, method=5)
        return True
    except Exception as exc:
        print("Could not decode:", item["name"], str(exc))
        return False

def main():
    s = session()
    roots = get_items(s, FOLDER)
    if not any(f["mimeType"] == "application/vnd.google-apps.folder" for f in roots):
        raise RuntimeError("No accessible project folders; check Drive sharing for service account")
    watermark = None
    watermark_version = "none"
    for f in roots:
        if f.get("name", "").lower() == "water.png" and f["mimeType"] == "image/png":
            resp = s.get(API + "/" + quote(f["id"], safe=""), params={"alt":"media"}, timeout=60)
            resp.raise_for_status()
            watermark = Image.open(io.BytesIO(resp.content)).convert("RGBA")
            watermark_version = f["id"] + "-" + f.get("modifiedTime", "")
            break

    old = load_cache()
    new_cache = {}
    projects = []
    desired = set()
    for root in roots:
        if root["mimeType"] != "application/vnd.google-apps.folder":
            continue
        if root["name"].casefold() == "ремонты":
            groups = [(p["name"], p["id"], root["name"]) for p in get_items(s, root["id"])
                      if p["mimeType"] == "application/vnd.google-apps.folder"]
        else:
            groups = [(root["name"], root["id"], root["name"])]
        for title, fid, root_name in groups:
            files = collect(s, fid)
            if not files:
                continue
            if len(files) > MAX_PER_PROJECT:
                print("Photo limit applied:", title, MAX_PER_PROJECT, "of", len(files))
                files = files[:MAX_PER_PROJECT]
            safe_category = category(root_name, title)
            safe_label = {
                "Квартиры": "Ремонт квартиры",
                "Санузлы": "Отделка санузла",
                "Дома": "Ремонт дома",
                "Инженерия": "Инженерные работы",
                "Плитка": "Плиточные работы",
                "Металл": "Металлоконструкции",
            }.get(safe_category, "Ремонтные работы")
            # Folder names may contain clients' names or precise addresses;
            # never include them in the public photo gallery manifest.
            project = {
                "title": safe_label + " — объект " + str(len(projects) + 1).zfill(2),
                "category": safe_category,
                "description": "Фотографии выполненных работ.",
                "images": []
            }
            for item in files:
                if int(item.get("size", "0")) > MAX_FILE_BYTES:
                    continue
                paths = image_urls(fid, item["id"])
                stamp = (item.get("modifiedTime", "") + ":" + watermark_version)
                cache_key = item["id"]
                ready = all((ROOT / p).is_file() for p in paths.values())
                if not ready or old.get(cache_key) != stamp:
                    if DRY_RUN:
                        print("Would render:", title, item["name"])
                        continue
                    if not render_image(s, item, paths, watermark):
                        continue
                new_cache[cache_key] = stamp
                desired.update(paths.values())
                project["images"].append({
                    **paths,
                    "alt": safe_label + " — фото " + str(len(project["images"]) + 1)
                })
            if project["images"]:
                projects.append(project)
    if not projects and not DRY_RUN:
        raise RuntimeError("No supported images accessible. Existing site was left untouched.")
    if DRY_RUN:
        print("Dry run:", len(projects), "groups")
        return
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text("window.MAX_DRIVE_PROJECTS = " +
                        json.dumps(projects, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    CACHE.write_text(json.dumps(new_cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # Delete only generated images. Manually supplied photos are never touched.
    if OUT.is_dir():
        for path in OUT.rglob("*.webp"):
            if path.relative_to(ROOT).as_posix() not in desired:
                path.unlink()
    print("Synchronized", len(projects), "projects and",
          sum(len(x["images"]) for x in projects), "photos")

if __name__ == "__main__":
    main()
