"""Build the fixed NYC DOT seating snapshot from the audited B29.1 inputs."""

import argparse
import gzip
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlencode

DATASET = 'https://data.cityofnewyork.us/d/esmy-s8q5'
EXPORT = 'https://data.cityofnewyork.us/resource/esmy-s8q5.json?' + urlencode({'$limit': 20000, '$order': ':id'})
MAP = 'https://nycdot.maps.arcgis.com/apps/webappviewer/index.html?id=5fab8a876655461f8cbbc6e62d63c003'
MAP_LAYER = 'https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Seating_prod_pro_featurelayer/FeatureServer/0'
SOURCE_DATE = '2026-12-14'
MAP_CHECKED = '2026-12-19'
COUNTS = {'Manhattan': 1200, 'Bronx': 1612, 'Brooklyn': 1707, 'Queens': 1199, 'Staten Island': 189}
OUTSIDE_CITY = {'SEAT.2026.0151', 'SEAT.2026.0152'}
EXPORT_HASH = '53f3e6bf0cd2caeaa57b62c70336d2f4c75640a03edc47f63608611b84a0539c'
MAP_PAGES = {
    0: 'ee843bece80846fd99fab3842248e539029ae3438fe341f737273625833bd1fe',
    1000: 'a56f254dbe0a8516543f8668e5f606fa23575b3a3d4c1d83d7c0a3ee39dee1d5',
    2000: '63ee6671a279999b07ec48a5dfc591b10342dcc0e8e4ba9b8d9c2839088791f5',
    3000: '40742508a118c7162a5e7d2d1f95b48d5829bae73e01883864f9935bc7c7d085',
}


def checked(path, digest):
    body = path.read_bytes()
    if sha256(body).hexdigest() != digest:
        raise ValueError(f'{path} does not match the B29.1 audited input.')
    return json.loads(body)


def build(source, output):
    rows = checked(source / 'seating-export.json', EXPORT_HASH)
    by_id = {row['siteid']: row for row in rows}
    map_rows = [feature['attributes'] for offset, digest in MAP_PAGES.items()
                for feature in checked(source / f'dot-map-inventory-{offset}.json', digest)['features']]
    installed = {row['SITE_ID']: row['ASSET_SUBT'] for row in map_rows}
    if (len(rows) != len(by_id) or len(installed) != len(map_rows) or set(installed) - by_id.keys()
            or any(row['SITE_STATU'] != 'Installed' for row in map_rows)
            or any(by_id[site].get('asset_subtype') != subtype for site, subtype in installed.items())
            or {site for site, row in by_id.items() if not row.get('borocode')} != OUTSIDE_CITY):
        raise ValueError('Unexpected seating identifiers, borough fields or DOT installation labels.')

    types = [None] + sorted({row['asset_subtype'] for row in rows if row.get('asset_subtype')})
    seats = []
    counts = Counter()
    for site, row in sorted(by_id.items()):
        if site in OUTSIDE_CITY:
            continue
        lon, lat = row['the_geom']['coordinates']
        borough = int(row['borocode'])
        if row['the_geom']['type'] != 'Point' or not (-74.27 <= lon <= -73.64 and 40.49 <= lat <= 40.94):
            raise ValueError(f'Invalid NYC seating point for {site}.')
        counts[row['boroname']] += 1
        seats.append([
            site, borough, row.get('nearest_add'), row.get('on_street'), row.get('from_street'), row.get('to_street'),
            round(lon, 6), round(lat, 6), types.index(row.get('asset_subtype')),
            row['installation_date'][:10] if row.get('installation_date') else None, int(site in installed),
        ])
    if counts != COUNTS or sum(row[-1] for row in seats) != 3810:
        raise ValueError('Unexpected citywide seating coverage.')

    snapshot = {'schema': 1, 'sourceDate': SOURCE_DATE, 'mapChecked': MAP_CHECKED, 'types': types, 'seats': seats}
    compact = json.dumps(snapshot, ensure_ascii=False, separators=(',', ':')).encode()
    compressed = gzip.compress(compact, mtime=0, compresslevel=9)
    digest = sha256(compressed).hexdigest()
    filename = f'seats-{digest[:16]}.json.gz'
    manifest = {
        'schema': 1, 'asset': filename, 'sha256': digest, 'bytes': len(compressed), 'decodedBytes': len(compact),
        'sourceDate': SOURCE_DATE, 'mapChecked': MAP_CHECKED, 'count': len(seats), 'boroughCounts': COUNTS,
        'installedOnMap': 3810, 'excludedOutsideCity': sorted(OUTSIDE_CITY),
        'source': {'publisher': 'NYC Department of Transportation', 'catalog': DATASET, 'export': EXPORT,
                   'sha256': EXPORT_HASH, 'updatedAt': '2026-12-14T10:20:03-05:00'},
        'installationSource': {'map': MAP, 'layer': MAP_LAYER, 'pageSha256': MAP_PAGES,
                               'layerLastEdited': '2026-12-11T12:05:55-05:00'},
        'terms': ['https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
                  'https://www.nyc.gov/main/terms-of-use'],
        'inspiration': 'https://www.beta.nyc/mapping-for-equity/',
        'transformations': 'Retains public site ID, borough, address and street fields, coordinates rounded to six decimals, source subtype and installation date, and the installed viewer match. Two points outside NYC are excluded.',
        'limitations': 'This is a dated inventory of DOT-listed public seating. Missing viewer evidence leaves installation unverified. The data does not report real-time condition or availability.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Prepared {len(seats):,} seating locations in {len(compressed):,} gzip bytes ({filename})')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source-dir', type=Path, default=Path('.cache/b29'))
    cli.add_argument('--output', type=Path, default=Path('public/public-seating'))
    args = cli.parse_args()
    build(args.source_dir, args.output)


if __name__ == '__main__':
    main()
