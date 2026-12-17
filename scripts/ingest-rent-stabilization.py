"""Build the static HCR address index from the audited borough PDFs and HPD CSV."""
import argparse
from bisect import bisect_right
from collections import defaultdict
import csv
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

import fitz  # PyMuPDF

OUTPUT = Path(__file__).resolve().parents[1] / 'public/rent-stabilization'
BOROUGHS = ('Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island')
COUNTIES = ('62', '60', '61', '63', '64')
DOCUMENTS = 'https://rentguidelinesboard.cityofnewyork.us/wp-content/uploads/2026/11/'
LISTINGS = 'https://rentguidelinesboard.cityofnewyork.us/resources/rent-stabilized-building-lists/'
DIRECTORY = 'https://data.cityofnewyork.us/d/kj4p-ruqc'
COLUMNS = ('ZIP', 'BLDGNO1', 'STREET1', 'STSUFX1', 'BLDGNO2', 'STREET2', 'STSUFX2', 'CITY', 'COUNTY',
           'STATUS1', 'STATUS2', 'STATUS3', 'BLOCK', 'LOT')
EXACT = re.compile(r'(?:\d+(?:-\d+)?[A-Z]?|\d+\.5)')
RANGE = re.compile(r'\d+(?:-\d+)?[A-Z]? TO \d+(?:-\d+)?[A-Z]?')
DATE_CELL = re.compile(r'\d{1,2}/\d{1,2}/\d{2,4}')
NUMERIC_HOUSE = re.compile(r'(?:(\d+)-)?(\d+)')
# This is a loose prefilter for the HPD export. The browser uses the address index's exact street tokens.
STREET_WORDS = dict(zip(
    'alley avenue boulevard circle court drive highway lane parkway place plaza road square street terrace east west north south northeast northwest southeast southwest first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(),
    'aly ave blvd cir ct dr hwy ln pkwy pl plz rd sq st ter e w n s ne nw se sw 1 2 3 4 5 6 7 8 9 10 11 12'.split(),
    strict=True,
))


def street_key(value):
    loose = ''.join(letter for letter in unicodedata.normalize('NFKD', value).lower()
                    if not unicodedata.combining(letter) and letter not in "’'")
    words = re.findall(r'[a-z0-9-]+', loose)
    return ' '.join(STREET_WORDS.get(word, re.sub(r'^(\d+)(st|nd|rd|th)$', r'\1', word)) for word in words)


def tax_lot(borough, block, lot):
    if borough in range(1, 6) and 0 < block < 100_000 and 0 < lot < 10_000:
        return borough * 1_000_000_000 + block * 10_000 + lot
    raise ValueError('Invalid borough, block or lot')


def numeric_house(house):
    match = NUMERIC_HOUSE.fullmatch(house)
    return (match[1], int(match[2])) if match else (None, -1)


def pdf_rows(page, year):
    lines = defaultdict(list)
    for word in page.get_text('words'):
        lines[round(word[1], 2)].append(word)
    groups = [(y, sorted(words)) for y, words in sorted(lines.items())]
    [(top, headings)] = [(y, words) for y, words in groups if tuple(word[4] for word in words) == COLUMNS]
    [(bottom, footer)] = [(y, words) for y, words in groups if words[0][4] == 'Source:']
    if f'{year} Building Registration File' not in ' '.join(word[4] for word in footer):
        raise ValueError(f'Unexpected source footer on PDF page {page.number + 1}')
    offsets = [word[0] - .08 for word in headings]
    for y, words in groups:
        if top < y < bottom:
            columns = [[] for _ in COLUMNS]
            for word in words:
                index = bisect_right(offsets, word[0]) - 1
                if index < 0:
                    raise ValueError(f'Text outside the table on PDF page {page.number + 1}')
                columns[index].append(word[4])
            yield dict(zip(COLUMNS, map(' '.join, columns), strict=True))


def address(row, column):
    house = row[f'BLDGNO{column}']
    street = f"{row[f'STREET{column}']} {row[f'STSUFX{column}']}".strip()
    if not house and not street:
        return None
    for kind, pattern in enumerate((EXACT, RANGE, DATE_CELL)):
        if street and pattern.fullmatch(house):
            return street, house, kind
    raise ValueError(f'Unexpected address columns: {house!r}, {street!r}')


def ingest(source_dir, hpd_file, year, as_of, captured_on):
    docs, lots, streets = [], defaultdict(list), set()
    street_houses = defaultdict(set)
    street_ranges = defaultdict(list)
    source_only = 0
    for borough, name in enumerate(BOROUGHS, 1):
        source = source_dir / f"{name.lower().replace(' ', '-')}.pdf"
        count = 0
        with fitz.open(source) as pdf:
            for number, page in enumerate(pdf, 1):
                if name not in page.get_text(sort=True).splitlines()[0]:
                    raise ValueError(f'{source} page {number} has an unexpected borough')
                rows = list(pdf_rows(page, year))
                if not rows:
                    raise ValueError(f'{source} page {number} has an empty table')
                for line, row in enumerate(rows, 1):
                    if row['COUNTY'] != COUNTIES[borough - 1] or not re.fullmatch(r'\d{5}', row['ZIP']):
                        raise ValueError(f'{source} page {number} row {line} has an unexpected county or ZIP')
                    zip_code = int(row['ZIP'])
                    primary, alternate = address(row, 1), address(row, 2)
                    if primary is None:
                        raise ValueError(f'{source} page {number} row {line} has no primary address')
                    bbl = tax_lot(borough, int(row['BLOCK']), int(row['LOT']))
                    lots[bbl].append((number, line, zip_code, primary, alternate))
                    count += 1
                    for street, house, kind in filter(None, (primary, alternate)):
                        streets.add(street)
                        key = (borough, zip_code, street_key(street))
                        if kind == 0:
                            street_houses[key].add(house)
                        elif kind == 1:
                            (prefix, low), (end_prefix, high) = map(numeric_house, house.split(' TO '))
                            if prefix == end_prefix and 0 <= low <= high:
                                street_ranges[key].append((prefix, low, high))
                        else:
                            source_only += 1
            docs.append({'borough': name, 'id': borough,
                         'url': f"{DOCUMENTS}{year}-DHCR-Bldg-File-{name.replace(' ', '-')}.pdf",
                         'sourceSha256': sha256(source.read_bytes()).hexdigest(), 'pages': len(pdf), 'rows': count})

    crosswalk = set()
    hpd_count = 0
    with hpd_file.open(newline='', encoding='utf-8-sig') as source:
        for row in csv.DictReader(source):
            hpd_count += 1
            borough, house, zip_code, street = row['boroid'], row['housenumber'].strip().upper(), row['zip'], row['streetname'].strip()
            if not street or not EXACT.fullmatch(house) or not re.fullmatch(r'\d{5}', zip_code):
                continue
            key = (int(borough), int(zip_code), street_key(street))
            prefix, number = numeric_house(house)
            if house not in street_houses.get(key, ()) and not any(
                prefix == range_prefix and low <= number <= high for range_prefix, low, high in street_ranges.get(key, ())
            ):
                continue
            try:
                bbl = tax_lot(int(borough), int(row['block']), int(row['lot']))
            except ValueError:
                continue
            streets.add(street)
            crosswalk.add((bbl, int(zip_code), street, house))

    street_names = sorted(streets)
    street_ids = {name: index for index, name in enumerate(street_names)}

    def pack(entry):
        return None if entry is None else [street_ids[entry[0]], entry[1], entry[2]]

    data = {
        'schema': 1, 'registrationYear': year, 'registrationsAsOf': as_of, 'capturedOn': captured_on,
        'documents': docs, 'streets': street_names,
        'lots': [[bbl, [[page, line, zip_code, pack(primary), pack(alternate)]
                        for page, line, zip_code, primary, alternate in sorted(entries)]]
                 for bbl, entries in sorted(lots.items())],
        'hpd': [[bbl, zip_code, street_ids[street], house] for bbl, zip_code, street, house in sorted(crosswalk)],
    }
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    payload = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = sha256(payload).hexdigest()
    file = f'registrations-{digest[:16]}.json.gz'
    manifest = {
        'schema': 1, 'version': digest[:16], 'file': file, 'sha256': digest, 'bytes': len(payload), 'jsonBytes': len(raw),
        'registrationYear': year, 'registrationsAsOf': as_of, 'capturedOn': captured_on,
        'counts': {'pages': sum(doc['pages'] for doc in docs), 'rows': sum(doc['rows'] for doc in docs),
                   'lots': len(lots), 'sourceOnlyAddresses': source_only, 'hpdAddressLots': len(crosswalk)},
        'sources': {'publisher': 'NYS Homes and Community Renewal, via NYC Rent Guidelines Board',
                    'listings': LISTINGS, 'documents': docs, 'hpdDirectory': DIRECTORY,
                    'hpdExportRows': hpd_count, 'hpdExportSha256': sha256(hpd_file.read_bytes()).hexdigest(),
                    'hpdExportFilter': "recordstatus = 'Active' AND lifecycle = 'Building'",
                    'nycOpenDataPolicies': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
                    'askHcr': 'https://portal.hcr.ny.gov/app/ask'},
        'fields': {'lots': ['bbl', 'entries'], 'entries': ['page', 'row', 'zip', 'primary', 'alternate'],
                   'address': ['streetIndex', 'house', 'kind'], 'addressKinds': ['exact', 'range', 'source-only'],
                   'hpd': ['bbl', 'zip', 'streetIndex', 'canonicalHouse']},
        'coverage': 'Factual address and tax-lot fields from the five published PDFs. Source-only address cells are retained for provenance. A listing is building-level. Registration and scope for an individual apartment require HCR verification.',
        'matching': 'Exact published addresses take precedence. A same-parity range match also requires a unique canonical HPD address on the published tax lot. Addresses, unit details, and coordinates are processed in the browser.',
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / file).write_bytes(payload)
    (OUTPUT / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{file}: {len(payload):,} gzip bytes, {len(raw):,} JSON bytes\n{manifest["counts"]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', type=Path, required=True, help='Directory containing the five audited borough PDFs')
    parser.add_argument('--hpd-csv', type=Path, required=True, help='Captured exact-address HPD building export')
    parser.add_argument('--year', type=int, default=2025)
    parser.add_argument('--as-of', default='2026-10')
    parser.add_argument('--captured-on', default='2026-12-17')
    args = parser.parse_args()
    ingest(args.source_dir, args.hpd_csv, args.year, args.as_of, args.captured_on)
