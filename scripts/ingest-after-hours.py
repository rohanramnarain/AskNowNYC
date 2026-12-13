"""Build a local snapshot of issued DOB NOW after-hours construction windows."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import urlopen

API = 'https://data.cityofnewyork.us/resource/g76y-dcqj.json'
METADATA = 'https://data.cityofnewyork.us/api/views/g76y-dcqj.json'
DATASET = 'https://data.cityofnewyork.us/d/g76y-dcqj'
TERMS = 'https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/'
LIVE_MAP = 'https://www.nyc.gov/assets/buildings/html/active-after-hour-variance.html'
BOROUGHS = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island']
FIELDS = ('bin', 'housenumber', 'streetname', 'borough', 'ahv_permit_number', 'ahvpermitstatus',
          'variance_start_date_time', 'variance_end_date_time', 'latitude', 'longitude')
ISSUED = 'AHV Permit Issued'
PAGE_SIZE = 10000


def serialize(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()


def fetch(url, **query):
    with urlopen(f'{url}?{urlencode(query)}' if query else url, timeout=90) as response:
        return json.load(response)


def capture(cache, first, last):
    before = fetch(METADATA)
    fields = {column['fieldName']: column['dataTypeName'] for column in before['columns']}
    for field in FIELDS:
        expected = 'calendar_date' if field.startswith('variance_') else 'number' if field in ('latitude', 'longitude') else 'text'
        if fields.get(field) != expected:
            raise ValueError(f'Unexpected DOB field or type: {field}')

    end = last + timedelta(days=1)
    where = f"variance_start_date_time < '{end}T00:00:00' AND variance_end_date_time > '{first}T00:00:00'"
    expected_rows = int(fetch(API, **{'$select': 'count(*) as rows', '$where': where})[0]['rows'])
    ranges = [f"variance_start_date_time < '{first}T00:00:00' AND variance_end_date_time > '{first}T00:00:00'"]
    for offset in range(0, (end - first).days, 3):
        left, right = first + timedelta(days=offset), min(end, first + timedelta(days=offset + 3))
        ranges.append(f"variance_start_date_time >= '{left}T00:00:00' AND variance_start_date_time < '{right}T00:00:00'"
                      f" AND variance_end_date_time > '{first}T00:00:00'")
    select = ':id AS row_id,' + ','.join(FIELDS)

    def get_range(condition):
        page = fetch(API, **{'$where': condition, '$select': select, '$limit': PAGE_SIZE})
        if len(page) >= PAGE_SIZE:
            raise ValueError('DOB returned a full page. Use smaller date ranges.')
        return page

    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = sorted((row for page in pool.map(get_range, ranges) for row in page), key=lambda row: row['row_id'])
    if len({row['row_id'] for row in rows}) != expected_rows or before['rowsUpdatedAt'] != fetch(METADATA)['rowsUpdatedAt']:
        raise ValueError('DOB refreshed while downloading. Run the refresh again.')

    cache.mkdir(parents=True, exist_ok=True)
    body = serialize(rows)
    (cache / 'rows.json').write_bytes(body)
    (cache / 'capture.json').write_bytes(serialize({
        'sourceUpdatedAt': datetime.fromtimestamp(before['rowsUpdatedAt'], timezone.utc).isoformat(),
        'rows': expected_rows, 'sha256': sha256(body).hexdigest(), 'from': str(first), 'through': str(last),
        'query': {'$select': select, '$where': where, 'captureRanges': ranges},
    }))


def row_window(row):
    permit = row.get('ahv_permit_number', '').strip()
    if not re.fullmatch(r'[A-Z0-9-]{4,32}', permit):
        return None
    try:
        start = datetime.fromisoformat(row['variance_start_date_time'])
        end = datetime.fromisoformat(row['variance_end_date_time'])
        if start.tzinfo or end.tzinfo or start >= end:
            return None
        return permit, start.isoformat(timespec='milliseconds'), end.isoformat(timespec='milliseconds')
    except (KeyError, ValueError):
        return None


def site_for(row):
    borough = row.get('borough', '').title()
    number = row.get('housenumber', '').strip().upper()
    street = ' '.join(row.get('streetname', '').upper().split())
    if borough not in BOROUGHS or not number or not street:
        return None
    try:
        lat, lon = round(float(row['latitude']), 6), round(float(row['longitude']), 6)
    except (ValueError, KeyError):
        return None
    if not (40.48 <= lat <= 40.93 and -74.28 <= lon <= -73.69):
        return None
    return row.get('bin', '').strip(), f'{number} {street}', borough, lon, lat


def build(cache, output):
    capture_info = json.loads((cache / 'capture.json').read_bytes())
    raw = (cache / 'rows.json').read_bytes()
    if sha256(raw).hexdigest() != capture_info['sha256']:
        raise ValueError('Cached DOB rows do not match their capture checksum')
    rows = json.loads(raw)
    if len(rows) != capture_info['rows']:
        raise ValueError('Cached DOB row count does not match its capture')

    statuses = Counter(row.get('ahvpermitstatus', 'Missing status') for row in rows)
    nonissued_windows = {(row_window(row), site_for(row)) for row in rows if row.get('ahvpermitstatus') != ISSUED}
    sites = defaultdict(set)
    omitted = Counter()
    for row in rows:
        if row.get('ahvpermitstatus') != ISSUED:
            continue
        window, site = row_window(row), site_for(row)
        if not window or not site:
            omitted['invalidWindow' if not window else 'unmappedIssuedRows'] += 1
        elif (window, site) in nonissued_windows:
            omitted['conflictingStatusRows'] += 1
        elif window in sites[site]:
            omitted['duplicateIssuedRows'] += 1
        else:
            sites[site].add(window)

    coverage = {key: capture_info[key] for key in ('from', 'through')}
    counts = Counter()
    packed = []
    for (_, address, borough, lon, lat), windows in sorted(sites.items()):
        counts[borough] += len(windows)
        packed.append([address, borough, lon, lat, sorted(windows, key=lambda window: (window[1], window[2], window[0]))])
    if set(counts) != set(BOROUGHS):
        raise ValueError('DOB capture does not contain issued, mapped windows in all five boroughs')
    body = gzip.compress(serialize({'schema': 1, 'coverage': coverage, 'sites': packed}), mtime=0)
    digest = sha256(body).hexdigest()
    filename = f'permits-{digest[:16]}.json.gz'
    provenance = {
        'schema': 1, 'version': digest[:16], 'file': filename, 'sha256': digest, 'bytes': len(body), 'coverage': coverage,
        'sourceUpdatedAt': capture_info['sourceUpdatedAt'], 'dataset': DATASET, 'api': API, 'terms': TERMS, 'liveMap': LIVE_MAP,
        'publisher': 'NYC Department of Buildings', 'sourceCapture': capture_info, 'statusesInSource': dict(sorted(statuses.items())),
        'counts': {'sites': len(packed), 'windows': sum(counts.values()), 'byBorough': dict(sorted(counts.items())), **omitted},
        'method': 'DOB NOW rows whose published time windows overlap the coverage dates in NYC local time. Only AHV Permit Issued rows are mapped. '
                  'Identical permit, site and time rows are combined. Windows with an identical non-issued site and time record are omitted. '
                  'Missing or unusable coordinates and invalid windows are omitted. Coordinates are rounded to six decimal places.',
        'limitations': 'This is a dated DOB NOW snapshot. It excludes BIS-only permits and does not establish current status or whether work occurred.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(body)
    (output / 'PROVENANCE.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(json.dumps({'file': filename, 'sha256': digest, 'bytes': len(body), **provenance['counts']}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='Download the date window from DOB before building')
    parser.add_argument('--from', dest='first', type=date.fromisoformat, default=date(2026, 11, 1))
    parser.add_argument('--through', dest='last', type=date.fromisoformat, default=date(2026, 12, 12))
    parser.add_argument('--cache', type=Path, default=Path('.cache/after-hours-construction'))
    parser.add_argument('--output', type=Path, default=Path('public/after-hours'))
    args = parser.parse_args()
    if args.refresh:
        if args.first > args.last:
            parser.error('--from must be on or before --through')
        capture(args.cache, args.first, args.last)
    build(args.cache, args.output)
