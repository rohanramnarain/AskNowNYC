#!/usr/bin/env python3
"""Build the browser's adopted community-board budgets from BetaNYC's pinned export."""

import argparse
import csv
import hashlib
import io
import json
import os
import re
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = 'https://github.com/BetaNYC/New-York-City-Budget'
REVISION = '87270b49aca5edc440fefd61aa17fb019cb9443a'
REVISION_DATE = '2026-11-19'
RAW = f'https://raw.githubusercontent.com/BetaNYC/New-York-City-Budget/{REVISION}'
PUBLISHED = 'https://betanyc.github.io/New-York-City-Budget/agencies/'
EXPENSE_DATASET = 'https://data.cityofnewyork.us/d/mwzb-yiwb'
NYC_TERMS = 'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-216807'
INPUTS = {
    'community_boards.csv': (f'{RAW}/viz/agencies/data/community_boards.csv',
                             '764cca74e81a6501dbe49c454cb2b5d1323a97b428a4a4562f5a6d3c1f7a99f3'),
    'LICENSE.txt': (f'{RAW}/LICENSE', '09fe0666ba032d3bed29b6a08dd3f7afaaa9db81492709be48c50786f186ef9f'),
}
BOROUGH_BASES = {'Manhattan': 340, 'Bronx': 380, 'Brooklyn': 470, 'Queens': 430, 'Staten Island': 490}
BOROUGH_CODES = {name: index for index, name in enumerate(BOROUGH_BASES, 1)}
FIELDS = ('borough', 'board', 'agency_code', 'agency_name', 'fiscal_year', 'unit_code', 'unit_name',
          'adopted', 'modified', 'adopted_source', 'modified_source')
UNIT_LABELS = {
    '001': {'PERSONAL SERVICES': 'Personal Services'},
    '002': {'OTHER THAN PERSONAL SERVICES': 'Other Than Personal Services'},
    '003': {'RENT': 'Rent', 'RENT AND ENERGY': 'Rent and Energy'},
    'total': {'TOTAL, ALL UNITS': 'Total'},
}
RELEASE = re.compile(r'NYC Open Data mwzb-yiwb, release (\d{4}-\d{2}-\d{2}) \(fiscal_year (\d{4})\), financial_plan_amount')
YEARS = list(range(2017, 2028))


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as staging:
        staging.write(data)
    Path(staging.name).replace(path)
    path.chmod(0o644)


def load_inputs(cache, refresh, offline):
    files = {}
    for name, (url, checksum) in INPUTS.items():
        path = cache / name
        download = not offline and (refresh or not path.is_file())
        if download:
            with urlopen(Request(url, headers={'User-Agent': 'AskNowNYC source verifier'}), timeout=45) as response:
                data = response.read()
        else:
            data = path.read_bytes()
        require(sha(data) == checksum, f'{name} does not match the pinned SHA-256')
        if download:
            atomic_write(path, data)
        files[name] = data
    return files


def local_districts():
    boundary_file = ROOT / 'public/boundaries/districts.json'
    boundary_bytes = boundary_file.read_bytes()
    provenance = json.loads((boundary_file.parent / 'PROVENANCE.json').read_bytes())
    require(provenance['assetSha256'] == sha(boundary_bytes), 'Boundary map data does not match its provenance')
    boundary = next(layer for layer in json.loads(boundary_bytes)['layers'] if layer['id'] == 'community')
    source = next(layer for layer in provenance['layers'] if layer['id'] == 'community')
    labels = {item['id']: item['name'] for item in boundary['regions']}
    require(len(boundary['regions']) == len(labels) == 59, 'Expected the 59 standard community districts')
    return labels, {'assetSha256': sha(boundary_bytes), 'release': source['release'], 'source': boundary['sourceUrl']}


def build_adopted(csv_bytes, districts):
    table = csv.DictReader(io.StringIO(csv_bytes.decode('utf-8'), newline=''))
    require(tuple(table.fieldnames or []) == FIELDS, 'The BetaNYC CSV header changed')
    releases = {}
    boards = {}
    for row in table:
        require(None not in row and None not in row.values(), 'Malformed CSV row')
        borough, number, year, unit = row['borough'], int(row['board']), int(row['fiscal_year']), row['unit_code']
        require(borough in BOROUGH_BASES and 1 <= number <= 18 and year in YEARS, 'Unexpected board or fiscal year')
        district_id = str(BOROUGH_CODES[borough] * 100 + number)
        label = f'{borough} Community Board {number}'
        agency = str(BOROUGH_BASES[borough] + number)
        require(districts.get(district_id) == f'{borough} Community District {number}'
                and row['agency_code'] == agency and row['agency_name'] == f'{borough.upper()} COMMUNITY BOARD #{number}',
                f'District ID, board and budget agency do not agree for {label}')

        release = RELEASE.fullmatch(row['adopted_source'])
        require(release and int(release[2]) == year, f'Unknown adopted release for {label}, FY{year}')
        release_date = date.fromisoformat(release[1])
        require(release_date.year == year - 1 and release_date.month == 6, f'Unexpected adopted release for FY{year}')
        require(releases.setdefault(year, release[1]) == release[1], f'Conflicting adopted releases for FY{year}')

        unit_label = UNIT_LABELS.get(unit, {}).get(row['unit_name'])
        require(unit_label and re.fullmatch(r'\d+', row['adopted']), f'Missing or invalid adopted amount for {label}, FY{year}, unit {unit}')
        amount = int(row['adopted'])
        require(amount <= 2**53 - 1, 'Adopted amount exceeds the browser safe integer range')
        board = boards.setdefault(district_id, {'label': label, 'agencyCode': agency, 'budgets': {}})
        budget = board['budgets'].setdefault(year, {})
        require(unit not in budget, f'Duplicate budget unit for {label}, FY{year}, unit {unit}')
        budget[unit] = {'code': unit, 'label': unit_label, 'amount': amount}

    require(boards.keys() == districts.keys() and sorted(releases) == YEARS, 'The complete district and fiscal-year coverage has changed')
    for board in boards.values():
        budgets = board['budgets']
        require(sorted(budgets) == YEARS, f'Missing fiscal years for {board["label"]}')
        for year, entries in budgets.items():
            require({'001', '002', 'total'} <= entries.keys(), f'Missing published amount for {board["label"]}, FY{year}')
            total = entries.pop('total')['amount']
            units = [entries[code] for code in sorted(entries)]
            require(total == sum(unit['amount'] for unit in units), f'Adopted total does not reconcile for {board["label"]}, FY{year}')
            budgets[year] = {'total': total, 'units': units}
    return dict(sorted(boards.items())), dict(sorted(releases.items()))


def encode_json(value, indent=None):
    separators = None if indent else (',', ':')
    return (json.dumps(value, ensure_ascii=False, separators=separators, indent=indent) + '\n').encode()


def independent_check(board):
    budget = board['budgets'][2027]
    # Independently read the adopted resolution and queried the June release, grouped by appropriation unit.
    amounts = [256628, 31407, 60968]
    require(board['agencyCode'] == '474' and [unit['amount'] for unit in budget['units']] == amounts
            and budget['total'] == sum(amounts), 'Brooklyn CB4 does not match the adopted NYC budget records')
    fields = 'publication_date,fiscal_year,agency_number,agency_name,unit_appropriation_number,unit_appropriation_name'
    params = {'$select': f'{fields},sum(financial_plan_amount) AS amount,count(*) AS source_rows',
              '$where': "publication_date='20260630' AND fiscal_year=2027 AND agency_number='474'", '$group': fields,
              '$order': 'unit_appropriation_number'}
    return {
        'board': board['label'], 'districtId': '304', 'agencyCode': '474', 'fiscalYear': 2027, 'verifiedOn': '2026-12-11',
        'sourceRows': 30, 'total': budget['total'], 'units': budget['units'],
        'expenseBudgetQuery': f'https://data.cityofnewyork.us/resource/mwzb-yiwb.json?{urlencode(params)}',
        'ombAdoptedResolution': 'https://www.nyc.gov/assets/omb/downloads/pdf/adopt26/adopt26-expreso.pdf#page=118',
        'ombPrintedPage': 'E-115',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--refresh', action='store_true', help='download the pinned release again')
    mode.add_argument('--offline', action='store_true', help='require existing cached inputs')
    args = parser.parse_args()
    cache = Path(os.environ.get('ASKNOWNYC_COMMUNITY_BUDGET_CACHE', ROOT / '.cache/community-budget'))
    output = Path(os.environ.get('ASKNOWNYC_COMMUNITY_BUDGET_OUTPUT', ROOT / 'public/community-budget'))

    inputs = load_inputs(cache, args.refresh, args.offline)
    districts, boundary = local_districts()
    boards, releases = build_adopted(inputs['community_boards.csv'], districts)
    verification = independent_check(boards['304'])
    version = sha(encode_json([REVISION, *(sha(data) for data in inputs.values()), boundary['assetSha256']]))[:16]
    sources = {'explorerUrl': f'{PUBLISHED}boards.html', 'dataUrl': EXPENSE_DATASET,
               'licenseUrl': f'{REPOSITORY}/blob/{REVISION}/LICENSE'}
    snapshot = encode_json({'schema': 1, 'version': version, 'snapshotDate': REVISION_DATE, 'fiscalYears': YEARS,
                            'releases': releases, 'boards': boards, 'sources': sources})
    provenance = {
        'schema': 1, 'version': version, 'sourceRevision': REVISION, 'sourceRevisionDate': REVISION_DATE,
        'upstream': REPOSITORY, 'publishedCsv': f'{PUBLISHED}data/community_boards.csv',
        'sources': {name: {'url': url, 'sha256': checksum, 'bytes': len(inputs[name])}
                    for name, (url, checksum) in INPUTS.items()},
        'attribution': 'Source: NYC Mayor’s Office of Management and Budget, Expense Budget (mwzb-yiwb), via NYC Open Data. Community-board export compiled by BetaNYC.',
        'license': 'MIT for BetaNYC’s derived work; the NYC source data retains its own publisher terms.',
        'licenseNotice': 'LICENSE.txt', 'nycSourceTerms': NYC_TERMS, 'expenseBudgetDataset': EXPENSE_DATASET,
        'method': 'USD whole dollars. Adopted FY Y uses financial_plan_amount in the June release tagged FY Y. Agency totals sum the separately published appropriation units and include intra-city transfers. An omitted rent unit has no separate published line.',
        'coverage': {'boards': len(boards), 'firstFiscalYear': YEARS[0], 'lastFiscalYear': YEARS[-1], 'boardYears': len(boards) * len(YEARS)},
        'boundaryCrosswalk': boundary, 'releases': releases, 'verification': verification,
        'output': {'path': 'adopted.json', 'bytes': len(snapshot), 'sha256': sha(snapshot)},
    }
    atomic_write(output / 'LICENSE.txt', inputs['LICENSE.txt'])
    atomic_write(output / 'PROVENANCE.json', encode_json(provenance, indent=2))
    atomic_write(output / 'adopted.json', snapshot)
    print(f'Built {len(boards)} boards across FY{YEARS[0]}–FY{YEARS[-1]} from {REVISION[:12]} ({len(snapshot):,} bytes).')


if __name__ == '__main__':
    main()
