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

ALIASES = {'1b7ebdbe1a89a29bf49334389f3618d6cf97c01658182af738d09da8989b5898': 'Ремонт дома', '4c117da0a4a5042760a3577b38cee3d29685a4d57acd005cd0c40b8ed4752fe9': 'Ремонт квартиры', 'ac1b28c02e3d50e919cb6f2199d2d0462e69e2a624cb3c705611eb0269a14a2c': 'Ремонт квартиры', '7f857ab0fafbbe196c1f04a72c5e26a2a752d0a14562159d8adebc6492a50678': 'Ремонт квартиры', '4a831975120d30fc110132908bc498cee210b1a23de361794a436499ba16d30d': 'Ремонт квартиры', '4640e1da60b7d4e979abf4d180053ee475b5cda5480677867e7be7572b4ca953': 'Ремонт квартиры', 'c509a7f37d579857f8abb9c245ac6feafedef9dfb2b6b6e94461ef474e610305': 'Ремонт квартиры', 'f481b6d32ee9a0543cba7b71c28788a84172acaeb73f5c638b1c17cd846ac8d6': 'Ремонт квартиры', '4773f22342b029c46f2c3d64551c634104e8fd8dad85e86924d710f991a4bbc0': 'Ремонт квартиры', 'd11f724705de9ebc8a9e10d26e2e07d77ed6ec735241700158d38d7e74a3198b': 'Ремонт квартиры', '4b20d9dc23d21275f10012fa4f42c4a8f7b67b30686524d096a30cae80252af6': 'Ремонт квартиры', '1639313b5216cff2ef5fd67f9a46fe3fe3c2acfb9b1e6304690d34baba6cde57': 'Ремонт квартиры', '01df39f3a2edf52da3c385eb746deedec5dacceb2ace7dfa4d29b20ba943a1c5': 'Ремонт дома', '04e168dd878bc50b31608d56b3163a64f29ca8f1b6be56f080ab239ef73072a1': 'Ремонт дома', 'ec07b4fc9034bd73114b208deeecaccf404f797bdd1e7bb3ee511678ac93d978': 'Ремонт квартиры', '721b16a92d3170a5cc584411afd5d6a61c23440f0d2c3df7f94f0f63f7f9a37c': 'Отделка санузла'}

def project_title(name):
    name = " ".join(name.split())
    label = ALIASES.get(hashlib.sha256(name.casefold().encode()).hexdigest(), name)
    base = re.sub(r"\s*№\s*\d+$", "", label).strip() or label
    return {"квартира": "Ремонт квартиры", "ремонт квартиры": "Ремонт квартиры",
            "ремонт дома": "Ремонт дома", "отделка санузла": "Отделка санузла"}.get(base.casefold(), base)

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
    by_name = {}
    desired = set()
    for root in roots:
        if root["mimeType"] != "application/vnd.google-apps.folder":
            continue
        if root["name"].strip().casefold() == "ремонты":
            groups = [(p["name"], p["id"]) for p in get_items(s, root["id"])
                      if p["mimeType"] == "application/vnd.google-apps.folder"]
        else:
            groups = [(root["name"], root["id"])]
        for title, fid in groups:
            files = collect(s, fid)
            if not files:
                continue
            if len(files) > MAX_PER_PROJECT:
                print("Photo limit applied:", fid, MAX_PER_PROJECT, "of", len(files))
                files = files[:MAX_PER_PROJECT]
            label = project_title(title)
            if not label:
                continue
            project = by_name.setdefault(label.casefold(), {"title": label, "images": []})
            for item in files:
                if int(item.get("size", "0")) > MAX_FILE_BYTES:
                    continue
                paths = image_urls(fid, item["id"])
                stamp = (item.get("modifiedTime", "") + ":" + watermark_version)
                cache_key = item["id"]
                ready = all((ROOT / p).is_file() for p in paths.values())
                if not ready or old.get(cache_key) != stamp:
                    if DRY_RUN:
                        print("Would render:", fid, item["id"])
                        continue
                    if not render_image(s, item, paths, watermark):
                        continue
                new_cache[cache_key] = stamp
                desired.update(paths.values())
                project["images"].append({
                    **paths,
                    "alt": project["title"] + " — фото " + str(len(project["images"]) + 1)
                })
    projects = [p for p in by_name.values() if p["images"]]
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

