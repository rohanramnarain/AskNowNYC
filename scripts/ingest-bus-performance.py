"""Build the local bus snapshots from a saved MTA Open Data response and B41 audit inputs."""

from argparse import ArgumentParser
from collections import Counter
from csv import DictReader
from io import TextIOWrapper
from gzip import compress
from hashlib import sha256
from json import dumps, loads
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public/bus-performance'
AUDIT_ONLY = ROOT / '.cache/bus-performance'
FIELDS = ('route_id', 'borough', 'trip_type', 'day_type', 'period', 'total_mileage',
          'total_operating_time', 'average_speed')
SOURCE = 'https://data.ny.gov/resource/cudb-vcni.json'
TERMS = 'https://www.mta.info/developers/terms-and-conditions'


def save(folder, name, value):
    body = (dumps(value, separators=(',', ':'), ensure_ascii=False) + '\n').encode()
    packed = compress(body, mtime=0)
    content = packed if name.endswith('.gz') else body
    (folder / name).write_bytes(content)
    return {'file': name, 'bytes': len(content), 'jsonBytes': len(body), 'sha256': sha256(content).hexdigest()}


def monthly_snapshot(mta_export):
    source = mta_export.read_bytes()
    rows = loads(source)
    if not rows or len(rows) >= 40000:
        raise ValueError('MTA export is empty or reached the request limit')
    months, row_keys = {}, set()
    for row in rows:
        stamp = row['month']
        # The feed retains older records under the same route identifier.
        if row['route_id'] == 'ALL':
            continue
        key = tuple(row[field] for field in FIELDS[:5]) + (stamp,)
        if key in row_keys:
            raise ValueError(f'Duplicate MTA row: {key}')
        row_keys.add(key)
        miles, hours, average = [float(row[field]) for field in FIELDS[-3:]]
        if hours <= 0 or abs(miles / hours - average) > 0.000001:
            raise ValueError(f'Inconsistent MTA speed: {key}')
        months.setdefault(stamp[:7], []).append([row[field] for field in FIELDS])
    routes = sorted({row[0] for group in months.values() for row in group})
    latest = max(months)
    types = Counter()
    for service in ('LCL/LTD', 'SBS', 'EXP'):
        types[service] = len({row[0] for row in months[latest] if row[2] == service})
    return {'version': 1, 'months': months}, routes, {
        'source': SOURCE, 'terms': TERMS, 'inputSha256': sha256(source).hexdigest(),
        'rowFields': FIELDS, 'firstMonth': min(months), 'latestMonth': latest,
        'rows': len(row_keys), 'routes': len(routes), 'latestMonthRoutes': len({row[0] for row in months[latest]}),
        'latestMonthRoutesByService': types,
    }


def corridor_geometry(gtfs_zip):
    with ZipFile(gtfs_zip) as feed, TextIOWrapper(feed.open('shapes.txt'), encoding='utf-8-sig') as shapes:
        shape = sorted(
            (int(row['shape_pt_sequence']), [float(row['shape_pt_lon']), float(row['shape_pt_lat'])])
            for row in DictReader(shapes) if row['shape_id'] == 'B410151')
    points = [point for _, point in shape]
    anchors = [(-73.971508, 40.675771), (-73.987635, 40.69042)]
    start, end = (min(range(len(points)), key=lambda index: sum(
        (a - b) ** 2 for a, b in zip(points[index], anchor))) for anchor in anchors)
    if not 0 < end - start or any(sum((a - b) ** 2 for a, b in zip(points[index], anchor)) > 0.0000003
                                  for index, anchor in zip((start, end), anchors)):
        raise ValueError('GTFS shape no longer matches the B41 measurement lines')
    return points[start:end + 1]


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('mta_export', type=Path)
    parser.add_argument('--b41', nargs=2, type=Path, metavar=('DEC_2025', 'DEC_2026'),
                        help='Optional local explorer inputs. Use only for a local audit preview.')
    parser.add_argument('--gtfs', type=Path, help='Official MTA Brooklyn GTFS zip for the B41 corridor map.')
    args = parser.parse_args()
    if bool(args.b41) != bool(args.gtfs):
        parser.error('--b41 and --gtfs are required together')
    PUBLIC.mkdir(parents=True, exist_ok=True)
    snapshot, routes, provenance = monthly_snapshot(args.mta_export)
    provenance['asset'] = save(PUBLIC, 'monthly-v1.json.gz', snapshot)
    save(ROOT / 'src/bus-performance', 'routes-v1.json', routes)
    save(PUBLIC, 'PROVENANCE.json', provenance)
    print(dumps(provenance, indent=2))
    if args.b41:
        # The audit filename uses hyphens so it can also be invoked as a CLI.
        from runpy import run_path
        audit = run_path(str(ROOT / 'scripts/audit-b41-comparison.py'))
        compare = audit['compare_window']
        periods = {'morning': (7, 10), 'midday': (10, 16), 'evening': (16, 19)}
        groups = {}
        for direction in range(2):
            for period, (start, end) in periods.items():
                stats = []
                for file, year, stop in zip(args.b41, [2025, 2026], [19, 18]):
                    window, _ = compare(file, year, stop, direction, range(start * 3600, end * 3600))
                    stats.append([window[field] for field in
                                  ('matched_trips', 'days_with_matches', 'median_seconds', 'p10_seconds', 'p90_seconds')])
                groups[f'{direction}:{period}'] = stats
        geometry = corridor_geometry(args.gtfs)
        AUDIT_ONLY.mkdir(parents=True, exist_ok=True)
        audit_manifest = {
            'source': 'https://chromatika.net/experiments/B41/',
            'archive': 'https://api.busobservatory.org/docs',
            'archiveLicense': 'https://creativecommons.org/licenses/by-nc/4.0/',
            'attribution': 'Jacobs Urban Tech Hub at Cornell Tech and Catalin Lazia’s B41 Busway Explorer',
            'usage': 'Local audit preview. Aggregated results only, recomputed from the two explorer month files.',
            'inputSha256': [sha256(file.read_bytes()).hexdigest() for file in args.b41],
            'geometry': {'source': 'https://rrgtfsfeeds.s3.amazonaws.com/gtfs_b.zip', 'shapeId': 'B410151',
                         'inputSha256': sha256(args.gtfs.read_bytes()).hexdigest()},
            'asset': save(AUDIT_ONLY, 'b41-audit-v1.json', {'version': 1, 'groups': groups, 'geometry': geometry}),
        }
        save(AUDIT_ONLY, 'B41-PROVENANCE.json', audit_manifest)
        print(dumps(audit_manifest))


if __name__ == '__main__':
    main()
