#!/usr/bin/env python3
"""Build the pinned 2025 NYC crash injury snapshot. Requires Python 3.11+ and Shapely."""

import argparse
from collections import Counter
from csv import DictReader
from datetime import date
import gzip
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlencode

from shapely.geometry import Point, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/b16.1'
DATASET = 'h9gi-nx95'
BOUNDARIES = 'wh2p-dxnf'
SOURCE_SHA = '0184b8779b984bcb72e08c7aebd37979c9001949efadd98ecf2dbd9d1d8af2b9'
BOUNDARY_SHA = 'e6424b58c4622914d60e400b6934301d0b7425cc9b2823003db281b693e1ca30'
SNAPSHOT_SHA = '192608d1b30a9267476f387a6ac211ca148b5c14a401cf641f74253f444c61de'
BOROUGHS = ('MANHATTAN', 'BRONX', 'BROOKLYN', 'QUEENS', 'STATEN ISLAND')
STREETS = ('on_street_name', 'off_street_name', 'cross_street_name')
INJURIES = ('number_of_cyclist_injured', 'number_of_pedestrians_injured', 'number_of_persons_injured')
START, END = date(2025, 1, 1), date(2025, 12, 31)
SOURCE = f'https://data.cityofnewyork.us/resource/{DATASET}.csv?' + urlencode({
    '$select': ','.join(('collision_id', 'crash_date', 'borough', 'longitude', 'latitude', *STREETS,
                        INJURIES[2], INJURIES[1], INJURIES[0])),
    '$where': "crash_date >= '2025-01-01T00:00:00' AND crash_date < '2026-01-01T00:00:00'",
    '$order': 'collision_id',
    '$limit': 100000,
})


def verified_file(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'{path} does not match the audited capture.')
    return data


def build(source, boundary_file, output):
    verified_file(source, SOURCE_SHA)
    boundary = json.loads(verified_file(boundary_file, BOUNDARY_SHA))
    shapes = {feature['properties']['boroname'].upper(): prep(shape(feature['geometry'])) for feature in boundary['features']}
    if set(shapes) != set(BOROUGHS):
        raise ValueError('Expected boundaries for all five boroughs.')
    borough_codes = {name: i + 1 for i, name in enumerate(BOROUGHS)}
    counts = Counter()
    injury_boroughs = Counter()
    seen = set()
    rows = []
    with source.open(newline='') as stream:
        for row in DictReader(stream):
            collision = row['collision_id']
            day = date.fromisoformat(row['crash_date'][:10])
            if not re.fullmatch(r'[0-9a-f]{32}', collision) or collision in seen or not START <= day <= END:
                raise ValueError(f'Unexpected crash ID or date: {collision}, {day}')
            seen.add(collision)
            injuries = tuple(int(row[field]) for field in INJURIES)
            if min(injuries) < 0:
                raise ValueError(f'Invalid injury count for {collision}')
            lon, lat = row['longitude'], row['latitude']
            if not lon or not lat:
                counts['missing'] += 1
                continue
            point = (float(lon), float(lat))
            if not all(point):
                counts['zero'] += 1
                continue
            geo = Point(*point)
            borough = row['borough']
            areas = [name for name, polygon in shapes.items() if polygon.covers(geo)]
            if not areas:
                counts['outside'] += 1
                continue
            counts['mapped'] += 1
            if not (injuries[0] or injuries[1]):
                continue
            geographic_borough = borough if borough in areas else areas[0]
            injury_boroughs[geographic_borough] += 1
            streets = tuple(' '.join(row[field].split()) for field in STREETS)
            rows.append((collision, (day - START).days, point, borough_codes.get(borough, 0),
                         borough_codes[geographic_borough], streets, injuries))

    street_names = sorted({street for *_, streets, _ in rows for street in streets if street})
    street_codes = {name: i + 1 for i, name in enumerate(street_names)}
    raw = json.dumps({
        'schema': 1, 'dataset': DATASET, 'year': 2025, 'coverage': 'cyclist-or-pedestrian',
        'streetNames': street_names,
        'crashes': [[key, day, *point, borough, geographic, *[street_codes.get(street, 0) for street in streets], *injuries]
                    for key, day, point, borough, geographic, streets, injuries in rows],
    }, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = hashlib.sha256(compressed).hexdigest()
    if (len(seen), len(rows), digest) != (85560, 12863, SNAPSHOT_SHA):
        raise ValueError('Output differs from the B16.1 audited trial.')
    asset = f'crashes-{digest[:16]}.json.gz'
    manifest = {
        'schema': 1, 'asset': asset, 'sha256': digest, 'bytes': len(compressed), 'rawBytes': len(raw),
        'snapshotDate': '2026-12-14', 'sourceUpdatedAt': '2026-12-14T14:49:59Z',
        'coverageStart': START.isoformat(), 'coverageEnd': END.isoformat(),
        'sourceCount': len(seen), 'geocodedCount': counts['mapped'], 'count': len(rows),
        'coordinateCoverage': counts, 'injuryCrashesByBorough': dict(sorted(injury_boroughs.items())),
        'coverage': '2025 NYPD reports with at least one cyclist or pedestrian injury and usable NYC coordinates.',
        'sources': [
            {'name': 'Motor Vehicle Collisions - Crashes', 'publisher': 'NYPD via NYC Open Data',
             'url': f'https://data.cityofnewyork.us/d/{DATASET}', 'download': SOURCE, 'sha256': SOURCE_SHA,
             'changes': 'Keep 2025 reports with cyclist or pedestrian injuries and usable points. Preserve collision IDs, source coordinates, reported and spatial borough fields, street labels, and injury counts.'},
            {'name': 'Borough Boundaries (water areas included)', 'publisher': 'NYC Department of City Planning',
             'url': f'https://data.cityofnewyork.us/d/{BOUNDARIES}', 'sha256': BOUNDARY_SHA,
             'download': f'https://data.cityofnewyork.us/resource/{BOUNDARIES}.geojson?%24limit=10&%24order=borocode',
             'changes': 'Validate spatial coverage and record the intersecting borough without changing the reported coordinates.'},
        ],
        'terms': ['https://cityofnewyork.github.io/opendatatsm/publicpolicies.html', 'https://www.nyc.gov/main/terms-of-use'],
        'limitations': 'Police-reported motor vehicle collisions. Reports can be amended. Locations and counts describe the dated snapshot.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / asset).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{len(rows):,} mapped injury reports, {len(compressed):,} gzip bytes, {asset}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=CACHE / 'projected-2025.csv')
    parser.add_argument('--boundaries', type=Path, default=CACHE / 'borough-water.geojson')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/traffic-crashes')
    args = parser.parse_args()
    build(args.source, args.boundaries, args.output)
