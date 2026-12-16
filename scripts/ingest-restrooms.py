#!/usr/bin/env python3
"""Build the pinned NYC public restroom snapshot. Requires Python 3.11+ and Shapely."""

import argparse
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode

from shapely.geometry import Point, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
DATASET = 'i7jb-7jku'
SOURCE_UPDATED = '2026-11-04T21:47:30Z'
SOURCE_SHA = '52eb8950e1978da15ae48badc72a8797956e0f8878ec9df82114c157bb9cca47'
BOUNDARY_SHA = 'e6424b58c4622914d60e400b6934301d0b7425cc9b2823003db281b693e1ca30'
SNAPSHOT_SHA = '5da2fc34190aec8abbdb11eebcdb89d547c02c99c1d020c37453950cbbfdaf74'
SOURCE = f'https://data.cityofnewyork.us/resource/{DATASET}.json?' + urlencode({
    '$select': '*, :id as row_id', '$order': ':id', '$limit': 10000,
})
BOUNDARIES = 'https://data.cityofnewyork.us/resource/wh2p-dxnf.geojson?%24limit=10&%24order=borocode'
FIELDS = ('facility_name', 'location_type', 'operator', 'status', 'open', 'hours_of_operation', 'accessibility',
          'restroom_type', 'changing_stations', 'menstrual_friendly', 'additional_notes')


def verified_json(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'{path} does not match the audited capture.')
    return json.loads(data)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def build(source_path, boundary_path, output):
    rows = verified_json(source_path, SOURCE_SHA)
    boundaries = verified_json(boundary_path, BOUNDARY_SHA)
    polygons = {f['properties']['boroname']: prep(shape(f['geometry'])) for f in boundaries['features']}
    source_counts = Counter()
    listings = {}
    for row in rows:
        point = [float(row['longitude']), float(row['latitude'])]
        if point != row['location_1']['coordinates']:
            raise ValueError(f'Conflicting coordinates for {row["row_id"]}.')
        geometry = Point(point)
        areas = [name for name, polygon in polygons.items() if polygon.covers(geometry)]
        if len(areas) != 1:
            raise ValueError(f'Expected one borough for {row["row_id"]}.')
        borough = areas[0]
        source_counts[borough] += 1
        entry = {'borough': borough, 'coordinates': point, **{key: row[key] for key in FIELDS if row.get(key)}}
        if row.get('website'):
            entry['website'] = row['website']['url']
        # Three audited pairs differ only by a missing changing-table field.
        key = encode({field: value for field, value in entry.items() if field != 'changing_stations'})
        existing = listings.get(key)
        if existing is None:
            listings[key] = {**entry, 'ids': [row['row_id']]}
            continue
        changing, previous = entry.get('changing_stations'), existing.get('changing_stations')
        if changing and previous and changing != previous:
            raise ValueError(f'Conflicting changing-table reports for {row["row_id"]}.')
        if changing:
            existing['changing_stations'] = changing
        existing['ids'].append(row['row_id'])

    sites = list(listings.values())
    raw = encode({'schema': 1, 'dataset': DATASET, 'sourceUpdatedAt': SOURCE_UPDATED, 'restrooms': sites})
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = hashlib.sha256(compressed).hexdigest()
    if (len(rows), len(sites), digest) != (1100, 1097, SNAPSHOT_SHA):
        raise ValueError('Output differs from the B17.1 audited trial.')
    asset = f'restrooms-{digest[:16]}.json.gz'
    manifest = {
        'schema': 1, 'asset': asset, 'sha256': digest, 'bytes': len(compressed), 'rawBytes': len(raw),
        'snapshotDate': '2026-12-16', 'sourceUpdatedAt': SOURCE_UPDATED, 'sourceCount': len(rows), 'count': len(sites),
        'sourceRowsByBorough': dict(sorted(source_counts.items())),
        'operationalListingsByBorough': dict(sorted(Counter(s['borough'] for s in sites if s['status'] == 'Operational').items())),
        'sources': [
            {'name': 'Public Restrooms', 'publisher': 'NYC Mayor’s Office of Operations via NYC Open Data',
             'contributors': ['NYC Parks', 'NYC DOT', 'NYC Planning', 'NYC DCAS', 'NYCEDC', 'NYPL', 'BPL', 'QPL', 'MTA', 'affiliated operators'],
             'url': f'https://data.cityofnewyork.us/d/{DATASET}', 'download': SOURCE, 'sha256': SOURCE_SHA,
             'metadata': f'https://data.cityofnewyork.us/api/views/{DATASET}.json',
             'dictionary': f'https://data.cityofnewyork.us/api/views/{DATASET}/files/1e6fa1de-6335-4505-86da-bde1da936bb2',
             'changes': 'Keep listed statuses, hours, access details, source coordinates, and public IDs. Combine three same-site pairs with compatible changing-table fields.'},
            {'name': 'Borough Boundaries (water areas included)', 'publisher': 'NYC Department of City Planning',
             'url': 'https://data.cityofnewyork.us/d/wh2p-dxnf', 'download': BOUNDARIES, 'sha256': BOUNDARY_SHA,
             'changes': 'Assign the borough by point in polygon. Preserve the original location.'},
        ],
        'inspiration': {'name': 'NYC Parks Playground Search', 'publisher': 'BetaNYC and the Office of Council Member Eric Dinowitz',
                        'url': 'https://playgrounds.beta.nyc/'},
        'terms': ['https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje',
                  'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html'],
        'limitations': 'Operator-reported details may be incomplete and lag closures. Published accessibility describes the facility. Hours are schedules, and conditions can change.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / asset).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    print(f'{len(sites):,} listings from {len(rows):,} rows, {len(compressed):,} gzip bytes, {asset}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / '.cache/b17.1/rows-with-ids.json')
    parser.add_argument('--boundaries', type=Path, default=ROOT / '.cache/b16.1/borough-water.geojson')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/restrooms')
    args = parser.parse_args()
    build(args.source, args.boundaries, args.output)
