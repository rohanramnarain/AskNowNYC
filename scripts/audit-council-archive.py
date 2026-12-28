#!/usr/bin/env python3
"""Count and size an introductions-only catalog from a pinned Legistar mirror.

Read a local GitHub tarball without extracting it. Print measurements by
default, or write the audited 2024–2026 browser snapshot explicitly.
"""

import argparse
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import tarfile

INTRO_PATH = re.compile(r"introduction/(\d{4})/(\d+)\.json")
FILE_NUMBER = re.compile(r"Int (\d+)-(\d{4})(?:-[A-Z]+)?", re.IGNORECASE)
WINDOWS = ((2026, 2026), (2024, 2026), (2022, 2026), (1996, 2026))
ROOT = Path(__file__).resolve().parents[1]
PIN = "2ed72395614ad2fd2bc9740fb0cfdf01d9bc1ca8"
INPUT_SHA = "55f7f3b94c522405377d3b6502d3f664680aae84197f2ae285fd70b3db4240d7"


def date_part(value):
    if not value or value.startswith("0001-"):
        return None
    return value[:10]


def project_bill(bill):
    """Keep public identifiers and dated legislative facts for a cited timeline."""
    return {
        "id": bill["ID"],
        "file": bill["File"],
        "name": bill["Name"],
        "committee": bill["BodyName"],
        "status": bill["StatusName"],
        "version": bill["Version"],
        "introduced": date_part(bill["IntroDate"]),
        "enacted": date_part(bill["EnactmentDate"]),
        "law": bill.get("LocalLaw"),
        "sponsors": [person["FullName"] for person in bill.get("Sponsors") or []],
        "actions": [
            [action["ID"], date_part(action["Date"]), action["Action"],
             action["BodyName"], action["Version"], action.get("EventID")]
            for action in bill["History"]
        ],
    }


def read_archive(path):
    rows = []
    notices = []
    path_disagreements = []
    sync = None
    root = None
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            if not member.isfile():
                continue
            archive_root, relative = member.name.split("/", 1)
            if root is None:
                root = archive_root
            if archive_root != root:
                raise ValueError("Multiple archive roots")
            filename = PurePosixPath(relative).name.upper()
            if filename.startswith(("LICENSE", "COPYING", "NOTICE")):
                notices.append(relative)
            match = INTRO_PATH.fullmatch(relative)
            if match:
                year, number = map(int, match.groups())
                with archive.extractfile(member) as entry:
                    bill = json.load(entry)
                file_number = FILE_NUMBER.fullmatch(bill["File"])
                if bill["TypeName"] != "Introduction" or not file_number:
                    raise ValueError(f"Unexpected introduction metadata: {relative}")
                if tuple(map(int, file_number.groups())) != (number, year):
                    path_disagreements.append({"path": relative, "file": bill["File"], "id": bill["ID"]})
                rows.append((year, project_bill(bill)))
            elif relative == "last_sync.json":
                with archive.extractfile(member) as entry:
                    sync = json.load(entry)

    if not rows or sync is None or root is None:
        raise ValueError("Missing introduction records or archive sync metadata")
    return root, rows, sorted(notices), sync, path_disagreements


def catalog(rows, first, last, revision, sync):
    bills = [bill for year, bill in rows if first <= year <= last]
    bills.sort(key=lambda bill: bill["file"])
    payload = json.dumps(
        {"archive": revision, "sync": sync, "years": [first, last], "bills": bills},
        ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8")
    return bills, payload, gzip.compress(payload, compresslevel=9, mtime=0)


def measure(rows, first, last, revision, sync):
    bills, payload, compressed = catalog(rows, first, last, revision, sync)
    return {
        "years": [first, last],
        "bills": len(bills),
        "actions": sum(len(bill["actions"]) for bill in bills),
        "jsonBytes": len(payload),
        "gzipBytes": len(compressed),
    }


def write_snapshot(rows, revision, sync, digest):
    if revision != "nyc_legislation-" + PIN or digest != INPUT_SHA:
        raise ValueError("Use the pinned and audited public archive")
    bills, payload, compressed = catalog(rows, 2024, 2026, revision, sync)
    if len(bills) != 2777 or len({bill["id"] for bill in bills}) != len(bills):
        raise ValueError("Unexpected launch catalog inventory")
    file = "bills-" + hashlib.sha256(compressed).hexdigest()[:16] + ".json.gz"
    asset = {
        "file": file, "date": sync["Matters"][:10], "count": len(bills),
        "revision": revision, "decodedSha256": hashlib.sha256(payload).hexdigest(),
    }
    provenance = {
        **asset, "years": [2024, 2026], "scope": "NYC Council introductions citywide",
        "bytes": len(compressed), "decodedBytes": len(payload),
        "actions": sum(len(bill["actions"]) for bill in bills),
        "archiveSha256": digest, "matterSync": sync["Matters"],
        "archive": "https://github.com/jehiah/nyc_legislation/tree/" + PIN,
        "source": "https://legistar.council.nyc.gov/Legislation.aspx",
        "betaNYC": "https://github.com/BetaNYC/nyc-council-mcp",
        "reuse": "Factual legislative metadata. Link to official documents and vote records.",
        "reuseNotes": "https://council.nyc.gov/wp-content/uploads/2026/08/Rules-of-the-Council-05.14.2026.pdf#page=13",
    }
    public = ROOT / "public/council-bills"
    source = ROOT / "src/council-bills"
    public.mkdir(parents=True, exist_ok=True)
    source.mkdir(parents=True, exist_ok=True)
    (public / file).write_bytes(compressed)
    (public / "PROVENANCE.json").write_text(json.dumps(provenance, indent=2) + "\n")
    (source / "asset.json").write_text(json.dumps(asset, indent=2) + "\n")


def compare_city_export(path, rows):
    prior = json.loads(path.read_text(encoding="utf-8"))
    city = {(record["file_num"], int(record["matter_id"])) for record in prior}
    mirror = {(bill["file"], bill["id"]) for year, bill in rows if year == 2024}
    return {
        "officialRows": len(prior),
        "matchedPairs": len(city & mirror),
        "onlyInOfficial": sorted(city - mirror),
        "onlyInMirror": sorted(mirror - city),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Pinned nyc_legislation tar.gz on disk")
    parser.add_argument("--city-2024", type=Path, help="Optional NYC Open Data file-number and ID export")
    parser.add_argument("--write-snapshot", action="store_true", help="Write the pinned 2024–2026 browser snapshot")
    args = parser.parse_args()

    revision, rows, notices, sync, path_disagreements = read_archive(args.archive)
    ids = Counter(bill["id"] for _, bill in rows)
    files = Counter(bill["file"].casefold() for _, bill in rows)
    canonical_numbers = Counter(FILE_NUMBER.fullmatch(bill["file"]).groups() for _, bill in rows)
    recent = [bill for year, bill in rows if 2024 <= year <= 2026]
    by_number = Counter(bill["file"].split()[1].split("-")[0] for bill in recent)
    with args.archive.open("rb") as archive:
        digest = hashlib.file_digest(archive, "sha256").hexdigest()

    report = {
        "archive": revision,
        "archiveBytes": args.archive.stat().st_size,
        "archiveSha256": digest,
        "noticeFiles": notices,
        "sync": sync,
        "introductionsByFileYear": dict(sorted(Counter(year for year, _ in rows).items())),
        "duplicateMatterIds": sorted(key for key, count in ids.items() if count > 1),
        "duplicateFullFileNumbers": sorted(key for key, count in files.items() if count > 1),
        "duplicateNumbersAfterDroppingVersion": sorted(key for key, count in canonical_numbers.items() if count > 1),
        "filePathDisagreements": path_disagreements,
        "recentReusedBareNumbers": sum(count > 1 for count in by_number.values()),
        "recentStatusCounts": dict(sorted(Counter(bill["status"] for bill in recent).items())),
        "recentLastIntroductionDate": max(bill["introduced"] for bill in recent if bill["introduced"]),
        "missingRecentDisplayNames": [bill["file"] for bill in recent if not bill["name"]],
        "sizes": [measure(rows, first, last, revision, sync) for first, last in WINDOWS],
    }
    if args.city_2024:
        report["officialComparison2024"] = compare_city_export(args.city_2024, rows)
    if args.write_snapshot:
        write_snapshot(rows, revision, sync, digest)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
