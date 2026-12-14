"""Package the audited NYC Health SODA3 export for the on-device lookup (requires Shapely)."""
import argparse
import csv
import gzip
import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from shapely.geometry import Point, shape
from shapely.prepared import prep

SOURCE = 'https://data.cityofnewyork.us/api/v3/views/43nn-pn8j/export.csv'
DATASET = 'https://data.cityofnewyork.us/d/43nn-pn8j'
SOURCE_HASH = '3a58c34608e919649d4047e9193b3d9f03f07e8671af82fe92720fa8a7bbdc13'
BOUNDARY_HASH = 'be770a4463b68c2bacc0b0443380fe77936be0fb9c1835b5e9de53ff21effc34'
RECORD_DATE = '2026-12-11'
PROFILE = ('DBA', 'BORO', 'BUILDING', 'STREET', 'ZIPCODE', 'CUISINE DESCRIPTION', 'Longitude', 'Latitude')


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


@lru_cache(maxsize=None)
def day(value):
    return datetime.strptime(value, '%m/%d/%Y').date().isoformat() if value and value != '01/01/1900' else ''


def latest(events, rank):
    high = max(map(rank, events), default=None)
    return sorted((event for event in events if rank(event) == high), key=repr)


def grading_order(event):
    return event[5] or event[0], event[0]


def closure(action):
    if 're-opened' in action:
        return 'reopened'
    if 're-closed' in action or 'Closed by DOHMH' in action:
        return 'closed'
    return ''


def summarize(camis, profiles, events, boroughs):
    name, borough, number, street, postal, cuisine, lon, lat = min(profiles, key=lambda item: (-profiles[item], item))
    point = None
    if lon and lat and float(lon) and float(lat) and borough in boroughs and boroughs[borough].covers(Point(float(lon), float(lat))):
        point = [round(float(lon), 6), round(float(lat), 6)]
    letters = latest([event for event in events if event[4] in ('A', 'B', 'C')], grading_order)
    grades = latest([event for event in events if event[4]], grading_order)
    notices = latest([(event[0], closure(event[2])) for event in events if closure(event[2])], lambda event: event[0])
    return {
        'i': camis, 'n': name, 'b': borough, 'a': ' '.join(filter(None, (number, street))), 'z': postal, 'c': cuisine,
        'p': point, 'g': sorted({event[4] for event in grades}), 'd': grading_order(grades[0])[0] if grades else '',
        'l': sorted({(event[4], event[5], event[0]) for event in letters}),
        'r': latest(events, lambda event: event[0]), 'o': sorted(set(notices)),
    }


def build(source, boundary_file, output):
    if digest(source) != SOURCE_HASH or digest(boundary_file) != BOUNDARY_HASH:
        raise ValueError('The inputs differ from the B14.1 audit. Verify the new export and boundaries before updating the snapshot.')
    boroughs = {feature['properties']['boroname']: prep(shape(feature['geometry']))
                for feature in json.loads(boundary_file.read_text())['features']}
    profiles = defaultdict(Counter)
    inspections = defaultdict(dict)
    with source.open(encoding='utf-8-sig', newline='') as stream:
        for row_count, row in enumerate(csv.DictReader(stream), 1):
            camis = row['CAMIS']
            if not camis.isascii() or not camis.isdecimal() or len(camis) != 8 or day(row['RECORD DATE']) != RECORD_DATE:
                raise ValueError(f'Unexpected permit ID or record date on CSV row {row_count}.')
            profiles[camis][tuple(row[field].strip() for field in PROFILE)] += 1
            date = day(row['INSPECTION DATE'])
            if not date:
                continue
            score, grade = row['SCORE'], row['GRADE']
            if grade not in ('', 'A', 'B', 'C', 'N', 'P', 'Z'):
                raise ValueError(f'Unexpected grade {grade!r} on CSV row {row_count}.')
            key = (date, row['INSPECTION TYPE'], row['ACTION'])
            value = (int(score) if score else None, grade, day(row['GRADE DATE']))
            if inspections[camis].setdefault(key, value) != value:
                raise ValueError(f'Conflicting inspection rows for {camis}.')
    if row_count != 294962 or len(profiles) != 31506:
        raise ValueError('Unexpected NYC Health export totals.')
    establishments = [summarize(camis, counts, [(*key, *value) for key, value in inspections[camis].items()], boroughs)
                      for camis, counts in sorted(profiles.items())]
    mapped = Counter(row['b'] for row in establishments if row['p'])
    if sum(mapped.values()) != 30620:
        raise ValueError('Unexpected restaurant map coverage.')
    compact = json.dumps({'schema': 1, 'dataset': '43nn-pn8j', 'recordDate': RECORD_DATE, 'establishments': establishments},
                         ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(compact, compresslevel=9, mtime=0)
    sha = hashlib.sha256(compressed).hexdigest()
    filename = f'grades-{sha[:16]}.json.gz'
    manifest = {
        'schema': 1, 'version': sha[:16], 'file': filename, 'sha256': sha, 'bytes': len(compressed), 'decodedBytes': len(compact),
        'count': len(establishments), 'mapCount': sum(mapped.values()), 'recordDate': RECORD_DATE, 'capturedOn': '2026-12-13',
        'sourceUpdatedAt': '2026-12-11T23:11:32Z', 'newestInspectionDate': '2026-12-10',
        'boroughCounts': dict(Counter(row['b'] for row in establishments)), 'mappedByBorough': dict(mapped),
        'source': {'publisher': 'NYC Department of Health and Mental Hygiene', 'dataset': DATASET, 'download': SOURCE,
                   'sha256': SOURCE_HASH, 'bytes': source.stat().st_size},
        'boundarySource': {'dataset': 'https://data.cityofnewyork.us/d/gthc-hcne', 'sha256': BOUNDARY_HASH},
        'terms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
        'officialDirectory': 'https://a816-health.nyc.gov/ABCEatsRestaurants/',
        'inspiration': 'https://www.beta.nyc/featured-tools/',
        'transformations': 'Groups inspection rows by CAMIS, date, type, and action. Keeps the latest grades, dated inspections, '
                           'and last closure or reopening notices. Coordinates are checked against their borough and rounded to six decimals.',
        'limitations': 'Dated inspection snapshot covering permits in the source export, including some cafeterias and uninspected permits. '
                       'Distances are straight-line estimates. Missing or invalid points are only searchable by name. See ABCEats for updates.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Wrote {len(establishments):,} permits in {len(compressed):,} gzip bytes ({sha[:16]}).')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('.cache/b14.1/inspections-v3.csv'))
    parser.add_argument('--boundaries', type=Path, default=Path('.cache/nyc-boundaries/borough.geojson'))
    parser.add_argument('--output', type=Path, default=Path('public/restaurants'))
    args = parser.parse_args()
    build(args.source, args.boundaries, args.output)
