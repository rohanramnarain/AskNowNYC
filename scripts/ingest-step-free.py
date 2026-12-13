"""Build the local MTA step-free station snapshot from the audited station CSV."""
import argparse
import csv
import gzip
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
from urllib.request import urlopen

SOURCE = 'https://data.ny.gov/api/views/39hk-dx4f/rows.csv?accessType=DOWNLOAD'
DATASET = 'https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f'
SOURCE_HASH = 'd5094fc7b3678cb84cc686912ca30def57115a78a197dd5d69b00dccd52bd4c6'
SOURCE_UPDATED = '2026-12-13T05:23:48+00:00'
BOROUGH_COUNTS = {'M': 153, 'Bx': 70, 'Bk': 169, 'Q': 83, 'SI': 21}


def checked(body):
    if sha256(body).hexdigest() != SOURCE_HASH:
        raise ValueError('The MTA export differs from the audited snapshot. Audit and pin the new export before publishing.')
    return body


def build(body, output):
    rows = sorted(csv.DictReader(StringIO(body.decode('utf-8-sig'))),
                  key=lambda row: (int(row['Station ID']), row['GTFS Stop ID']))
    ids = {row['GTFS Stop ID'] for row in rows if row['GTFS Stop ID']}
    if len(rows) != sum(BOROUGH_COUNTS.values()) or len(ids) != len(rows):
        raise ValueError('Unexpected MTA row count or GTFS stop identifiers.')
    stations = []
    for row in rows:
        lon, lat = float(row['GTFS Longitude']), float(row['GTFS Latitude'])
        ada, north, south = row['ADA'], row['ADA Northbound'], row['ADA Southbound']
        routes = row['Daytime Routes'].split()
        if row['Borough'] not in BOROUGH_COUNTS or not (-74.27 <= lon <= -73.64 and 40.49 <= lat <= 40.94):
            raise ValueError(f"Invalid point or borough for {row['GTFS Stop ID']}.")
        if ada not in ('0', '1', '2') or north not in ('0', '1') or south not in ('0', '1') or not routes:
            raise ValueError(f"Unexpected accessibility values for {row['GTFS Stop ID']}.")
        stations.append({
            'id': int(row['Station ID']), 'complexId': int(row['Complex ID']), 'stopId': row['GTFS Stop ID'],
            'name': row['Stop Name'], 'borough': row['Borough'],
            'system': 'sir' if row['Division'] == 'SIR' else 'subway',
            'point': [lon, lat], 'routes': routes,
            'ada': int(ada), 'northbound': north == '1', 'southbound': south == '1',
            'northLabel': row['North Direction Label'] or None, 'southLabel': row['South Direction Label'] or None,
            **({'notes': row['ADA Notes']} if row['ADA Notes'] not in ('NaN', '') else {}),
        })
    compact = json.dumps({'schema': 1, 'dataset': '39hk-dx4f', 'sourceUpdatedAt': SOURCE_UPDATED, 'stations': stations},
                         ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(compact, compresslevel=9, mtime=0)
    digest = sha256(compressed).hexdigest()
    version = digest[:16]
    filename = f'stations-{version}.json.gz'
    manifest = {
        'schema': 1, 'version': version, 'file': filename, 'sha256': digest,
        'bytes': len(compressed), 'decodedBytes': len(compact), 'count': len(stations),
        'boroughCounts': BOROUGH_COUNTS, 'capturedOn': '2026-12-13', 'sourceUpdatedAt': SOURCE_UPDATED,
        'source': {'publisher': 'Metropolitan Transportation Authority', 'dataset': DATASET,
                   'download': SOURCE, 'sha256': SOURCE_HASH, 'bytes': len(body)},
        'terms': 'https://data.ny.gov/download/77gx-ii52/application/pdf',
        'inspiration': 'https://github.com/BetaNYC/mta-mcp',
        'stationGuide': 'https://www.mta.info/accessibility/stations',
        'elevatorStatus': 'https://www.mta.info/elevator-escalator-status',
        'transformations': 'Retains each GTFS stop, station and complex IDs, borough, system, station coordinates, '
                           'weekday daytime routes, accessibility codes, direction flags, labels, and published notes.',
        'limitations': 'Dated station accessibility inventory. Distances use station coordinates. Current elevator '
                       'availability, service changes, accessible transfers, and walking directions are outside this dataset.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Published {len(stations)} MTA stop rows in {len(compressed):,} gzip bytes ({version})')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('.cache/b13.1/stations.csv'))
    parser.add_argument('--output', type=Path, default=Path('public/step-free'))
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    if args.refresh:
        with urlopen(SOURCE, timeout=45) as response:
            body = checked(response.read())
        args.source.parent.mkdir(parents=True, exist_ok=True)
        args.source.write_bytes(body)
    build(checked(args.source.read_bytes()), args.output)


if __name__ == '__main__':
    main()
