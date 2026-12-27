"""Build the citywide street-tree and street-line snapshot from pinned NYC files."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import date, datetime, timezone
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import Struct
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from shapely.geometry import Point, mapping, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / 'scripts/street-trees-inputs.json'
SCALE = 10_000_000
CELL = 50_000
EPOCH = date(2000, 1, 1)
UINT32 = Struct('<I')
POINT = re.compile(r'POINT\s*\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)')
PORTAL = 'https://data.cityofnewyork.us/d/'
SOURCES = {
    'trees': PORTAL + 'hn5i-inap', 'spaces': PORTAL + '82zj-84is',
    'boroughs': PORTAL + 'gthc-hcne', 'centerline': PORTAL + 'inkn-q76z',
    'stewardship': 'https://www.beta.nyc/featured-tools/district-33-street-tree-stewardship/',
    'terms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
}


def ensure(condition, message):
    if not condition:
        raise ValueError(message)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temporary.write(data)
    Path(temporary.name).replace(path)
    path.chmod(0o644)


def read_inputs(lock, cache, download):
    groups = defaultdict(list)
    for item in lock['inputs']:
        path = cache / item['path']
        if not path.exists() and download:
            with urlopen(item['url'], timeout=120) as response:
                data = response.read()
            ensure(sha256(data).hexdigest() == item['sha256'], f'Upstream bytes changed for {path.name}')
            write(path, data)
        ensure(path.is_file(), f'Missing {path}. Restore the pinned file or try --download.')
        ensure(sha256(path.read_bytes()).hexdigest() == item['sha256'], f'Unexpected SHA-256 for {path}')
        groups[item['group']].append(path)
    return groups


def csv_rows(paths, expected):
    previous = 0
    count = 0
    for path in sorted(paths):
        with path.open(newline='', encoding='utf-8') as source:
            for row in csv.DictReader(source):
                identifier = int(row['objectid'])
                ensure(previous < identifier, f'Duplicate or unordered record {identifier} in {path}')
                previous = identifier
                count += 1
                yield row
    ensure(count == expected, f'Expected {expected} source rows, got {count}')


def guid(value):
    return value.strip().replace('{', '').replace('}', '').lower()


def build_spaces(files, count):
    by_id = {}
    for row in csv_rows(files, count):
        key = guid(row['globalid'])
        if not key:
            continue
        status = row['psstatus']
        code = {'Populated': 1, 'Empty': 2}.get(status, 3) if row['pssite'] == 'Street' else 0
        by_id[key] = -1 if key in by_id else code
    return by_id


def borough_shapes(path):
    features = json.loads(path.read_text())['features']
    boroughs = [(f['properties']['boroname'], shape(f['geometry'])) for f in features]
    ensure(len(boroughs) == 5 and all(geometry.is_valid for _, geometry in boroughs), 'Unexpected borough polygons')
    return sorted(boroughs)


def locate_boroughs(boroughs):
    exact = [(name, prep(geometry)) for name, geometry in boroughs]
    # Allow roughly 50 to 67 meters near the shoreline for Parks points on piers or mapped near a city edge.
    shoreline = [(name, prep(geometry.buffer(.0006))) for name, geometry in boroughs]

    def locate(point):
        for boundaries in (exact, shoreline):
            for name, coverage in boundaries:
                if coverage.covers(point):
                    return name
        return None

    return locate


def day_number(value, space_day, tree_day):
    day = value[:10]
    if day and space_day < day <= tree_day:
        return (date.fromisoformat(day) - EPOCH).days
    return 0


def build_trees(files, spaces, boroughs, lock):
    locate = locate_boroughs(boroughs)
    dates = lock['updatedAt']
    species, conditions = {}, {}
    occupied = {}
    ambiguous = set()
    counts = Counter()
    for row in csv_rows(files, lock['sourceRows']['trees']):
        key = guid(row['plantingspaceglobalid'])
        code = spaces.get(key, -1)
        if code == -1:
            counts['missingOrAmbiguousSpace'] += 1
            continue
        if code == 0:
            counts['nonStreetSpace'] += 1
            continue
        day = day_number(row['planteddate'], dates['spaces'][:10], dates['trees'][:10]) if code == 2 else 0
        if code != 1 and not day:
            counts['otherStreetSpaceStatus'] += 1
            continue
        location = POINT.fullmatch(row['location'])
        if not location:
            counts['invalidOrOutsidePoint'] += 1
            continue
        lon, lat = map(float, location.groups())
        borough = locate(Point(lon, lat))
        if not borough:
            counts['invalidOrOutsidePoint'] += 1
            continue
        if key in occupied or key in ambiguous:
            counts['ambiguousOccupancy'] += 1 + int(key in occupied)
            occupied.pop(key, None)
            ambiguous.add(key)
            continue
        name = row['genusspecies'].strip() or 'Unknown species'
        condition = row['tpcondition'].strip() or 'Unknown'
        occupied[key] = (round(lon * SCALE), round(lat * SCALE), int(row['objectid']),
                         species.setdefault(name, len(species)), conditions.setdefault(condition, len(conditions)), day, borough)

    cells, borough_counts = defaultdict(list), {}
    for lon, lat, identifier, name, condition, day, borough in occupied.values():
        x, y = lon // CELL, lat // CELL
        cells[x, y].append((identifier, lon - x * CELL, lat - y * CELL, name, condition, day))
        category = 'newer' if day else 'confirmed'
        counts[category] += 1
        borough_counts.setdefault(borough, Counter())[category] += 1
    ensure(len(borough_counts) == 5 and sum(counts.values()) == lock['sourceRows']['trees'], 'Tree export did not reconcile')
    return list(species), list(conditions), cells, counts, borough_counts


def line_parts(geometry):
    if geometry.geom_type == 'LineString' and not geometry.is_empty:
        yield geometry
    elif geometry.geom_type in ('MultiLineString', 'GeometryCollection'):
        for part in geometry.geoms:
            yield from line_parts(part)


def build_streets(files):
    streets, names = [], {}
    for path in sorted(files):
        for row in json.loads(path.read_text()):
            name = row.get('stname_label') or row.get('full_street_name')
            if not name or name == 'UNNAMED' or not row.get('the_geom'):
                continue
            if row['rw_type'] not in ('1', '2', '3', '4') and int(row.get('streetwidth') or 0) < 46:
                continue
            for line in line_parts(shape(row['the_geom'])):
                coordinates = [round(axis * 100_000) for point in line.simplify(.000015).coords for axis in point]
                streets.append([names.setdefault(name.title(), len(names)), *coordinates])
    ensure(streets, 'Missing NYC Centerline data')
    return list(names), streets


def display_polygons(boroughs):
    polygons = []
    for _, geometry in boroughs:
        simplified = mapping(geometry.simplify(.000055, preserve_topology=True))
        parts = [simplified['coordinates']] if simplified['type'] == 'Polygon' else simplified['coordinates']
        polygons.extend([[[round(axis, 6) for axis in point] for point in ring] for ring in part] for part in parts)
    return polygons


def unsigned(data, value):
    while value >= 128:
        data.append((value & 127) | 128)
        value >>= 7
    data.append(value)


def signed(data, value):
    unsigned(data, 2 * abs(value) - (value < 0))


def pack_streets(streets):
    data = bytearray()
    previous_x = previous_y = 0
    for name, x, y, *rest in streets:
        unsigned(data, name)
        unsigned(data, len(rest) // 2)
        signed(data, x - previous_x)
        signed(data, y - previous_y)
        previous_x, previous_y = x, y
        for next_x, next_y in zip(rest[::2], rest[1::2]):
            signed(data, next_x - x)
            signed(data, next_y - y)
            x, y = next_x, next_y
    return data


def pack_cells(cells):
    data, directory = bytearray(), []
    days = sorted({row[5] for rows in cells.values() for row in rows})
    day_index = {day: index for index, day in enumerate(days)}
    ensure(len(days) <= 256, 'Too many distinct planting dates for the street-tree format')
    for (x, y), rows in sorted(cells.items()):
        start = len(data)
        ids, xs, ys, species = bytearray(), bytearray(), bytearray(), bytearray()
        conditions, planted = bytearray(), bytearray()
        last_id = last_x = last_y = 0
        # Sorting by Parks ID keeps the gaps small. The UI still orders by distance.
        for identifier, local_x, local_y, name, condition, day in sorted(rows):
            unsigned(ids, identifier - last_id)
            signed(xs, local_x - last_x)
            signed(ys, local_y - last_y)
            unsigned(species, name)
            conditions.append(condition)
            planted.append(day_index[day])
            last_id, last_x, last_y = identifier, local_x, local_y
        for column in (ids, xs, ys, species, conditions, planted):
            data.extend(column)
        directory.append([x, y, len(rows), len(data) - start])
    return data, directory, days


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/street-trees')
    parser.add_argument('--download', action='store_true', help='Restore missing inputs when upstream bytes still match the pins')
    args = parser.parse_args()
    lock = json.loads(LOCK.read_bytes())
    inputs = read_inputs(lock, args.cache, args.download)
    boroughs = borough_shapes(inputs['boroughs'][0])
    spaces = build_spaces(inputs['spaces'], lock['sourceRows']['spaces'])
    species, conditions, cells, counts, borough_counts = build_trees(inputs['trees'], spaces, boroughs, lock)
    del spaces
    names, streets = build_streets(inputs['centerline'])
    packed, directory, days = pack_cells(cells)
    street_bytes = pack_streets(streets)
    header = json.dumps({
        'species': species, 'conditions': conditions, 'streetNames': names,
        'streetCount': len(streets), 'streetBytes': len(street_bytes), 'days': days,
        'land': display_polygons(boroughs),
        'cells': directory,
    }, ensure_ascii=False, separators=(',', ':')).encode()
    raw = b'NYT3' + UINT32.pack(len(header)) + header + street_bytes + packed
    decoded_digest = sha256(raw).hexdigest()
    version = decoded_digest[:16]
    filename = f'trees-{version}.bin.gz'
    content = gzip.compress(raw, compresslevel=9, mtime=0)
    provenance = {
        'schema': 3, 'version': version, 'file': filename, 'bytes': len(content), 'uncompressedBytes': len(raw),
        'sha256': sha256(content).hexdigest(), 'decodedSha256': decoded_digest, 'auditedOn': lock['auditedOn'],
        'treeUpdatedAt': lock['updatedAt']['trees'], 'spaceUpdatedAt': lock['updatedAt']['spaces'],
        'centerlineUpdatedAt': lock['updatedAt']['centerline'], 'boundaryRevision': lock['boundaryRevision'],
        'sources': SOURCES, 'sourceRows': lock['sourceRows'], 'counts': dict(counts), 'byBorough': borough_counts,
        'credits': ['NYC Parks Forestry Management System', 'NYC Department of City Planning', 'NYC Centerline',
                    'BetaNYC and Council District 33 Street Tree Stewardship Map'],
        'method': [
            'The Tree Points source query selects Full records with a condition other than Dead, including unknown condition.',
            'A confirmed record matches exactly one Populated Street planting space by GUID. Only Tree Point coordinates determine distance.',
            'Newer plantings match one Empty Street planting space and have a planting date after the Planting Spaces refresh.',
            'Other status disagreements, duplicate eligible trees at one planting space, and unusable coordinates are excluded.',
            'Coordinates use the five 26c shoreline boroughs with a small shoreline tolerance for piers and nearby points.',
            'Background lines use named NYC Centerline streets. Every browser downloads the same compressed citywide file.',
        ],
        'inputsLock': 'https://github.com/rohanramnarain/AskNowNYC/blob/main/scripts/street-trees-inputs.json',
    }
    write(args.output / filename, content)
    write(args.output / 'PROVENANCE.json', (json.dumps(provenance, indent=2) + '\n').encode())
    print(f'{filename} · {len(content):,} bytes · {counts["confirmed"]:,} confirmed · {counts["newer"]:,} newer plantings')


if __name__ == '__main__':
    main()
