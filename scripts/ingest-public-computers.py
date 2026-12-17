#!/usr/bin/env python3
"""Rebuild the citywide public-computer snapshot from the B20.1 capture."""

import argparse
from collections import Counter
import gzip
from hashlib import sha256
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATASET = 'sejx-2gn3'
SOURCE = f'https://data.cityofnewyork.us/resource/{DATASET}.json?$limit=10000&$order=calendar_year,oid'
SOURCE_SHA = '92de6acd5ea30d239810291aba1bbc530b37a26af3df651f45e8fc104d2e3cac'
SNAPSHOT_SHA = '4104980ae8549e6ee683d51c0a5b12a3e1a44eaf0efeebacb689763e70fddeb7'
SOURCE_UPDATED = '2026-03-26T19:52:33+00:00'
CAPTURE_DATE = '2026-12-17'
SURVEY_YEAR = 2026
BOROUGHS = {'Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'}
BOROUGH_CORRECTIONS = {'AGING54NA': 'Manhattan', 'DYCDPCCMO410': 'Manhattan'}
COLUMNS = [
    'id', 'name', 'operator', 'point', 'borough', 'reportedBorough', 'status', 'address', 'phone',
    'audience', 'hoursMonToSun', 'wheelchair', 'wheelchairNotes', 'assistiveTechnology',
    'accessRequirements', 'accessNotes', 'workstations', 'operatorUrl',
]


def clean(value):
    return ' '.join((value or '').split()) or None


def snapshot_site(row):
    identity = row['oid']
    reported_borough = row['borough_name']
    borough = BOROUGH_CORRECTIONS.get(identity, reported_borough)
    lon, lat = row['location_1']['coordinates']
    hours = [clean(row.get(f'{day}_open')) for day in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')]
    return [
        identity, clean(row['location_name']), clean(row['operator_name']), [round(lon, 6), round(lat, 6)],
        borough, reported_borough if reported_borough != borough else None, row['status'],
        clean(row['full_location_address']), clean(row.get('full_location_phone_number')),
        clean(row.get('target_population')), hours, row.get('wheelchair_accessible'),
        clean(row.get('wheelchair_access_notes')), row.get('assistive_technology'), row.get('access_requirements'),
        clean(row.get('access_notes')), row.get('workstation_number'), row.get('url', {}).get('url', '').strip() or None,
    ]


def build(source, output):
    capture = source.read_bytes()
    if sha256(capture).hexdigest() != SOURCE_SHA:
        raise ValueError('Source does not match the B20.1 audited capture.')
    rows = json.loads(capture)
    latest = sorted((row for row in rows if row['calendar_year'] == str(SURVEY_YEAR)), key=lambda row: row.get('oid', ''))
    scoped = [row for row in latest if row['borough_name'] in BOROUGHS and row.get('oid')]
    sites = [snapshot_site(row) for row in scoped]
    raw = json.dumps({
        'schema': 1, 'dataset': DATASET, 'surveyYear': SURVEY_YEAR, 'sourceUpdated': SOURCE_UPDATED,
        'captureDate': CAPTURE_DATE, 'sourceSha256': SOURCE_SHA, 'columns': COLUMNS, 'sites': sites,
    }, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = sha256(compressed).hexdigest()
    if len(sites) != 510 or digest != SNAPSHOT_SHA:
        raise ValueError('Snapshot does not match the B20.1 measured candidate.')
    name = f'computers-{digest[:16]}.json.gz'
    operator_updates = json.loads((ROOT / 'src/public-computers/operator-updates.json').read_bytes())
    manifest = {
        'schema': 1, 'asset': name, 'sha256': digest, 'bytes': len(compressed), 'rawBytes': len(raw),
        'sourceUpdated': SOURCE_UPDATED, 'captureDate': CAPTURE_DATE, 'surveyYear': SURVEY_YEAR, 'count': len(sites),
        'sourceRowsByYear': dict(sorted(Counter(row['calendar_year'] for row in rows).items())),
        'mappedByBorough': dict(sorted(Counter(site[4] for site in sites).items())),
        'statusAtSurvey': dict(sorted(Counter(row['status'] for row in scoped).items())),
        'source': {
            'name': 'Citywide Public Computer Centers', 'publisher': 'NYC Office of Technology and Innovation',
            'dataset': f'https://data.cityofnewyork.us/d/{DATASET}', 'download': SOURCE, 'sha256': SOURCE_SHA,
            'dictionary': f'https://data.cityofnewyork.us/api/views/{DATASET}/files/867fa879-4b8a-47fa-8b01-0731900df606',
            'changes': 'Select the 2026 survey. Keep fixed sites with OTI IDs, preserve survey statuses, normalize whitespace, and round coordinates to six decimal degrees.',
            'omissions': 'Four mobile listings and one fixed site with no OTI ID. The latter is Shirley Chisholm Recreation Center.',
            'boroughCorrections': BOROUGH_CORRECTIONS, 'boroughSource': 'https://data.cityofnewyork.us/d/gthc-hcne',
        },
        'inspiration': {'name': 'Queens Resource Map', 'publisher': 'BetaNYC', 'url': 'https://github.com/BetaNYC/q-map'},
        'operatorUpdates': operator_updates,
        'operatorReferences': [
            'https://www.bklynlibrary.org/locations/brooklyn-heights',
            'https://www.bklynlibrary.org/use-the-library/computer-reservations',
            'https://www.bklynlibrary.org/use-the-library/tech',
            'https://www.bklynlibrary.org/media/press/brooklyn-public-library-179',
        ],
        'terms': [
            'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
            'https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/',
        ],
        'limitations': 'Hours, access, and status are reported survey data. Confirm current access with each operator. Separately cited operator guidance may supplement the survey.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / name).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    print(f'{len(sites)} sites, {len(compressed):,} bytes gzip, {name}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / '.cache/b20.1/rows.json')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/public-computers')
    options = parser.parse_args()
    build(options.source, options.output)
