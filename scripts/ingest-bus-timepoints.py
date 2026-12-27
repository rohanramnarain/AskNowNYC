"""Package the complete, audited November NYC bus timepoint exports.

Inputs are the 16 CSVs named citywide-all-YYYY-HH.csv, with a three-hour
partition per file. Run the script with the directory holding those exports.
The optional --download flag retrieves missing partitions from NY Open Data.
"""
import argparse
import csv
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from gzip import compress, decompress
from hashlib import sha256
import json
from pathlib import Path
from struct import pack, unpack
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public/bus-performance'
API = 'https://data.ny.gov/resource/kufs-yh3x.csv'
TERMS = 'https://www.mta.info/developers/terms-and-conditions'
YEARS = {'2025': 475850, '2026': 471048}
ROUTE_COUNTS = {'2025': 356, '2026': 359}
SEGMENT_FIELDS = ('direction', 'borough', 'route_type', 'stop_order')
STOP_FIELDS = ('id', 'name', 'latitude', 'longitude')
PREFIXES = ('timepoint_stop_', 'next_timepoint_stop_')
METRICS = ('day_of_week', 'hour_of_day', 'road_distance', 'average_travel_time', 'average_road_speed', 'bus_trip_count')
FIELDS = ('year', 'month', 'route_id', *SEGMENT_FIELDS,
          *(prefix + field for prefix in PREFIXES for field in STOP_FIELDS), *METRICS)
ORDER = ('route_id,direction,route_type,stop_order,timepoint_stop_id,next_timepoint_stop_id,'
         'day_of_week,hour_of_day,:id')
LIMIT = 100000
DAYS = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')


def partitions(input_dir):
    return [(year, hour, input_dir / f'citywide-all-{year}-{hour:02}.csv')
            for year in YEARS for hour in range(0, 24, 3)]


def download(partition):
    year, start, path = partition
    if path.exists():
        return
    query = urlencode({'$select': ','.join(FIELDS), '$order': ORDER, '$limit': LIMIT,
                       '$where': f'year={year} and month=11 and hour_of_day between {start} and {start + 2}'})
    with urlopen(Request(f'{API}?{query}', headers={'Accept-Encoding': 'gzip'}), timeout=90) as response:
        body = response.read()
        if response.headers.get('Content-Encoding') == 'gzip':
            body = decompress(body)
    path.write_bytes(body)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()


def intern(index, value):
    return index.setdefault(value, len(index))


def route_blocks(sources):
    routes = defaultdict(lambda: {'stops': {}, 'segments': {}, 'rows': defaultdict(list)})
    month_routes = defaultdict(set)
    month_rows = Counter()
    input_files = {}
    for year, hour, path in sources:
        input_files[path.name] = sha256(path.read_bytes()).hexdigest()
        with path.open(newline='', encoding='utf-8') as source:
            rows = csv.DictReader(source)
            if not rows.fieldnames or not set(FIELDS).issubset(rows.fieldnames):
                raise ValueError(f'{path} does not match the selected field schema.')
            part_rows = 0
            for row in rows:
                if row['year'] != year or row['month'] != '11' or not hour <= int(row['hour_of_day']) <= hour + 2:
                    raise ValueError(f'{path} contains a row outside its partition.')
                route = row['route_id']
                if not route:
                    raise ValueError(f'{path} contains a row without a route ID.')
                block = routes[route]
                points = [intern(block['stops'], tuple(row[prefix + field] for field in STOP_FIELDS))
                          for prefix in PREFIXES]
                edge = intern(block['segments'], (*[row[field] for field in SEGMENT_FIELDS], *points))
                block['rows'][year + '-11'].append([edge, *[row[field] for field in METRICS]])
                month_routes[year].add(route)
                part_rows += 1
        if not 0 < part_rows < LIMIT:
            raise ValueError(f'{path} is empty or reached the export limit.')
        month_rows[year] += part_rows
    if dict(month_rows) != YEARS or {year: len(value) for year, value in month_routes.items()} != ROUTE_COUNTS:
        raise ValueError(f'Coverage changed. Reconcile against the source before packaging: {month_rows}.')
    if len(routes) != 365:
        raise ValueError(f'Expected 365 route IDs across both months, found {len(routes)}.')
    return routes, input_files


def float_bits(value):
    return unpack('<Q', pack('<d', value))[0]


def speed_code(distance, ticks, trips, speed, literals):
    """Losslessly encode speed using distance and time as a predictor only.

    The reported speed is independently rounded. Most rows need just two
    small corrections: whole microhours across the trips and a few steps in
    the positive float64 representation. Store any outlier verbatim.
    """
    miles, mph = float(distance), float(speed)
    if miles > 0 and mph > 0 and str(mph) == speed:
        hours = round(miles * trips / mph * 1_000_000)
        adjust = hours - (ticks * trips + 5) // 10
        if hours > 0 and -4 <= adjust <= 4:
            prediction = miles * trips / (hours / 1_000_000)
            steps = float_bits(mph) - float_bits(prediction)
            if -12 <= steps <= 12:
                return (adjust + 4) * 25 + steps + 12
    literals.append(speed)
    return 255


def encode_block(block):
    """V2 route member: length-prefixed metadata followed by eight byte columns."""
    distances, literals = {}, []
    columns = [bytearray() for _ in range(8)]
    months = {}
    for month, rows in sorted(block['rows'].items()):
        months[month] = len(rows)
        for edge, day, hour, miles, minutes, mph, trips in sorted(rows):
            # The two exports store minutes to six places in 0.000006
            # minute increments. Reject a precision change instead of rounding.
            ticks, remainder = divmod(int(minutes.replace('.', '')), 6)
            if (remainder or not 0 < ticks < 1 << 24 or f'{ticks * 6 / 1_000_000:.6f}' != minutes
                    or not 0 <= int(hour) < 24 or str(int(hour)) != hour
                    or int(trips) <= 0 or str(int(trips)) != trips):
                raise ValueError('Unexpected timepoint precision, hour or trip count')
            fields = (edge, DAYS.index(day) * 24 + int(hour), intern(distances, miles), int(trips),
                      ticks & 255, (ticks >> 8) & 255, ticks >> 16, speed_code(miles, ticks, int(trips), mph, literals))
            for column, value in zip(columns, fields, strict=True):
                column.append(value)  # fails on overflow
    meta = encode({'stops': list(block['stops']), 'segments': list(block['segments']),
                   'months': months, 'distances': list(distances), 'literals': literals})
    return pack('<I', len(meta)) + meta + b''.join(columns)


def write_pack(routes):
    directory, members = {}, []
    offset = largest = 0
    for route, block in sorted(routes.items()):
        body = encode_block(block)
        member = compress(body, compresslevel=9, mtime=0)
        directory[route] = [offset, len(member)]
        members.append(member)
        offset += len(member)
        largest = max(largest, len(body))
    header = encode({'version': 2, 'routes': directory})
    payload = pack('<I', len(header)) + header + b''.join(members)
    digest = sha256(payload).hexdigest()
    file = f'timepoints-{digest[:16]}.bin'
    (PUBLIC / file).write_bytes(payload)
    return {'file': file, 'sha256': digest, 'bytes': len(payload), 'largestDecodedRouteBytes': largest,
            'formatVersion': 2}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input_directory', type=Path)
    parser.add_argument('--download', action='store_true')
    args = parser.parse_args()
    sources = partitions(args.input_directory)
    if args.download:
        args.input_directory.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(download, sources))
    routes, input_files = route_blocks(sources)
    asset = write_pack(routes)
    manifest = {
        'source': API, 'terms': TERMS, 'attribution': 'Metropolitan Transportation Authority',
        'months': {year + '-11': {'rows': count, 'routes': ROUTE_COUNTS[year]} for year, count in YEARS.items()},
        'routeCount': len(routes), 'asset': asset, 'routeIds': sorted(routes),
        'fields': FIELDS, 'inputSha256': input_files,
    }
    (PUBLIC / 'TIMEPOINT-PROVENANCE.json').write_bytes(encode(manifest) + b'\n')
    (ROOT / 'src/bus-performance/timepoints-manifest.json').write_bytes(
        encode({key: manifest[key] for key in ('months', 'routeCount', 'asset', 'routeIds')}) + b'\n')
    print(json.dumps({key: manifest[key] for key in ('months', 'routeCount', 'asset')}, indent=2))


if __name__ == '__main__':
    main()
