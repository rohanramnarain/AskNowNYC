#!/usr/bin/env python3
"""Build the citywide rain-garden snapshot from the B19.1 capture."""

import argparse
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
DATASET = 'df32-vzax'
SOURCE = f'https://data.cityofnewyork.us/resource/{DATASET}.json?' + urlencode({'$limit': 50000, '$order': ':id'})
SOURCE_SHA = '13a5ab2732357829f2a04bf371f6e5e2a039316c2deb52f3104e10249b300782'
SNAPSHOT_SHA = 'ea4910baac9de4ff85f07056b7b43c3b784dcc81973b0dc3c875292d8eec1990'
SOURCE_UPDATED = '2026-12-02T19:30:14+00:00'
TYPES = ['Rain Garden', 'ROWRG', 'ROWB']
SITE_TYPES = ['Onsite', 'ROW']
STAGES = {
    '100% Design Accepted': 'Final Design',
    '100% Design Submitted': 'Final Design',
    'Constructed': 'Constructed',
    'Constructed (Full Maintenance)': 'Constructed',
    'Constructed (In Guarantee)': 'Constructed',
    'In Construction': 'In Construction',
}


def build(source, output):
    capture = source.read_bytes()
    if hashlib.sha256(capture).hexdigest() != SOURCE_SHA:
        raise ValueError('Source does not match the B19.1 audited capture.')
    rows = json.loads(capture)
    ids = [int(row['asset_id']) for row in rows]
    if len(rows) != 16047 or len(set(ids)) != len(ids):
        raise ValueError('Expected 16,047 unique DEP asset IDs.')
    boroughs = sorted({row['borough'] for row in rows})
    assets = []
    scoped = sorted((row for row in rows if row.get('asset_type') in TYPES), key=lambda row: int(row['asset_id']))
    detail_statuses = sorted(STAGES)
    for row in scoped:
        geom = row['the_geom']
        lon, lat = geom['coordinates']
        status = row['status']
        if (geom['type'] != 'Point' or not (-74.26 <= lon <= -73.69 and 40.49 <= lat <= 40.92)
                or STAGES.get(status) != row['status_gro']):
            raise ValueError(f'Unexpected DEP point or status for {row["asset_id"]}.')
        assets.append([
            int(row['asset_id']), round(lon * 1e6), round(lat * 1e6), TYPES.index(row['asset_type']),
            detail_statuses.index(status), SITE_TYPES.index(row['row_onsite']), boroughs.index(row['borough']),
            row.get('project_na') or '',
        ])
    raw = json.dumps({
        'version': 1, 'dataset': DATASET, 'sourceUpdated': SOURCE_UPDATED, 'sourceSha256': SOURCE_SHA,
        'boroughs': boroughs, 'types': TYPES, 'statuses': [[s, STAGES[s]] for s in detail_statuses],
        'siteTypes': SITE_TYPES, 'assets': assets,
    }, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = hashlib.sha256(compressed).hexdigest()
    if len(assets) != 7727 or digest != SNAPSHOT_SHA:
        raise ValueError('Snapshot does not match the B19.1 measured candidate.')
    name = f'gardens-{digest[:16]}.json.gz'
    manifest = {
        'version': 1, 'asset': name, 'sha256': digest, 'bytes': len(compressed), 'rawBytes': len(raw),
        'captureDate': '2026-12-16', 'sourceUpdated': SOURCE_UPDATED, 'sourceCount': len(rows), 'count': len(assets),
        'byBorough': dict(sorted(Counter(row['borough'] for row in scoped).items())),
        'byStatus': dict(sorted(Counter(row['status_gro'] for row in scoped).items())),
        'source': {
            'name': 'DEP Green Infrastructure (Point Layer)', 'publisher': 'NYC Department of Environmental Protection',
            'dataset': f'https://data.cityofnewyork.us/d/{DATASET}', 'download': SOURCE, 'sha256': SOURCE_SHA,
            'metadata': f'https://data.cityofnewyork.us/api/views/{DATASET}.json',
            'dictionary': f'https://data.cityofnewyork.us/api/views/{DATASET}/files/2aadd2e7-fffa-4715-9c3d-b66ccd0cf6ce',
            'officialMap': 'https://experience.arcgis.com/experience/647b00aadb7440dfa4fa561cd02b0db2',
            'changes': 'Keep rain gardens, right-of-way rain gardens, and right-of-way bioswales. Preserve DEP IDs, class, detailed status, status group, site type, borough, and project name. Round points to six decimal degrees and store them as integers.',
        },
        'inspiration': {'name': 'District 26 Green Infrastructure Web Map', 'publisher': 'BetaNYC',
                        'url': 'https://d26-gi.beta.nyc/'},
        'terms': ['https://cityofnewyork.github.io/opendatatsm/publicpolicies.html', 'https://www.nyc.gov/main/terms-of-use'],
        'limitations': 'This is a dated DEP inventory. On-site listings describe installations and their published construction status. Public entry depends on the site.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / name).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(assets):,} assets, {len(compressed):,} gzip bytes, {name}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / '.cache/b19.1/points.json')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/rain-gardens')
    args = parser.parse_args()
    build(args.source, args.output)
