"""Build the local 2010 NYC neighborhood geography for the Urban Heat lookup."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
from urllib.request import urlopen

import geopandas as gpd
from shapely.geometry import mapping


ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("ASKNOWNYC_URBAN_HEAT_CACHE", ROOT / ".cache" / "urban-heat"))
OUTPUT = Path(os.environ.get("ASKNOWNYC_URBAN_HEAT_OUTPUT", ROOT / "public" / "urban-heat"))
GEOGRAPHY_REVISION = "b14bdcf5f09f8f1d8cdd1b533fa4e18e9ee66534"
GEOGRAPHY_REPO = "https://github.com/nychealth/EHDP-data"
GEOGRAPHY_RAW = f"https://raw.githubusercontent.com/nychealth/EHDP-data/{GEOGRAPHY_REVISION}"
GEOGRAPHY_FILES = {
    "nynta2010.shp": "5fe055dc5ef0f706b4fe1f2af79aa6b5510039a5b77591eba720ea208a8eb252",
    "nynta2010.shx": "aa6adafd2b8e0a04d65c3325b7c7df5ae8dd17ee612c981006640e2d728287d6",
    "nynta2010.dbf": "2892da96ae013bbaa7d37147318873254e7a98145b4a86ee8a6df81cb8bccbb8",
    "nynta2010.prj": "496a9166511a534dc8eff570dac27cdc91c817fe605e463b7ca70b25e94fbfd9",
}
LICENSE_HASH = "50e6751797c50dedd75ef1b8a0d9e42f5f8472e9fbce91f34718e9f97b0c780a"
HEAT_REVISION = "8b6489fde30d874df4e1d749f7e04fc9840e586f"
HEAT_CSV = f"https://raw.githubusercontent.com/BetaNYC/nyc-urban-heat/{HEAT_REVISION}/public/NTA_Outdoor_Heat_Index.csv"
TEMPERATURE_CSV = f"https://raw.githubusercontent.com/BetaNYC/nyc-urban-heat/{HEAT_REVISION}/public/air_temp_nta.csv"


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def save(target, content):
    target.parent.mkdir(parents=True, exist_ok=True)
    staging = target.with_name(f"{target.name}.{os.getpid()}.tmp")
    staging.write_bytes(content)
    staging.replace(target)


def source(url, name, expected_hash, offline, refresh):
    path = CACHE / name
    if offline or (path.exists() and not refresh):
        content = path.read_bytes()
    else:
        with urlopen(url, timeout=40) as response:
            content = response.read()
    if sha256(content) != expected_hash:
        raise ValueError(f"{name} does not match the pinned SHA-256")
    if not offline and (refresh or not path.exists()):
        save(path, content)
    return content


def read_regions():
    geography = gpd.read_file(CACHE / "nynta2010.shp", engine="pyogrio").to_crs("EPSG:4326")
    if len(geography) != 195 or geography["NTACode"].nunique() != 195 or not geography.geometry.is_valid.all():
        raise ValueError("Expected 195 unique, valid 2010 Neighborhood Tabulation Areas")
    regions = []
    for row in geography.sort_values("NTACode").itertuples():
        if not re.fullmatch(r"(MN|BX|BK|QN|SI)\d{2}", row.NTACode):
            raise ValueError(f"Invalid 2010 NTA code: {row.NTACode}")
        geometry = mapping(row.geometry)
        if geometry["type"] not in {"Polygon", "MultiPolygon"}:
            raise ValueError(f"Unexpected geometry for {row.NTACode}")
        coordinates = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            coordinates = [coordinates]
        polygons = [
            [[[round(lon, 6), round(lat, 6)] for lon, lat in ring] for ring in polygon]
            for polygon in coordinates
        ]
        regions.append({"id": row.NTACode, "name": row.NTAName, "borough": row.BoroName, "polygons": polygons})
    return regions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--offline", action="store_true")
    mode.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    inputs = []
    for name, digest in GEOGRAPHY_FILES.items():
        url = f"{GEOGRAPHY_RAW}/geography/nynta2010_24c/{name}"
        source(url, name, digest, args.offline, args.refresh)
        inputs.append({"url": url, "sha256": digest})
    license_text = source(f"{GEOGRAPHY_RAW}/LICENSE", "geo-license.txt", LICENSE_HASH, args.offline, args.refresh)
    regions = read_regions()
    snapshot = (json.dumps({"schema": 1, "regions": regions}, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    provenance = {
        "geography": {
            "publisher": "NYC Department of City Planning, via NYC Health's Environment & Health Data Portal",
            "dataset": "2010 Neighborhood Tabulation Areas",
            "release": "24c",
            "releaseDate": "2024-07-29",
            "source": f"{GEOGRAPHY_REPO}/blob/{GEOGRAPHY_REVISION}/geography/README.md",
            "license": f"{GEOGRAPHY_REPO}/blob/{GEOGRAPHY_REVISION}/LICENSE",
            "inputs": inputs,
            "changes": "Transformed NY Long Island State Plane to WGS84, retained all polygon rings, rounded to six decimals, and projected only identifying fields. Addresses within 30 meters of a mapped edge withhold an assignment.",
            "areaCount": len(regions),
            "assetSha256": sha256(snapshot),
        },
        "heatIndex": {
            "publisher": "NYC Urban Heat Portal research team and BetaNYC",
            "metric": "Outdoor Heat Exposure Index (OHEI)",
            "source": "https://urbanheat.nyc/#/download",
            "publicReleaseDate": "2025-03-26",
            "publicExport": "https://urban-heat-files.s3.us-east-1.amazonaws.com/NTA_Outdoor_Heat_Index.csv",
            "pinnedBrowserDownload": HEAT_CSV,
            "sha256": "7bba56fad413c123933035b95e14294570d3a383bc4f92b2e69d75c3d2977f73",
            "reuse": "The publisher offers the dataset for download and analysis. Express republication terms were not found. AskNowNYC downloads the fixed publisher file directly in each browser and does not include it in the hosted snapshot.",
            "comparison": "Unweighted mean of all 195 scored areas, consistent with the publisher's neighborhood profile comparison.",
            "limitations": "Historical area-wide outdoor heat index. Individual addresses may have substantially different conditions. This dataset does not measure present weather, indoor temperature, or individual heat vulnerability.",
        },
        "summerAirTemperature": {
            "publisher": "NYC Urban Heat Portal research team and BetaNYC",
            "source": "https://urbanheat.nyc/#/download",
            "publicExport": "https://urbanheat.nyc/air_temp_nta.csv",
            "pinnedBrowserDownload": TEMPERATURE_CSV,
            "sha256": "5b81c99cc21987eb1261ebfc8fc518438a4e9d666a3499876a05a4cc01dff11a",
            "reuse": "The browser downloads the fixed publisher export directly. The hosted snapshot does not include a copy.",
            "units": "Degrees Fahrenheit",
            "coverage": "195 historical NTAs across five boroughs. The full export has 23 dates. June through August filtering leaves 17 sampled dates, from 2013-06-01 through 2023-08-09. One area has 16 values and all other areas have 17.",
            "method": "Join the publisher's NTA_Unq_ID across both pinned exports and use only Air_temp_raster_YYYYMMDD columns from June through August. Report the minimum, maximum, and date of the highest modeled 3 p.m. neighborhood-average air temperature among valid samples.",
            "limitations": "Modeled historical neighborhood averages at selected times. The sampled range cannot establish a typical summer range, all-time high, individual street reading or forecast.",
        },
    }
    save(OUTPUT / "neighborhoods.json", snapshot)
    save(OUTPUT / "LICENSE.txt", license_text)
    save(OUTPUT / "PROVENANCE.json", (json.dumps(provenance, indent=2, ensure_ascii=False) + "\n").encode())
    print(f"2010 NTA release 24c: {len(regions)} areas, {len(snapshot):,} bytes. SHA-256 {sha256(snapshot)}.")


if __name__ == "__main__":
    main()
