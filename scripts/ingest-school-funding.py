"""Build an on-device school funding snapshot from the two audited City releases."""

import argparse
from decimal import Decimal, ROUND_HALF_UP
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re

import geopandas
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent.parent
WORKBOOK_URL = "https://infohub.nyced.org/docs/default-source/default-document-library/sy-2024-2025-report.xlsx"
POINTS_URL = "https://data.cityofnewyork.us/download/jfju-ynrr/application%2Fzip"
WORKBOOK_SHA = "b559407ee4b475735e3e8db6cd0a7fae1b0b02e807d20fea6ff9971f3ca21303"
POINTS_SHA = "3bbff08963c926a28049ce04adab6de5f655b97fea6a3aa00f15952f223cbc04"
DBN = re.compile(r"\d{2}[KMQXR]\d{3}")
AMOUNT = "Total FSF Allocation Including Foundation and Collective Bargaining Costs"


def verify(path, expected):
    if sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"{path} does not match the audited City release")


def load_points(path):
    frame = geopandas.read_file(f"zip://{path.resolve()}").to_crs("EPSG:4326")
    if frame["ATS"].duplicated().any() or not (frame.geometry.geom_type == "Point").all():
        raise ValueError("Expected one published school point per ATS code")
    return {row.ATS: row for row in frame.itertuples()}


def school_rows(path, points):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = iter(workbook["LL16"].values)
        next(rows)
        headers = next(rows)
        if (headers[1], headers[2], headers[10]) != ("School Code", "School Name", AMOUNT):
            raise ValueError("Unexpected funding workbook columns")
        schools = {}
        for row in rows:
            code, name, amount = row[1], row[2], row[10]
            if not isinstance(code, str) or not DBN.fullmatch(code):
                continue
            if code in schools:
                raise ValueError(f"Duplicate school code {code}")
            point = points.get(code)
            cents = None
            if amount != "#N/A":
                if not isinstance(amount, (int, float)) or point is None:
                    raise ValueError(f"Invalid or unmapped funding amount for {code}")
                cents = int((Decimal(str(amount)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            schools[code] = {
                "dbn": code,
                "name": name,
                "allocationCents": cents,
                "building": point.Building_C if point else None,
                "point": [round(point.geometry.x, 6), round(point.geometry.y, 6)] if point else None,
            }
        if len(schools) != 1597 or sum(row["allocationCents"] is not None for row in schools.values()) != 1529:
            raise ValueError("School counts differ from the audited release")
        return [schools[dbn] for dbn in sorted(schools)]
    finally:
        workbook.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path, required=True)
    parser.add_argument("--points", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "src/neighborhood-data/school-funding-2024-25.json.gz")
    args = parser.parse_args()
    verify(args.workbook, WORKBOOK_SHA)
    verify(args.points, POINTS_SHA)
    payload = {
        "version": 1,
        "schoolYear": "2024–25",
        "provenance": {
            "publisher": "NYC Public Schools",
            "funding": {"url": WORKBOOK_URL, "sha256": WORKBOOK_SHA, "sheet": "LL16", "column": "K"},
            "points": {"url": POINTS_URL, "sha256": POINTS_SHA, "release": "2024-08-28"},
            "transformation": "Joined School Code to ATS. Converted funding to cents and points to WGS84 at six decimal places.",
        },
        "rows": school_rows(args.workbook, load_points(args.points)),
    }
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(compressed)
    print(f"{len(payload['rows']):,} schools, {len(raw):,} bytes JSON, {len(compressed):,} bytes gzip")
    print(f"SHA-256 {sha256(compressed).hexdigest()}")


if __name__ == "__main__":
    main()
