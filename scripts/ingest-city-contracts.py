"""Rebuild the audited City Record lookup from its pinned public export."""

import gzip
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
REVISION = "2026-12-28T13:46:16Z"
SOURCE_SHA256 = "d3b08047efe21994b5888992e8546e1be9b6b284e116a4c6e41ef0fe7b33105f"
RECENT_FROM = "2026-06-29"
THROUGH = "2026-12-28"
OLDER_DUE_BEFORE = "2027-03-29"
FEED = "https://data.cityofnewyork.us/resource/dg92-zbpx.json"
WHERE = (
    "section_name='Procurement' AND type_of_notice_description='Solicitation' AND "
    f"((start_date >= '{RECENT_FROM}T00:00:00' AND start_date < '2026-12-29T00:00:00') OR "
    f"(start_date < '{RECENT_FROM}T00:00:00' AND due_date >= '{THROUGH}T00:00:00' "
    f"AND due_date < '{OLDER_DUE_BEFORE}T00:00:00'))"
)
QUERY = FEED + "?" + urllib.parse.urlencode({"$where": WHERE, "$order": "request_id", "$limit": 10000})
FIELDS = {"id": "request_id", "pin": "pin", "title": "short_title", "agency": "agency_name",
          "category": "category_description", "method": "selection_method_description",
          "published": "start_date", "due": "due_date"}
LABELS = {"bid extension": "extension", "correction": "correction", "cancellation": "cancelled"}

# Work areas and PASSPort rounds confirmed in the City Record and PASSPort Public.
REVIEWED = {
    "20261201015": {"boroughs": ["Queens"], "passportId": "39202", "opening": "2026-12-29T11:30"},
    "20261201013": {"boroughs": ["Queens"]}, "20261201014": {"boroughs": ["Queens"]},
    "20261201016": {"boroughs": ["Queens"]},
    "20261208017": {"boroughs": ["Manhattan"], "passportId": "38285"},
    "20261005024": {"boroughs": ["Manhattan"]},
    "20261201017": {"boroughs": ["Bronx"], "passportId": "39220"},
    "20261201018": {"boroughs": ["Brooklyn"]},
    "20261201019": {"boroughs": ["Brooklyn"], "passportId": "39157"},
    "20260824035": {"boroughs": ["Staten Island"], "passportId": "38010",
                    "laterRound": {"id": "38333", "due": "2026-09-24T14:00"}},
    "20261105023": {"boroughs": ["Brooklyn", "Bronx", "Staten Island"]},
    "20261105022": {"boroughs": ["Manhattan", "Queens"]},
    "20261130020": {"boroughs": ["Brooklyn", "Staten Island"], "passportId": "38221"},
    "20261130021": {"boroughs": ["Queens"]}, "20261130019": {"boroughs": ["Bronx"]},
    "20261218015": {"citywide": True, "passportId": "38889"},
    "20261125013": {"citywide": True}, "20261216016": {"citywide": True},
    "20260811020": {"supersededBy": "20260923001"},
    "20260923001": {"noticeLabel": "extension", "revises": "20260811020"},
    "20260821028": {"boroughs": ["Bronx"], "passportId": "36511"},
    "20260514019": {"boroughs": ["Brooklyn"]},
}

# The online notice is marked Cancelled and missing from the Open Data export.
# Its December 3 print notice records the original submission deadline.
CANCELLED_NYCHA_NOTICE = {
    "id": "20261124040", "pin": "522189", "title": "Green infrastructure and waste yards at Breukelen-Sheepshead Houses",
    "agency": "Housing Authority", "category": "Construction/Construction Services", "method": "Competitive Sealed Bids",
    "published": "2026-12-03", "due": "2027-01-04T11:00", "boroughs": ["Brooklyn"], "noticeLabel": "cancelled",
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def compact(row):
    notice = {key: re.sub(r"[\x00-\x1f]+", " ", row[field]).strip()
              for key, field in FIELDS.items() if row.get(field)}
    notice["published"] = notice["published"][:10]
    if "due" in notice:
        notice["due"] = notice["due"][:16]
    label = LABELS.get(notice["title"].partition(":")[0].lower())
    if label:
        notice["noticeLabel"] = label
    if row.get("selection_method_description", "").startswith(("Request for Information", "Request for Qualifications")):
        notice["responseOnly"] = True
    notice.update(REVIEWED.get(notice["id"], {}))
    return notice


def main():
    if len(sys.argv) > 2:
        raise SystemExit("Pass at most one local City Record candidate export.")
    if len(sys.argv) == 2:
        raw = Path(sys.argv[1]).read_bytes()
    else:
        with urllib.request.urlopen(QUERY, timeout=45) as response:
            raw = response.read()
    if digest(raw) != SOURCE_SHA256:
        raise SystemExit("City Record source changed. Recheck amendments, cancellations, and reviewed locations before updating the snapshot.")
    notices = [compact(row) for row in json.loads(raw)]
    by_id = {notice["id"]: notice for notice in notices}
    if (len(notices) != 413 or len(by_id) != len(notices) or not REVIEWED.keys() <= by_id.keys()
            or CANCELLED_NYCHA_NOTICE["id"] in by_id or by_id["20261201015"]["due"] != "2026-12-29T10:30"):
        raise SystemExit("City Record rows do not match the audited fixtures.")
    notices.append(CANCELLED_NYCHA_NOTICE)
    notices.sort(key=lambda notice: notice["id"])
    catalog = {"schema": 1, "updatedAt": REVISION, "recentFrom": RECENT_FROM, "through": THROUGH, "notices": notices}
    decoded = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode()
    packed = gzip.compress(decoded, compresslevel=9, mtime=0)
    metadata = {"file": f"notices-{digest(packed)[:16]}.json.gz", "date": THROUGH, "count": len(notices),
                "decodedSha256": digest(decoded)}
    provenance = {**metadata, "bytes": len(packed), "decodedBytes": len(decoded), "sourceRows": len(by_id),
                  "sourceSha256": SOURCE_SHA256, "sourceBytes": len(raw), "sourceUpdatedAt": REVISION,
                  "recentFrom": RECENT_FROM, "through": THROUGH, "earlierDeadlinesBefore": OLDER_DUE_BEFORE,
                  "timeZone": "America/New_York", "publisher": "NYC Department of Citywide Administrative Services",
                  "dataset": "https://data.cityofnewyork.us/d/dg92-zbpx", "sourceQuery": QUERY,
                  "metadata": "https://data.cityofnewyork.us/api/views/dg92-zbpx.json", "designation": "Public Domain",
                  "terms": "https://cityofnewyork.github.io/opendatatsm/publicpolicies.html",
                  "inspiration": "https://github.com/BetaNYC/nyc-record-mcp",
                  "passportReference": "https://a0333-passportpublic.nyc.gov/rfx.html",
                  "supplementalCancellation": {"id": "20261124040", "sources": [
                      "https://a856-cityrecord.nyc.gov/RequestDetail/20261124040",
                      "https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-12-03-26.pdf#page=14"]},
                  "changes": ["Retain factual solicitation fields, strip control characters, and use NYC local date and time.",
                              "Add reviewed boroughs, PASSPort round links, the verified CFB revision, and one supplemental cancellation.",
                              "Link to official records for the latest deadlines, addenda, and eligibility."]}
    public = ROOT / "public/city-contracts"
    public.mkdir(parents=True, exist_ok=True)
    (public / metadata["file"]).write_bytes(packed)
    (public / "PROVENANCE.json").write_text(json.dumps(provenance, indent=2) + "\n")
    (ROOT / "src/city-contracts/asset.json").write_text(json.dumps(metadata, indent=2) + "\n")
    print(f"{len(notices)} notices, {len(decoded):,} bytes JSON, {len(packed):,} bytes gzip.")


if __name__ == "__main__":
    main()
