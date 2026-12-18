"""Build the 2024 household broadband snapshot from Census PUMS and NYC PUMA geometry."""

import argparse
from collections import defaultdict
import csv
from decimal import Decimal, ROUND_HALF_UP
import gzip
from hashlib import sha256
from io import TextIOWrapper
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
YEAR = 2024
INPUT_HASHES = {
    "housing": "36fc963fad086f3ebe37ea05dbe926826d5196ce2c2177e86a49547bc0871eb6",
    "boundaries": "4aedf2725b93610058877c622e144c73aa5bd35baf892591ccf1c6124a9256a4",
    "equity": "65cc746a13ee024a82b9fec015469fb3581521d54af696c1905f2934ba44bdc0",
}


def verified_bytes(path, kind):
    contents = path.read_bytes()
    if sha256(contents).hexdigest() != INPUT_HASHES[kind]:
        raise ValueError(f"{kind} does not match the audited {YEAR} broadband inputs")
    return contents


def household_counts(path, codes):
    verified_bytes(path, "housing")
    totals = defaultdict(int)
    subscribed = defaultdict(int)
    with ZipFile(path) as archive:
        with archive.open("psam_h36.csv") as data:
            for row in csv.DictReader(TextIOWrapper(data, encoding="utf-8-sig", newline="")):
                code = row["PUMA"].lstrip("0")
                if code not in codes or row["TYPEHUGQ"] != "1" or int(row["NP"]) == 0:
                    continue
                weight = int(row["WGTP"])
                totals[code] += weight
                if row["HISPEED"] == "1" or row["BROADBND"] == "1":
                    subscribed[code] += weight
    if set(totals) != codes:
        raise ValueError("Census housing records do not cover all audited NYC PUMAs")
    return totals, subscribed


def percentage(numerator, denominator, precision):
    return (Decimal(numerator) * 100 / Decimal(denominator)).quantize(
        Decimal(precision), rounding=ROUND_HALF_UP
    )


def rounded_polygons(geometry):
    polygons = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        polygons = [polygons]
    elif geometry["type"] != "MultiPolygon":
        raise ValueError("Expected polygon geometry")
    return [
        [[[round(x, 7), round(y, 7)] for x, y in ring] for ring in polygon]
        for polygon in polygons
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--housing", type=Path, required=True)
    parser.add_argument("--boundaries", type=Path, required=True)
    parser.add_argument("--equity", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT, help="Project root for the generated files")
    args = parser.parse_args()
    features = json.loads(verified_bytes(args.boundaries, "boundaries"))["features"]
    areas = {}
    for feature in features:
        code = feature["properties"]["puma"].lstrip("0")
        if code in areas:
            raise ValueError(f"Repeated PUMA {code}")
        areas[code] = rounded_polygons(feature["geometry"])
    expected = {}
    for row in json.loads(verified_bytes(args.equity, "equity"), parse_float=Decimal):
        if row["period"]["period"] == str(YEAR):
            expected[row["code_neighborhood"]] = row
    if len(areas) != 55 or areas.keys() != expected.keys():
        raise ValueError("Expected the same 55 PUMAs in NYC Planning and EquityNYC")

    totals, subscribed = household_counts(args.housing, set(areas))
    citywide = percentage(sum(subscribed.values()), sum(totals.values()), "0.0001")
    if citywide.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP) != Decimal("92.765"):
        raise ValueError("Census result does not reproduce EquityNYC’s citywide publication")
    rates = {}
    for code, row in sorted(expected.items()):
        rate = percentage(subscribed[code], totals[code], "0.0001")
        if rate != row["data_point"]:
            raise ValueError(f"Census result does not reproduce EquityNYC PUMA {code}")
        rates[code] = {"name": row["neighborhood_name"], "rate": float(rate)}

    polygon_bytes = json.dumps({"schema": 1, "areas": areas}, separators=(",", ":"), sort_keys=True).encode()
    compressed = gzip.compress(polygon_bytes, compresslevel=9, mtime=0)
    digest = sha256(compressed).hexdigest()
    asset = f"areas-{digest[:16]}.json.gz"
    asset_directory = args.output / "public/broadband"
    source_directory = args.output / "src/neighborhood-data"
    asset_directory.mkdir(parents=True, exist_ok=True)
    source_directory.mkdir(parents=True, exist_ok=True)
    (asset_directory / asset).write_bytes(compressed)
    (source_directory / "broadband-2024.json").write_text(json.dumps({
        "year": YEAR, "citywide": float(citywide), "areas": rates, "geometryAsset": asset,
        "boundaryRelease": "26c", "geometrySha256": digest,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified 55 PUMA rates. NYC overall: {citywide}%. PUMA 4302: {rates['4302']['rate']}%.")
    print(f"{asset}: {len(compressed):,} bytes gzip, {len(polygon_bytes):,} bytes decoded, SHA-256 {digest}.")


if __name__ == "__main__":
    main()
