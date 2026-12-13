"""Build a versioned, citywide playground snapshot from the B8.1 Parks inputs."""
import argparse
from collections import Counter
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache/b8.1"
OUTPUT = ROOT / "public/playgrounds"
FEED_URL = "https://www.nycgovparks.org/bigapps/DPR_Playgrounds_001.json"
DIRECTORY_URL = "https://nycgovparks.org/facilities/playgrounds"
DATE = "2026-12-12"
FEED_HASH = "ad5aaf7f0bad9bea9517fb83bba75268bcb13b72c1f179a4a0ac167103ce18b2"
DIRECTORY_RECORDS_HASH = "a66cdfb8158b5379b555c5ee1a772f12100e880c66f3f453f9e87a9e5963d573"
BOROUGHS = dict(zip("XBMQR", ("Bronx", "Brooklyn", "Manhattan", "Queens", "Staten Island")))
PLAY = {"Yes": "accessible", "Limited": "limited", "No": "inaccessible"}
RESTROOM = {"Accessible": "accessible", "Not Accessible": "limited", "No": "none",
            "NotAccessible": "unknown", None: "unknown"}


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode()


def digest(payload):
    return sha256(payload).hexdigest()


def clean(value):
    return " ".join(unescape(value or "").split())


def read_input(filename, url, download):
    path = CACHE / filename
    if not path.exists() and download:
        with urlopen(url, timeout=45) as response:
            payload = response.read()
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
    return path.read_bytes()


def directory_records(html):
    records = {}
    body = html.decode().split("var playgrounds = ", 1)[1].split("];", 1)[0]
    # Parse the published string literals without executing embedded JavaScript.
    entries = re.split(r'\{id\s*:', body)[1:]
    for entry in entries:
        fields = {key: json.loads(token.replace("\\'", "'"))
                  for key, token in re.findall(r'([A-Za-z_]+)\s*:\s*("(?:\\.|[^"\\])*")', "id:" + entry)}
        site_id, detail = fields["Playground_ID"], fields["id"]
        if site_id in records or not detail.isdecimal() or f"/facilities/playgrounds/{detail}'>" not in fields["More_Info"]:
            raise ValueError(f"Invalid Parks detail link for {site_id}")
        records[site_id] = {"id": int(detail), "borough": fields["boroughName"],
                            "name": clean(fields["Name"]), "location": clean(fields["location_only"])}
    return records


def build(download):
    raw = read_input("parks-geo-direct.json", FEED_URL, download)
    if digest(raw) != FEED_HASH:
        raise ValueError("The feed changed. Audit the new release before updating its pin.")
    feed = json.loads(raw)
    directory = directory_records(read_input("parks-directory-bare.html", DIRECTORY_URL, download))
    directory_hash = digest(encoded(directory))
    if directory_hash != DIRECTORY_RECORDS_HASH:
        raise ValueError(f"The directory records changed. Audit their IDs before updating the pin: {directory_hash}")
    if len(feed) != len(directory) or {row["Playground_ID"] for row in feed} != directory.keys():
        raise ValueError("Parks feed and directory site IDs do not match")
    if len({record["id"] for record in directory.values()}) != len(directory):
        raise ValueError("Parks detail IDs must be unique")

    listings = {}
    for row in sorted(feed, key=lambda record: record["Playground_ID"]):
        site_id = row["Playground_ID"]
        official = directory[site_id]
        longitude, latitude = float(row["lon"]), float(row["lat"])
        if site_id == "B275":  # B8.1 confirmed the single transposed point in Brooklyn.
            longitude, latitude = latitude, longitude
        if not (-74.27 <= longitude <= -73.68 and 40.48 <= latitude <= 40.95):
            raise ValueError(f"Invalid NYC point for {site_id}")
        borough = official["borough"] or BOROUGHS[site_id[0]]
        name = official["name"]
        location = official["location"]
        source = {"id": site_id, "detail": official["id"]}
        record = {"id": site_id, "name": name, "location": location, "borough": borough,
                  "point": [longitude, latitude], "play": PLAY[row["Accessible"]],
                  "restroom": RESTROOM[row["ADA_Accessible_Comfort_Station"]],
                  "inclusive": {"Y": True, "N": False}[row["Sensory-Friendly"]], "sources": [source]}
        key = (name.casefold(), longitude, latitude, location.casefold(), borough)
        if key in listings:
            existing = listings[key]
            existing["sources"].append(source)
            for field in ("play", "restroom", "inclusive"):
                if existing[field] != record[field]:
                    existing[field] = None if field == "inclusive" else "unknown"
        else:
            listings[key] = record

    sites = list(listings.values())
    asset = encoded({"schema": 1, "checkedDate": DATE, "sites": sites})
    version = digest(asset)[:16]
    filename = f"sites-{version}.json"
    provenance = {
        "schema": 1, "version": version, "file": filename, "bytes": len(asset), "sha256": digest(asset),
        "checkedDate": DATE, "feedLastModified": "2026-12-12T09:00:14Z",
        "sources": [{"name": "NYC Parks BigApps Playground Locations", "url": FEED_URL, "sha256": FEED_HASH},
                    {"name": "NYC Parks Playground Directory", "url": DIRECTORY_URL, "normalizedRecordsSha256": directory_hash}],
        "dataDictionary": "https://www.nycgovparks.org/bigapps/desc/DPR_Playgrounds_001.txt",
        "inspiration": "https://playgrounds.beta.nyc/",
        "counts": {"sourceRecords": len(feed), "listings": len(sites),
                   "boroughs": dict(Counter(site["borough"] for site in sites))},
        "notes": [
            "NYC Parks publishes the feed through BigApps. This snapshot uses factual fields and Parks source links.",
            "Playground IDs join to numeric detail links in the directory. Same name, coordinates, location and borough form one listing. Conflicting features are unknown.",
            "The B275 coordinates were transposed in the input and corrected. Parks borough labels are retained for border sites.",
            "Restroom codes NotAccessible and null are unknown. Not Accessible is a published restroom without confirmed wheelchair access.",
            "The snapshot date describes the export. Individual amenity inspection dates or current operating conditions are unavailable.",
        ],
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / filename).write_bytes(asset)
    (OUTPUT / "PROVENANCE.json").write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + "\n")
    print(f"Wrote {filename} ({len(asset):,} bytes), {len(sites):,} listings from {len(feed):,} Parks records")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Fetch missing public Parks inputs")
    build(parser.parse_args().download)
