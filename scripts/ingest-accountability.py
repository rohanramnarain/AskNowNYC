"""Build one public lookup file from pinned inputs and the B37.1 source checks."""
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache/b37.1"
OUTPUT = ROOT / "public/accountability"
REVIEW = json.loads((ROOT / "scripts/accountability-reviewed.json").read_text())
REV = REVIEW["revision"]
REPO = "https://github.com/BetaNYC/hearings-transcripts"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checked(path, url, expected):
    if path.exists():
        data = path.read_bytes()
    else:
        with urlopen(url, timeout=60) as response:
            data = response.read()
    if digest(data) != expected:
        raise ValueError(f"Source changed. Review before updating {url}")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return data


def rows(data):
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main():
    inputs = {key: checked(CACHE / "pinned" / key,
                           f"https://raw.githubusercontent.com/BetaNYC/hearings-transcripts/{REV}/{key}", sha)
              for key, sha in REVIEW["inputs"].items()}
    # The City agenda postdates the pinned meeting list. The reviewed descriptions
    # and Council actions are facts checked by hand, never inferred from the index.
    checked(CACHE / "dec26.pdf", REVIEW["agendaURL"], REVIEW["agendaSha256"])
    docs = {item["filename"]: item["source_url"] for name, data in inputs.items()
            if name.endswith("/manifest.csv") for item in rows(data) if item["hosted"] == "yes"}
    meetings = [{"date": m.get("date_label", m["date"]), "title": m["title"]}
                for m in json.loads(inputs["scripts/meta/rabrc-page.json"])["meetings"]]
    for name, data in inputs.items():
        if name.endswith("/hearing.json"):
            m = json.loads(data)
            meetings.append({"date": m["date"], "title": m["title"], "recording": m["video"]["source_url"],
                             "transcript": f"https://transcripts.beta.nyc/rabrc/{m['date']}/index.html"})
    records = []
    for row in rows(inputs["rabrc/reports-reviewed.csv"]):
        date = row["meeting_date"]
        record_id = date + "-" + digest(row["report"].encode())[:10]
        refs = [name.strip() for name in row["source_pdf"].split(";")]
        pages = [p.strip() for p in row["source_page"].split(";")]
        if len(refs) != len(pages) or any(name not in docs for name in refs):
            raise ValueError(record_id)
        records.append(dict(id=record_id, date=date, title=row["report"], citation=row["legal_citation"],
                            agency=row["agency"], proposal=row["proposal"], indexNote=row["outcome"],
                            refs=[[name, page] for name, page in zip(refs, pages)], timestamp=row["video_timestamp"]))
    ids = {r["id"] for r in records}
    actions = [(date, key) for date, decision in REVIEW["council"].items() for key in decision["items"]]
    if (len(records), len(ids), len(actions), len(meetings), len(docs)) != (141, 141, 20, 18, 35) or any(
            key not in ids or not key.startswith(date + "-") for date, key in actions):
        raise ValueError("Recheck coverage and the Council crosswalk")
    if len(REVIEW["proposals"]) != 22 or len({p["item"] for p in REVIEW["proposals"]}) != 22:
        raise ValueError("Recheck the December agenda")
    reversal = REVIEW["reversal"]
    if REVIEW["council"]["2021-12-10"]["items"].get(reversal["record"]) != "disapprove":
        raise ValueError("The 911 vote must be linked to a verified disapproval")
    for proposal in REVIEW["proposals"]:
        proposal["id"] = REVIEW["agendaDate"] + "-" + proposal["item"]
    snapshot = {key: REVIEW[key] for key in ("date", "revision", "agendaDate", "agendaURL", "proposals",
                                             "council", "reversal", "commentary")}
    snapshot.update(schema=1, records=records, documents=docs, meetings=sorted(meetings, key=lambda m: m["date"]))
    raw = json.dumps(snapshot, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    body = gzip.compress(raw, compresslevel=9, mtime=0)
    if json.loads(gzip.decompress(body)) != snapshot:
        raise ValueError("Snapshot round trip failed")
    filename = f"rabrc-{digest(body)[:16]}.json.gz"
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / filename).write_bytes(body)
    (OUTPUT / "LICENSE-DATA.txt").write_bytes(inputs["LICENSE-DATA"])
    write_json(ROOT / "src/accountability/asset.json", {"file": filename})
    write_json(OUTPUT / "PROVENANCE.json", {
        "schema": 1, "asOf": REVIEW["date"], "file": filename, "sha256": digest(body),
        "bytes": len(body), "decodedBytes": len(raw),
        "credit": "NYC hearing and meeting transcripts © 2026 BetaNYC, a project of the Fund for the City of New York",
        "source": f"{REPO}/tree/{REV}/rabrc", "revision": REV,
        "license": "https://creativecommons.org/licenses/by/4.0/", "notice": "/accountability/LICENSE-DATA.txt",
        "changes": "AskNowNYC reorganized the index and added IDs, agenda summaries, source checks and Council actions.",
        "limits": "The 141 index appearances are leads. Machine transcripts and speaker labels are unofficial. The 22 December proposals have unverified outcomes.",
        "exceptions": "The compilation license excludes City documents, recordings and testimony. Follow links to the originals.",
        "cityTerms": "https://www.nyc.gov/main/terms-of-use", "agenda": REVIEW["agendaURL"],
        "agendaSha256": REVIEW["agendaSha256"], "indexSha256": REVIEW["inputs"]["rabrc/reports-reviewed.csv"],
        "decisions": [{k: v for k, v in action.items() if k != "items"} for action in REVIEW["council"].values()],
        "reversal": reversal, "commentary": REVIEW["commentary"],
    })
    print(f"{filename}: {len(raw):,} bytes, {len(body):,} gzip")


if __name__ == "__main__":
    main()
