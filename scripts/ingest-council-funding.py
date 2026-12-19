"""Build the local FY2027 Council lookup and its shared civic terminology."""

import argparse
import csv
import gzip
import hashlib
import html
import io
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DICTIONARY_REV = "f312a1aa4657d242524caddcfd2b1c4458f07260"
BUDGET_REV = "87270b49aca5edc440fefd61aa17fb019cb9443a"
DICTIONARY = f"https://raw.githubusercontent.com/BetaNYC/hearings-transcripts/{DICTIONARY_REV}"
BUDGET = f"https://raw.githubusercontent.com/BetaNYC/New-York-City-Budget/{BUDGET_REV}"
ROSTER = "https://council.nyc.gov/districts/print/"
PDF = "https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/06/Fiscal-2027-Schedule-C-Final-3.pdf"
PDF_SHA = "63c03739d3ac5e4f53f8e869dff829e7d832634419067bbdc5699bced6eed955"
INPUTS = {
    "dictionary-terms.csv": (f"{DICTIONARY}/lexicon/civic-dictionary/terms.csv", "e241eaf03342f58511e369182d71f71974d5307ba1b5a410f7daac3fdbed0989"),
    "dictionary-SOURCES.json": (f"{DICTIONARY}/lexicon/civic-dictionary/SOURCES.json", "87ce8c77a97d04aa116e3b828753aee7e592e23037aa4625dbb301d2e909682b"),
    "dictionary-license.txt": (f"{DICTIONARY}/LICENSE-DATA", "e7b4b9ad50bd36e25e78d97781dbac54cb7b0ea634a78616bb267cef4d2914ac"),
    "schedule-fy27_sc_awards.csv": (f"{BUDGET}/data/fy27/pdf/schedule_c/fy27_sc_awards.csv", "a6b84cfdb7fabb803d65d341763ea0b191228b973f69090d73602ac789af1545"),
    "schedule-license.txt": (f"{BUDGET}/LICENSE", "09fe0666ba032d3bed29b6a08dd3f7afaaa9db81492709be48c50786f186ef9f"),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "AskNowNYC public data importer"}), timeout=30) as response:
        return response.read()


def read_inputs(folder):
    results = {}
    for name, (url, expected) in INPUTS.items():
        data = (folder / name).read_bytes() if folder else fetch(url)
        if digest(data) != expected:
            raise ValueError(f"The audited upstream input changed: {name}")
        results[name] = data
    return results


def records(data):
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))


def normalize(value):
    text = "".join(c for c in unicodedata.normalize("NFKD", value.casefold()) if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", text))


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def read_roster(folder):
    if not folder:
        # This JSON is the dated, reviewed projection of the public Council directory.
        return json.loads((ROOT / "src/civic-dictionary/council-roster.json").read_bytes())
    text = (folder / "council-roster.html").read_text()
    found = re.findall(r"<strong>([^<>]+)</strong>\s*<br\s*/?>\s*District(?:&nbsp;|\s)+([0-9]+)", text)
    roster = [[int(district), re.sub(
        r"^(?:(?:Deputy )?Speaker |(?:Majority|Minority) (?:Leader|Whip) |Dr\. )+", "", html.unescape(name),
    )] for name, district in found]
    if sorted(district for district, _ in roster) != list(range(1, 52)):
        raise ValueError("Expected one official member for each Council district")
    return sorted(roster)


def build_awards(rows, roster):
    member_codes = {}
    for district, name in roster:
        last = "De La Rosa" if district == 10 else name.split()[-1]
        if district in (14, 17):
            last = f"{name[0]}. {last}"
        member_codes[normalize(last)] = district
    if len(member_codes) != 51:
        raise ValueError("The published member abbreviations need review")
    ids = {row["award_id"] for row in rows}
    if len(rows) != 9979 or len(ids) != len(rows) or {r["pdf_sha256"] for r in rows} != {PDF_SHA}:
        raise ValueError("Unexpected FY2027 award table")
    awards = []
    excluded = {"noDistrictMember": 0, "reviewFlag": 0}
    for row in rows:
        district = member_codes.get(normalize(row["member"]))
        if not district:
            if row["member"] not in ("", "Speaker", "Citywide"):
                raise ValueError(f"Unaudited member: {row['member']}")
            excluded["noDistrictMember"] += 1
            continue
        if row["image_check"] != "agree" or row["review_not_completed"] or "K.text_layer" in row["flags"]:
            excluded["reviewFlag"] += 1
            continue
        amount = int(row["amount"])
        page = int(row["pdf_page"])
        if not re.fullmatch(r"fy27-p\d{3}-t\d{2}-r\d{3}", row["award_id"]) or amount <= 0 or not 1 <= page <= 498:
            raise ValueError(f"Invalid award: {row['award_id']}")
        awards.append([row["award_id"], district, row["org"], amount, row["agency"].upper(), row["purpose"], page])
    if {row[1] for row in awards} != set(range(1, 52)):
        raise ValueError("The district award snapshot must cover all 51 districts")
    fixture = next(row for row in awards if row[0] == "fy27-p020-t00-r008")
    if fixture[1:5] != [33, "St. Nick's Alliance Corporation", 5000, "HPD"] or fixture[-1] != 20:
        raise ValueError("The audited St. Nick’s Alliance award changed")
    return awards, excluded


def build_dictionary(rows, awards, roster):
    agency_codes = {code for row in awards for code in row[4].split("/") if code}
    # Schedule C uses these historical labels for the same published organizations.
    printed_codes = {"DOHMH": "DHMH", "DOH": "DHMH", "DOE": "DOE", "NYCPS": "DOE", "OTI": "DOITT", "NYCEM": "OEM"}
    expansions = {}
    for row in rows:
        if not set(row["kind"].split(";")).intersection({"acronym", "acronym-former"}) or not row["expansion"]:
            continue
        code = printed_codes.get(row["term"], row["term"])
        if code in agency_codes:
            expansions.setdefault(row["expansion"], set()).add(code)
    agencies = []
    for row in rows:
        kinds = set(row["kind"].split(";"))
        code = printed_codes.get(row["term"], row["term"])
        if not kinds.intersection({"acronym", "acronym-former"}) or code not in agency_codes or not row["expansion"]:
            continue
        agencies.append([row["term"], row["expansion"], code, row["sources"]])
    # Keep former names from the dictionary only when their current name links to an award agency.
    for row in rows:
        if "agency-former" not in row["kind"].split(";"):
            continue
        for code in sorted(expansions.get(row["expansion"], ())):
            agencies.append([row["term"], row["expansion"], code, row["sources"]])
    member_names = []
    for district, name in roster:
        full = normalize(name).split()
        variants = sorted({
            row["term"] for row in rows
            if "council-member" in row["kind"].split(";")
            and normalize(row["term"]).split()[0:1] == full[:1]
            and normalize(row["term"]).split()[-1:] == full[-1:]
            and set(normalize(row["term"]).split()) <= set(full)
        })
        member_names.append([district, name, variants])
    service_codes = ("HPD", "DOB", "311", "CB")
    services = {row["term"]: [row["expansion"], row["sources"]] for row in rows
                if row["term"] in service_codes and "acronym" in row["kind"].split(";") and row["expansion"]}
    if set(services) != set(service_codes):
        raise ValueError("The reviewed civic service terms changed")
    return {"schema": 2, "agencies": agencies, "members": member_names, "services": services}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--inputs", type=Path, help="Directory containing the pinned public inputs and the Council roster HTML")
    args = parser.parse_args()
    inputs = read_inputs(args.inputs)
    roster = read_roster(args.inputs)
    dictionary_rows = records(inputs["dictionary-terms.csv"])
    if len(dictionary_rows) != 4093:
        raise ValueError("Unexpected dictionary row count")
    awards, excluded = build_awards(records(inputs["schedule-fy27_sc_awards.csv"]), roster)
    dictionary = build_dictionary(dictionary_rows, awards, roster)
    dictionary_bytes = json_bytes(dictionary) + b"\n"
    award_bytes = gzip.compress(json_bytes({"schema": 1, "year": 2027, "awards": awards}), compresslevel=9, mtime=0)
    provenance = {
        "schema": 1, "fiscalYear": 2027, "adoptedSnapshot": True,
        "civicDictionaryRevision": DICTIONARY_REV, "budgetRevision": BUDGET_REV,
        "officialPdf": PDF, "officialPdfSha256": PDF_SHA, "councilRoster": ROSTER,
        "councilRosterChecked": "2026-12-18", "districts": 51, "awardRows": len(awards), "excludedRows": excluded,
        "civicDictionaryRows": len(dictionary_rows), "agencyAliases": len(dictionary["agencies"]),
        "sharedServiceTerms": dictionary["services"],
        "dictionaryMemberVariants": sum(len(variants) for _, _, variants in dictionary["members"]),
        "dictionaryBytes": len(dictionary_bytes), "dictionarySha256": digest(dictionary_bytes),
        "awardsGzipBytes": len(award_bytes), "awardsGzipSha256": digest(award_bytes),
        "inputs": {name: {"url": url, "sha256": sha} for name, (url, sha) in INPUTS.items()},
        "dictionarySources": json.loads(inputs["dictionary-SOURCES.json"]),
        "changes": [
            "Select source-supported spellings and agency aliases for the first Council funding integration.",
            "Project four service terms for several chat tools without treating them as Council award agency codes.",
            "Use the official Council directory to map members to districts and keep ambiguous surnames distinct.",
            "Retain individual FY2027 Schedule C designations with a named district member and a verified published row. Exclude unassigned, Speaker-role and citywide rows.",
            "Keep official PDF page links and amounts. Coverage reflects the adopted Schedule C and excludes later amendments and payment status.",
        ],
    }
    council_dir = ROOT / "src/council-funding"
    civic_dir = ROOT / "src/civic-dictionary"
    public_dir = ROOT / "public/council-funding"
    for folder in (council_dir, civic_dir, public_dir):
        folder.mkdir(parents=True, exist_ok=True)
    (council_dir / "fy27-awards.json.gz").write_bytes(award_bytes)
    (civic_dir / "terms.json").write_bytes(dictionary_bytes)
    (civic_dir / "council-roster.json").write_text(json.dumps(roster, ensure_ascii=False, indent=2) + "\n")
    (public_dir / "PROVENANCE.json").write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + "\n")
    (public_dir / "BETANYC-DICTIONARY-LICENSE.txt").write_bytes(inputs["dictionary-license.txt"])
    (public_dir / "BETANYC-BUDGET-LICENSE.txt").write_bytes(inputs["schedule-license.txt"])
    print(f"{len(awards)} awards across 51 districts ({len(award_bytes)} bytes gzip), "
          f"{len(dictionary['agencies'])} agency aliases, {len(dictionary_bytes)} bytes of civic term data")


if __name__ == "__main__":
    main()
