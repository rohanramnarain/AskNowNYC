"""Build the citywide LinkNYC snapshot from the audited OTI CSV."""
import argparse
import csv
from datetime import datetime
import gzip
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
from urllib.request import urlopen

SOURCE = 'https://data.cityofnewyork.us/api/views/n6c5-95xh/rows.csv?accessType=DOWNLOAD'
SOURCE_HASH = 'fbf7ae20aae482cdbd2181ae5566df4da45ce097c16f462aed7e340fa7dea4f5'
DATASET = 'https://data.cityofnewyork.us/d/n6c5-95xh'
COUNTS = {'Manhattan': 1225, 'Bronx': 223, 'Brooklyn': 384, 'Queens': 430, 'Staten Island': 50}


def checked(body):
    if sha256(body).hexdigest() != SOURCE_HASH:
        raise ValueError('The City export changed. Supply the audited CSV or audit and pin the new export.')
    return body


def optional(value):
    return None if value.lower() in ('', 'null', 'no poll') else value


def build(body, output):
    rows = sorted(csv.DictReader(StringIO(body.decode('utf-8-sig'))), key=lambda row: row['SITE ID'])
    if len(rows) != sum(COUNTS.values()) or len({row['SITE ID'] for row in rows if row['SITE ID']}) != len(rows):
        raise ValueError('Unexpected LinkNYC row count or site identifiers.')
    batch = max(datetime.fromisoformat(row['GENERATED ON']) for row in rows)
    sites = []
    for row in rows:
        lon, lat = float(row['LONGITUDE']), float(row['LATITUDE'])
        if row['BOROUGH'] not in COUNTS or not (-74.27 <= lon <= -73.64 and 40.49 <= lat <= 40.94):
            raise ValueError(f"Invalid point or borough at {row['SITE ID']}")
        reported = optional(row['WIFI LAST TS'])
        sites.append([
            row['SITE ID'], row['BOROUGH'], optional(row['ADDRESS']),
            optional(row['CROSS STREET 1']), optional(row['CROSS STREET 2']),
            round(lon, 6), round(lat, 6), row['STATUS'], optional(row['WIFI STATUS']),
            datetime.fromisoformat(reported).isoformat() if reported else None,
        ])
    candidate = {
        'schema': 1, 'source': 'n6c5-95xh', 'generatedOn': batch.isoformat(),
        'fields': ['siteId', 'borough', 'address', 'crossStreet1', 'crossStreet2', 'longitude',
                   'latitude', 'status', 'wifiStatus', 'wifiReportedAt'],
        'sites': sites,
    }
    compact = json.dumps(candidate, ensure_ascii=False, separators=(',', ':')).encode()
    compressed = gzip.compress(compact, mtime=0, compresslevel=9)
    digest = sha256(compressed).hexdigest()
    version = digest[:16]
    filename = f'kiosks-{version}.json.gz'
    manifest = {
        'schema': 1, 'version': version, 'file': filename, 'sha256': digest,
        'bytes': len(compressed), 'decodedBytes': len(compact), 'count': len(sites), 'boroughCounts': COUNTS,
        'capturedOn': '2026-12-13', 'generatedOn': batch.isoformat(),
        'source': {'publisher': 'NYC Office of Technology and Innovation', 'dataset': DATASET,
                   'download': SOURCE, 'sha256': SOURCE_HASH, 'bytes': len(body)},
        'terms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
        'portalTerms': 'https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/',
        'operatorLocator': 'https://link.nyc/find-a-link.html',
        'inspiration': 'https://www.beta.nyc/featured-tools/wifi/',
        'transformations': 'Retains site ID, borough, address, cross streets, coordinates, kiosk status, Wi-Fi status and Wi-Fi observation time. Coordinates use six decimal places and missing text values become JSON null.',
        'limitations': 'This is a dated snapshot. Kiosk and Wi-Fi status may change. Main results require Live status, Wi-Fi up, and a Wi-Fi timestamp within 24 hours of the newest source batch. The source timestamps carry no time zone.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Published {len(sites):,} LinkNYC kiosks in {len(compressed):,} gzip bytes ({version})')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source', type=Path, default=Path('.cache/linknyc/b12.1/export.csv'))
    cli.add_argument('--output', type=Path, default=Path('public/free-wifi'))
    cli.add_argument('--refresh', action='store_true')
    args = cli.parse_args()
    if args.refresh:
        with urlopen(SOURCE, timeout=90) as response:
            body = checked(response.read())
        args.source.parent.mkdir(parents=True, exist_ok=True)
        args.source.write_bytes(body)
    build(checked(args.source.read_bytes()), args.output)


if __name__ == '__main__':
    main()
