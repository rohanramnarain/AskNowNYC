"""Build the local food-help directory from a pinned Foodscape release and HRA extract."""

import argparse
from collections import Counter
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import sqlite3
import tempfile
import urllib.request


ROOT = Path(__file__).resolve().parents[1]
REPO = "https://github.com/BetaNYC/nyc-foodscape-mcp"
REVISION = "e007f721c081b71a5558a13bc9230357674fd826"
LAYER = "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/Food_Help_Programs_PROD_view/FeatureServer/0"
ITEM = "https://www.arcgis.com/home/item.html?id=8184828a802d45dc950a57a481272819"
FILES = {
    "foodscape.sqlite.gz": (f"{REPO}/releases/download/data-2026-12-08/foodscape.sqlite.gz",
                           "fe4f74101e033f0fe0bb4ae1b3b8a93b7cbef7f1b2584fa751f71e9ce5ec0e1f"),
    "hra-layer.json": (f"{LAYER}?f=json", "fa75b552e3613f1ab877c648ef2e81d8efeddd7cee73ee88c7e248fd1e89b5cf"),
    "hra-rows.json": (f"{LAYER}/query?where=1%3D1&outFields=*&returnGeometry=false&f=json",
                      "c6f5f69a10e0957062390d3714ee0873c9886f38036e1630c324751809052c13"),
    "hra-item.json": ("https://www.arcgis.com/sharing/rest/content/items/8184828a802d45dc950a57a481272819?f=json",
                      "e6dd72b31184c823f15b60b14a1031f7ad126bb809702d3330d02ba9dcd0213f"),
}
BOROUGHS = {"BX": "Bronx", "BK": "Brooklyn", "NY": "Manhattan", "QN": "Queens", "SI": "Staten Island"}
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
SERVICES = (("fp", "pantry"), ("sk", "kitchen"))
CONDITIONS = re.compile(r"\b(?:\d(?:st|nd|rd|th)|first|second|third|fourth|fifth|last|every other|every two|"
                        r"month(?:ly)?|appointment|appts?|only|except|alternate)\b|\(\s*\d[\d, /&-]*\)", re.I)
ORDINAL_DAYS = re.compile(r"\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*\(([1-5](?:\s*,\s*[1-5])*)\)", re.I)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_inputs(cache, download):
    cache.mkdir(parents=True, exist_ok=True)
    for name, (url, expected) in FILES.items():
        path = cache / name
        if not path.exists() and download:
            with urllib.request.urlopen(url, timeout=90) as response:
                data = response.read()
            require(sha(data) == expected, f"Pinned contents changed at {url}")
            path.write_bytes(data)
        require(path.exists(), f"Missing {path}. Restore the pinned input or pass --download.")
        require(sha(path.read_bytes()) == expected, f"Unexpected SHA-256 for {path}")


def clean(value):
    return " ".join(str(value or "").split())


def minute(value):
    match = re.fullmatch(r"(0?[1-9]|1[0-2]):([0-5]\d)\s*([AP]M)", clean(value), re.I)
    if not match:
        return None
    hour, minutes, meridiem = match.groups()
    return (int(hour) % 12 + (12 if meridiem.upper() == "PM" else 0)) * 60 + int(minutes)


def daily(row, prefix):
    state = clean(row[prefix]).lower()
    require(state in ("open", "closed", ""), f"Unexpected food service day state: {state}")
    windows = []
    incomplete = False
    for slot in range(1, 4):
        start, end = row[f"{prefix}_open{slot}"], row[f"{prefix}_close{slot}"]
        if not (clean(start) or clean(end)):
            continue
        start, end = minute(start), minute(end)
        if start is None or end is None or end <= start:
            incomplete = True
        else:
            windows.append([start, end])
    if state == "open" and windows and not incomplete:
        return sorted(windows)
    if state == "closed" and not windows and not incomplete:
        return []
    return None


def service(row, prefix):
    notes = clean(row[f"{prefix}_notes"])
    days = clean(row[f"{prefix}_days_orig"])
    originals = f"{days} {clean(row[f'{prefix}_hours_orig'])}"
    weeks = {DAYS.index(match[1].lower()): sorted({int(day) for day in match[2].split(",")})
             for match in ORDINAL_DAYS.finditer(days)}
    return {
        "days": [daily(row, f"{prefix}_{day}") for day in DAYS],
        # The notes can describe exceptions beyond recurrence. Keep a flag without republishing prose.
        "confirm": bool(notes or CONDITIONS.search(originals)),
        **({"weeks": weeks} if weeks else {}),
    }


def food_site(row):
    site_id = row["FID"]
    require(isinstance(site_id, int) and site_id > 0 and row["status"] == "Open", f"Unexpected site ID or listing status: {site_id}")
    services = {kind: service(row, prefix) for prefix, kind in SERVICES if clean(row[f"type_{prefix}"])}
    lon, lat = float(row["lon"]), float(row["lat"])
    require(services and -74.27 <= lon <= -73.68 and 40.48 <= lat <= 40.94, f"Unusable services or point at {site_id}")
    name, address, zip_code = (clean(row[key]) for key in ("program", "distadd", "distzip"))
    require(name and address and re.fullmatch(r"\d{5}", zip_code), f"Missing display fields at {site_id}")
    digits = re.sub(r"\D", "", clean(row["org_phone"]))
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return {
        "id": site_id, "name": name, "address": address, "borough": BOROUGHS[row["distboro"]],
        "zip": zip_code, "point": [round(lon, 6), round(lat, 6)], "services": services,
        **({"phone": digits} if len(digits) == 10 else {}),
    }


def summarize(sites):
    coverage = {}
    for borough in sorted(BOROUGHS.values()):
        here = [site for site in sites if site["borough"] == borough]
        schedules = [s for site in here for s in site["services"].values()]
        coverage[borough] = {
            "sites": len(here), "withPhone": sum("phone" in site for site in here),
            "serviceSchedules": len(schedules),
            "withPublishedHours": sum(any(s["days"]) for s in schedules),
            "withUnknownDay": sum(None in s["days"] for s in schedules),
            "requiringConfirmation": sum(s["confirm"] for s in schedules),
        }
    return coverage


def read_foodscape(path):
    with tempfile.TemporaryDirectory() as folder:
        db = Path(folder) / "foodscape.sqlite"
        with gzip.open(path, "rb") as source, db.open("wb") as target:
            shutil.copyfileobj(source, target)
        with sqlite3.connect(f"{db.as_uri()}?mode=ro", uri=True) as conn:
            conn.row_factory = sqlite3.Row
            meta = dict(conn.execute("select key, value from meta"))
            table = conn.execute("select sqlite_name from tables where name = ?", ("D - CFC_FoodHelp_Sites",)).fetchone()
            require(table and table[0] == "data_D_CFC_FoodHelp_Sites", "Foodscape table changed")
            rows = [dict(row) for row in conn.execute('select * from "data_D_CFC_FoodHelp_Sites"')]
    return meta, rows


def build(cache):
    meta, foodscape = read_foodscape(cache / "foodscape.sqlite.gz")
    hra = json.loads((cache / "hra-rows.json").read_text())
    layer = json.loads((cache / "hra-layer.json").read_text())
    item = json.loads((cache / "hra-item.json").read_text())
    require(item["access"] == "public" and item["id"] == layer["serviceItemId"], "Unexpected HRA source item")
    require(not hra.get("exceededTransferLimit"), "The source response omits rows")
    older = {row["FID"]: row for row in foodscape}
    latest = {feature["attributes"]["FID"]: feature["attributes"] for feature in hra["features"]}
    common = older.keys() & latest.keys()
    require(len(foodscape) == len(older) == 534 and len(hra["features"]) == len(latest) == 533 and len(common) == 532,
            "Unexpected site reconciliation totals")
    require(all(clean(older[id]["program"]) == clean(latest[id]["program"]) for id in common),
            "Foodscape and HRA do not agree on site IDs")
    # Reconcile by official ID. The separately published HRA row controls roster and overlapping fields.
    sites = [food_site({**older.get(id, {}), **latest[id]}) for id in sorted(latest)]
    require(max(Counter((site["name"].casefold(), site["address"].casefold(), site["zip"]) for site in sites).values()) == 1,
            "Duplicate food site after reconciliation")
    fetched = "2026-12-12"
    source_date = datetime.fromtimestamp(layer["editingInfo"]["dataLastEditDate"] / 1000, timezone.utc).date().isoformat()
    payload = {"schema": 1, "checkedDate": fetched, "sourceDate": source_date, "sites": sites}
    contents = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    version = sha(contents)[:16]
    provenance = {
        "version": version, "sha256": sha(contents), "bytes": len(contents), "checkedDate": fetched,
        "sourceDate": source_date, "dashboardRefresh": meta["last_refresh_time"], "foodscapeHarvest": meta["harvested_at"],
        "foodscapeRevision": REVISION, "foodscapeTable": "D - CFC_FoodHelp_Sites",
        "counts": {"foodscape": len(older), "official": len(latest), "shared": len(common),
                   "officialOnly": len(latest.keys() - older.keys()), "foodscapeOnlyExcluded": len(older.keys() - latest.keys())},
        "coverage": summarize(sites),
        "sources": {
            "foodscape": REPO, "dashboard": "https://www.nyc.gov/site/foodpolicy/reports-and-data/foodnav.page",
            "directory": "https://finder.nyc.gov/foodhelp/?mView=map", "layer": LAYER, "layerItem": ITEM,
            "dataTerms": "https://www.nyc.gov/main/terms-of-use",
            "betaNYCNotices": f"{REPO}/blob/{REVISION}/DATA-SOURCES.json",
            "betaNYCLicense": f"{REPO}/blob/{REVISION}/LICENSE-DATA",
        },
        "inputs": [{"file": file, "url": url, "sha256": hash_value} for file, (url, hash_value) in FILES.items()],
        "methods": [
            "NYC HRA Community Food Connection site and schedule facts as published in the Food Help layer.",
            "Reconciled the BetaNYC Foodscape export by publisher ID against the HRA roster. HRA controls source disagreements.",
            "Retained service names, public site addresses and phones, coordinates and structured day windows. Omitted notes and editor metadata.",
            "Unclear, contradictory or missing interval fields are unknown. Simple numbered weeks of the month are structured from the source. Other schedule notes and recurrence indicators require confirmation.",
        ],
    }
    return contents, provenance


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=ROOT / ".cache/foodscape")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "public/foodscape")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    verify_inputs(args.cache_dir, args.download)
    contents, provenance = build(args.cache_dir)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    filename = f"sites-{provenance['version']}.json"
    (args.output_dir / filename).write_bytes(contents)
    pending = args.output_dir / "PROVENANCE.tmp"
    pending.write_text(json.dumps({**provenance, "file": filename}, indent=2) + "\n")
    pending.replace(args.output_dir / "PROVENANCE.json")
    print(f"{provenance['counts']['official']} sites | {len(contents):,} bytes | {filename}")
    print(json.dumps(provenance["coverage"], indent=2))


if __name__ == "__main__":
    main()
