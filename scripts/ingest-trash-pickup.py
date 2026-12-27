"""Build the local DSNY schedule, collection map, and AddressPoint route index."""
import argparse
from collections import Counter, defaultdict
import csv
import gzip
from hashlib import sha256
import json
from math import cos, isfinite, pi
from pathlib import Path
import re
import subprocess
import unicodedata
from urllib.parse import urlencode

from pyogrio.raw import read
from pyproj import Transformer
from shapely import from_wkt

ROOT = Path(__file__).resolve().parents[1]
CITY_DATA = 'https://data.cityofnewyork.us'
FREQUENCIES_URL = f'{CITY_DATA}/resource/rv63-53db.geojson?$limit=2000&$order=objectid'
LION_URL = f'{CITY_DATA}/download/2v4z-66xt/application/zip'
CENTERLINE_FIELDS = ('objectid,physicalid,b5sc,boroughcode,borough_indicator,full_street_name,'
                     'l_low_hn,l_high_hn,r_low_hn,r_high_hn,l_zip,r_zip,lsubsect,rsubsect,sandist_ind,'
                     'continuous_parity_flag,twisted_parity_flag,collectionmethod,the_geom')
CENTERLINE_URL = f'{CITY_DATA}/resource/inkn-q76z.csv?' + urlencode({
    '$select': CENTERLINE_FIELDS, '$limit': 200000, '$order': 'objectid',
})
DIGESTS = {
    'frequencies': 'b3dcbb7b4ae1e112c087a73e32d830c35d6fa87055c1b7d6564822167c5c5b77',
    'centerline': '5047ec1ea8039dd5526be579b56245cc85225232d81ebe253f445f71575df91b',
    'lion': '9fdf0803d840009d2e25c98b48e3ddb28aa29cb38b9dfd82fe7de8db3b3dac31',
}
CHRISTMAS_URL = ('https://www.nyc.gov/site/dsny/news/26-054/'
                 'no-trash-composting-recycling-collection-christmas-day-friday-december-25-2026')
HOLIDAYS = [{
    'date': '2026-12-25', 'published': '2026-12-17',
    'setOut': '2026-12-25', 'collectionStarts': '2026-12-26', 'source': CHRISTMAS_URL,
}]
ABBREVIATIONS = dict(zip(
    ('ALLEY AVENUE BOULEVARD CIRCLE COURT DRIVE EXPRESSWAY HIGHWAY LANE PARKWAY PLACE PLAZA '
     'ROAD SQUARE STREET TERRACE EAST WEST NORTH SOUTH NORTHEAST NORTHWEST SOUTHEAST SOUTHWEST').split(),
    'ALY AVE BLVD CIR CT DR EXPY HWY LN PKWY PL PLZ RD SQ ST TER E W N S NE NW SE SW'.split(),
    strict=True,
))
ORDINALS = dict(zip('FIRST SECOND THIRD FOURTH FIFTH SIXTH SEVENTH EIGHTH NINTH TENTH ELEVENTH TWELFTH'.split(),
                    map(str, range(1, 13)), strict=True))
LION_FIELDS = ('PhysicalID', 'Street', 'XFrom', 'YFrom', 'XTo', 'YTo', 'LBoro', 'RBoro',
               'L_CD', 'R_CD', 'LSubSect', 'RSubSect', 'SanDistInd')


def verify(path, expected):
    with path.open('rb') as source:
        digest = sha256()
        for chunk in iter(lambda: source.read(1 << 20), b''):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise ValueError(f'Input differs from the audited capture: {path}')


def street_key(name):
    name = ''.join(c for c in unicodedata.normalize('NFKD', name.upper()) if not unicodedata.combining(c))
    words = re.sub(r'[^A-Z0-9 -]+', ' ', name.replace("'", '').replace('’', '')).split()
    normalized = []
    for i, word in enumerate(words):
        if i + 1 < len(words) and words[i + 1] in {'ST', 'STREET', 'AVE', 'AVENUE'}:
            word = ORDINALS.get(word, word)
        normalized.append(ABBREVIATIONS.get(word, re.sub(r'^(\d+)(?:ST|ND|RD|TH)$', r'\1', word)))
    return ' '.join(normalized)


HOUSE = re.compile(r'(?:(\d{1,3})-)?(\d{1,6})(?:[A-Z])?')


def house_key(value):
    match = HOUSE.fullmatch(value.strip())
    if not match:
        return None
    block, number = match.groups()
    number = int(number)
    if block is not None and number > 99:
        return None
    return block is not None, int(block or 0) * 100 + number


def lion_index(archive):
    records = defaultdict(set)
    path = f'/vsizip/{archive.resolve()}/lion/lion.gdb'
    metadata, _, _, fields = read(path, layer='lion', columns=LION_FIELDS, read_geometry=False)
    values = dict(zip(metadata['fields'], fields, strict=True))
    for physical, street, x1, y1, x2, y2, left_boro, right_boro, left_cd, right_cd, left, right, flag in zip(
            *(values[key] for key in LION_FIELDS), strict=True):
        if isfinite(physical) and physical > 0 and street and (left or right):
            records[int(physical), street_key(street)].add(
                (int(x1), int(y1), int(x2), int(y2), str(int(left_boro)) if isfinite(left_boro) else '',
                 str(int(right_boro)) if isfinite(right_boro) else '',
                 str(left_cd or '').strip(), str(right_cd or '').strip(), str(left or '').strip(),
                 str(right or '').strip(), str(flag or '').strip()))
    return records


def side_routes(records, direction, index, borough, codes):
    routes = defaultdict(set)
    for x1, y1, x2, y2, left_boro, right_boro, left_cd, right_cd, left, right, flag in records:
        dx, dy = x2 - x1, y2 - y1
        if not (dx or dy):
            continue
        forward = dx * direction[0] + dy * direction[1]
        if abs(forward) < 0.5 * ((dx*dx + dy*dy) * (direction[0]**2 + direction[1]**2))**0.5:
            continue
        side = index if forward > 0 else 1 - index
        assigned_borough = (left_boro, right_boro)[side] or borough
        if borough and assigned_borough != borough:
            continue
        sector = (left, right)[side]
        district_side = {'L': 0, 'R': 1}.get(flag, side)
        code = (left_cd, right_cd)[district_side] + sector
        if code in codes:
            routes[assigned_borough, code].add((x1, y1, x2, y2))
    return routes


def centerline_index(path, lion, codes):
    streets = defaultdict(list)
    counts = Counter()
    project = Transformer.from_crs(4326, 2263, always_xy=True)
    with path.open(newline='') as source:
        for row in csv.DictReader(source):
            counts['centerlineRows'] += 1
            physical = row['physicalid']
            borough = row['boroughcode']
            street = street_key(row['full_street_name'])
            records = lion.get((int(physical), street)) if physical and street else None
            ranges = [tuple(house_key(row[f'{side}_{end}_hn']) for end in ('low', 'high')) for side in ('l', 'r')]
            if not records or not row['the_geom'] or not any(all(interval) for interval in ranges):
                continue
            geometry = from_wkt(row['the_geom'])
            if geometry.is_empty or geometry.geom_type not in {'LineString', 'MultiLineString'}:
                continue
            parts = [geometry] if geometry.geom_type == 'LineString' else list(geometry.geoms)
            x1, y1 = project.transform(*parts[0].coords[0])
            x2, y2 = project.transform(*parts[-1].coords[-1])
            direction = (x2 - x1, y2 - y1)
            if direction == (0, 0):
                continue
            # CSCL ranges identify the blockface. Use LION's district-side indicator for routes that
            # serve both sides of a district line. Never infer a route from the address polygon.
            sides = [side_routes(records, direction, index, borough, codes) for index in range(2)]
            for index, side in enumerate(('l', 'r')):
                low, high = ranges[index]
                routes = sides[index]
                if not low or not high or low[0] != high[0] or not high[1] or not routes:
                    continue
                # An open lower bound can be bounded by the other side when the entire
                # physical street has one shared route and the other side has a complete range.
                if low[1] == 0:
                    other_low, other_high = ranges[1 - index]
                    if (len(routes) != 1 or routes.keys() != sides[1 - index].keys() or not other_low or not other_high
                            or not other_low[1] or other_low[0] != high[0] or other_high[0] != high[0]
                            or other_low[1] % 2 == high[1] % 2 or other_high[1] % 2 != other_low[1] % 2):
                        continue
                    low = (high[0], other_low[1] + 1)
                    high = (high[0], min(high[1], other_high[1] - 1))
                    if low[1] > high[1]:
                        continue
                if low[1] % 2 != high[1] % 2:
                    continue
                subsection = row[f'{side}subsect'].strip()
                if subsection and not any(code.endswith(subsection) for _, code in routes):
                    continue
                for (assigned_borough, code), segments in routes.items():
                    # For street names with an unassigned source borough, require a valid named side.
                    if assigned_borough not in '12345' or not assigned_borough:
                        continue
                    streets[assigned_borough, street].append((min(low[1], high[1]), max(low[1], high[1]),
                                                              low[0], low[1] % 2, row[f'{side}_zip'],
                                                              code, geometry.bounds, tuple(sorted(segments)) if len(routes) > 1 else ()))
                    counts['datedStreetSides'] += 1
    return {key: sorted(values) for key, values in streets.items()}, counts


def segment_distance_squared(x, y, segment):
    ax, ay, bx, by = segment
    vx, vy = bx - ax, by - ay
    fraction = min(1, max(0, ((x - ax) * vx + (y - ay) * vy) / (vx*vx + vy*vy)))
    return (x - ax - fraction * vx)**2 + (y - ay - fraction * vy)**2


def find_address_route(streets, borough, street, house, zip_code, lon, lat, project):
    key = house_key(house)
    if key is None:
        return None
    hyphenated, number = key
    routes = set()
    split_routes = {}
    # Check serviceable segments within about 150 m of the point. Within that distance
    # a competing route is ambiguous even if one of its candidates is closer.
    dy = 150 / 111195
    dx = dy / cos(lat * pi / 180)
    for low, high, hyphen, parity, zip_, code, (west, south, east, north), segments in streets.get((borough, street), ()):
        if low > number:
            break
        if number > high or hyphenated != hyphen or number % 2 != parity or zip_code and zip_ and zip_code != zip_:
            continue
        if not (west - dx <= lon <= east + dx and south - dy <= lat <= north + dy):
            continue
        if segments:
            split_routes.setdefault(code, set()).update(segments)
        else:
            routes.add(code)
    if split_routes:
        x, y = project.transform(lon, lat)
        distances = sorted((min(segment_distance_squared(x, y, s) for s in segments)**0.5, code)
                           for code, segments in split_routes.items())
        closest, _ = distances[0]
        if closest <= 492:
            # Physical IDs may aggregate different route segments. Keep both sides of a
            # close disagreement unresolved instead of assigning the nearer subsegment.
            routes.update(candidate for distance, candidate in distances if distance <= closest + 30)
    return next(iter(routes)) if len(routes) == 1 else None


def pack_ring(ring):
    origin_x = origin_y = 0
    offsets = []
    for lon, lat in ring:
        x, y = round(lon * 10**7), round(lat * 10**7)
        offsets.extend((x - origin_x, y - origin_y))
        origin_x, origin_y = x, y
    return offsets


def publish(output, stem, data):
    raw = json.dumps(data, separators=(',', ':'), allow_nan=False).encode()
    packed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = sha256(packed).hexdigest()
    name = f'{stem}-{digest[:16]}.json.gz'
    (output / name).write_bytes(packed)
    return dict(asset=name, sha256=digest, bytes=len(packed), jsonBytes=len(raw))


def build(frequencies, centerline, lion, address_manifest, output):
    inputs = {'frequencies': frequencies, 'centerline': centerline, 'lion': lion}
    for name, path in inputs.items():
        verify(path, DIGESTS[name])
    address_info = json.loads(address_manifest.read_text())
    address_file = address_manifest.parent / address_info['asset']
    verify(address_file, address_info['sha256'])

    features = sorted(json.loads(frequencies.read_bytes())['features'], key=lambda row: row['properties']['schedulecode'])
    codes = {row['properties']['schedulecode']: index for index, row in enumerate(features, 1)}
    if len(codes) != len(features) or {code[0] for code in codes} != set('12345'):
        raise ValueError('Missing or duplicate DSNY schedule codes')
    streets, counts = centerline_index(centerline, lion_index(lion), codes)

    groups = []
    project = Transformer.from_crs(4326, 2263, always_xy=True)
    by_borough = defaultdict(Counter)
    with subprocess.Popen(['node', ROOT / 'scripts/expand-addresses.mjs', address_manifest],
                          stdout=subprocess.PIPE, encoding='utf-8') as source:
        for line in source.stdout:
            parts = line.rstrip('\n').split('\t')
            if not parts[0]:
                _, name, borough = parts
                street = street_key(name)
                groups.append([])
                routes = groups[-1]
                continue
            house, zip_code, lon, lat = parts
            route = find_address_route(streets, borough, street, house, zip_code, float(lon), float(lat), project)
            routes.append(codes.get(route, 0))
            by_borough[borough]['addressRows'] += 1
            by_borough[borough]['matched'] += int(route is not None)

        if source.wait():
            raise ValueError('Address expansion failed.')

    if len(groups) != address_info['groups'] or sum(len(group) for group in groups) != address_info['count']:
        raise ValueError('The route rows do not align with the address manifest.')
    if not all(coverage['matched'] for coverage in by_borough.values()):
        raise ValueError('The street-side lookup has no matches in one or more boroughs.')

    output.mkdir(parents=True, exist_ok=True)
    schedule = publish(output, 'schedules', {
        'schema': 1, 'sourceDate': '2026-09-22', 'streetDate': '2026-12-13',
        'routes': [[p['schedulecode'], p['freq_refuse'], p['freq_recycling']] for row in features for p in [row['properties']]],
        'holidays': HOLIDAYS,
    })
    addresses = publish(output, 'routes', {'schema': 1, 'addressAsset': address_file.name, 'groups': groups})
    geometry = publish(output, 'areas', {
        'schema': 1, 'scale': 10**7, 'areas': [
            [[pack_ring(ring) for ring in polygon] for polygon in row['geometry']['coordinates']] for row in features
        ],
    })
    manifest = {
        'schema': 1, 'schedule': schedule, 'addresses': addresses, 'geometry': geometry,
        'capturedOn': '2026-12-17', 'scheduleDate': '2026-09-22',
        'sources': {
            'frequencies': {'publisher': 'NYC Department of Sanitation', 'url': f'{CITY_DATA}/d/rv63-53db', 'download': FREQUENCIES_URL, 'sha256': DIGESTS['frequencies']},
            'centerline': {'publisher': 'NYC Office of Technology and Innovation', 'url': f'{CITY_DATA}/d/inkn-q76z', 'download': CENTERLINE_URL, 'sha256': DIGESTS['centerline']},
            'lion': {'publisher': 'NYC Department of City Planning', 'edition': '26C', 'url': f'{CITY_DATA}/d/2v4z-66xt', 'download': LION_URL, 'sha256': DIGESTS['lion']},
            'addresses': {'asset': address_file.name, 'sha256': address_info['sha256'], 'url': '/addresses/manifest.json'},
            'temporaryChanges': CHRISTMAS_URL,
            'terms': 'https://www.nyc.gov/main/terms-of-use',
            'openDataPolicies': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
        },
        'counts': {**counts, 'areas': len(codes), 'addressGroups': len(groups), 'addressesByBoroughCode': by_borough},
        'transform': ('Match published CSCL house-number ranges, parity, street, borough and available ZIP to LION street sides. '
                      'On physical streets split across routes, compare LION subsegments and withhold close disagreements. '
                      'Join a single agreeing sanitation route to DSNY Frequencies. Zero marks unresolved rows. '
                      'Keep all vertices as delta-encoded WGS84 coordinates at seven decimal places for the map. '
                      'Include the dated DSNY Christmas Day notice separately from weekly schedules.'),
    }
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({'counts': manifest['counts'], 'schedule': schedule, 'addresses': addresses, 'geometry': geometry}, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frequencies', type=Path, required=True, help='Pinned DSNY Frequencies GeoJSON')
    parser.add_argument('--centerline', type=Path, required=True, help='Pinned NYC Centerline CSV')
    parser.add_argument('--lion', type=Path, required=True, help='Pinned City Planning LION 26C archive')
    parser.add_argument('--address-manifest', type=Path, default=ROOT / 'public/addresses/manifest.json')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/trash-pickup')
    build(**vars(parser.parse_args()))
