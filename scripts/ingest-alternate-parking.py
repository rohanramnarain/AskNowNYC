"""Build the parking calendar and a conservative LION join from the B28.1 captures."""

import argparse
from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re

from pyogrio.raw import read
from pyproj import Transformer
from shapely import from_wkb, line_merge


ROOT = Path(__file__).resolve().parents[1]
DATE = '2026-12-19'
CALENDAR = 'https://www.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml'
SIGN_SOURCE = 'https://data.cityofnewyork.us/d/nfid-uabd'
SIGN_MAP = 'https://a841-dotweb01.nyc.gov/arcgis/rest/services/GAZETTEER/Parking_Regulation_Active/MapServer/0'
WORK_ORDERS = 'https://data.cityofnewyork.us/d/qt6m-xctn'
LION_SOURCE = 'https://data.cityofnewyork.us/d/2v4z-66xt'
BOROUGHS = {1: 'Manhattan', 2: 'Bronx', 3: 'Brooklyn', 4: 'Queens', 5: 'Staten Island'}
ALIASES = dict(zip('AV AVENUE STREET ROAD BOULEVARD PLACE DRIVE LANE COURT TERRACE CIRCLE SQUARE HIGHWAY PARKWAY EXPRESSWAY NORTH SOUTH EAST WEST'.split(),
                   'AVE AVE ST RD BLVD PL DR LN CT TER CIR SQ HWY PKWY EXPY N S E W'.split(), strict=True))
WGS = Transformer.from_crs(2263, 4326, always_xy=True)
SCALE = 1_000_000


def verified(path, expected):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError(f'Input does not match the B28.1 capture: {path}')
    return data


def street(name):
    words = re.sub(r'[^A-Z0-9]+', ' ', name.upper()).split()
    return ' '.join(ALIASES.get(word, word) if i == len(words)-1 or word in ('NORTH', 'SOUTH', 'EAST', 'WEST')
                    or i == 0 and word in ('AV', 'AVENUE') else re.sub(r'^(\d+)(?:ST|ND|RD|TH)$', r'\1', word)
                    for i, word in enumerate(words))


def lion(path, wanted):
    meta, _, geometries, fields = read(f'/vsizip/{path.resolve()}/lion/lion.gdb', layer='lion', columns=[
        'Street', 'SAFStreetName', 'SegmentID', 'FeatureTyp', 'SegmentTyp', 'NodeIDFrom', 'NodeIDTo', 'LBoro', 'RBoro',
    ])
    field = dict(zip(meta['fields'], fields, strict=True))
    intersections = defaultdict(set)
    segments = defaultdict(list)
    for i, wkb in enumerate(geometries):
        if wkb is None or field['FeatureTyp'][i] not in ('0', 'C'):
            continue
        start, end = field['NodeIDFrom'][i], field['NodeIDTo'][i]
        if not start or not end or start == end:
            continue
        names = {street(text) for column in ('Street', 'SAFStreetName') if (text := field[column][i])}
        intersections[start].update(names)
        intersections[end].update(names)
        keys = {(BOROUGHS[boro], name) for boro in (field['LBoro'][i], field['RBoro'][i]) if boro in BOROUGHS
                for name in names} & wanted
        if not keys:
            continue
        line = line_merge(from_wkb(wkb))
        if line.geom_type != 'LineString' or line.length < 10:
            continue
        points = [int(round(value * SCALE)) for point in line.simplify(2).coords for value in WGS.transform(*point)]
        for key in keys:
            segments[key].append((field['SegmentID'][i], start, end, field['SegmentTyp'][i], points))
    return intersections, segments


def build_blocks(signs, archive):
    faces = defaultdict(dict)
    for boro, name, roadbed, start, start_suffix, end, end_suffix, side, rows in signs['curbs']:
        label, a, b = (signs['streets'][i] for i in (name, start, end))
        endpoints = sorted(((street(a), start_suffix), (street(b), end_suffix)))
        key = signs['boroughs'][boro], street(label), roadbed, *endpoints
        # Keep each sign design with the official order IDs that support its wording.
        designs = defaultdict(set)
        for row in rows:
            designs[row[2]].add(row[1])
        if side in faces[key]:
            raise ValueError(f'Two distinct DOT curb records normalize to the same key: {key}, {side}')
        faces[key][side] = [[i, sorted(orders)] for i, orders in sorted(designs.items())]

    wanted = {(boro, name) for boro, name, *_ in faces}
    nodes, segments = lion(archive, wanted)
    # A street-name match alone is insufficient. Both named cross streets must
    # meet the same unique regular LION segment, with no unresolved roadbed label.
    by_segment = defaultdict(list)
    explicitly_named = defaultdict(list)
    for key, sides in sorted(faces.items()):
        boro, name, roadbed, (a, sa), (b, sb) = key
        block = [a, b, roadbed, sa, sb, sides]
        group = boro, name
        explicitly_named[group].append(block)
        if roadbed or sa or sb or a == b:
            continue
        candidates = [id for id, start, end, kind, _ in segments[group] if kind == 'U'
                      and ((a in nodes[start] and b in nodes[end]) or (b in nodes[start] and a in nodes[end]))]
        if len(candidates) == 1:
            by_segment[group, candidates[0]].append(block)

    # Include unscheduled same-name segments so an address cannot jump over a
    # closer block that has no verified DOT match.
    data = defaultdict(dict)
    counts = Counter()
    for (boro, name), blocks in sorted(explicitly_named.items()):
        shapes = []
        for id, _, _, _, points in sorted(segments[boro, name]):
            matches = by_segment.get(((boro, name), id), [])
            index = blocks.index(matches[0]) if len(matches) == 1 else None
            if index is not None:
                counts[boro] += 1
            shapes.append([points, index])
        data[boro][name] = [shapes, blocks]
    return {'schema': 1, 'scale': SCALE, 'designs': signs['designs'], 'streets': data}, counts


def write_asset(folder, prefix, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    blob = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = sha256(blob).hexdigest()
    name = f'{prefix}-{digest[:16]}.json.gz'
    (folder / name).write_bytes(blob)
    return {'asset': name, 'bytes': len(blob), 'decodedBytes': len(raw), 'sha256': digest}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inputs', type=Path, default=ROOT / '.cache/b28', help='B28.1 pinned calendar and sign captures')
    parser.add_argument('--lion', type=Path, default=ROOT / '.cache/b15.2/lion.zip', help='Audited NYC Planning LION archive')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/alternate-parking')
    args = parser.parse_args()
    calendar_hash = 'dbca90e8c8cda6c065146c69a5ac2c2f92ad2b490e26d0dd145822f7e4b8b541'
    signs_hash = 'dbed7d0482acff6c28032cf763dcf6497deea7b4a57c2bda8035d9c177941035'
    lion_hash = '9fdf0803d840009d2e25c98b48e3ddb28aa29cb38b9dfd82fe7de8db3b3dac31'
    calendar = json.loads(verified(args.inputs / 'calendar-trial.json', calendar_hash))
    signs = json.loads(gzip.decompress(verified(args.inputs / 'sign-trial-citywide-with-text-only.json.gz', signs_hash)))
    verified(args.lion, lion_hash)
    signed, counts = build_blocks(signs, args.lion)
    pacific = signed['streets']['Brooklyn']['PACIFIC ST']
    assert any(index is not None and pacific[1][index][:2] == ['CLINTON ST', 'COURT ST'] for _, index in pacific[0])
    assert any(day == '2026-12-25' and name == 'Christmas Day' for day, name, _ in calendar['holidays'])
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = {
        'schema': 1, 'snapshotDate': DATE, 'signRowsUpdatedAt': '2026-12-19T11:02:16Z',
        'calendar': write_asset(args.output, 'calendar', calendar),
        'blocks': write_asset(args.output, 'blocks', signed),
        'verifiedSegmentsByBorough': dict(counts),
        'sources': [
            {'publisher': 'NYC DOT', 'url': CALENDAR, 'sha256OfAuditedProjection': calendar_hash},
            {'publisher': 'NYC DOT', 'url': SIGN_SOURCE, 'sha256OfAuditedProjection': signs_hash},
            {'publisher': 'NYC DOT', 'url': SIGN_MAP, 'use': 'Cross-check of the selected sign orders'},
            {'publisher': 'NYC DOT', 'url': WORK_ORDERS, 'use': 'Cross-check of current and historical orders'},
            {'publisher': 'NYC Planning', 'url': LION_SOURCE, 'sha256': lion_hash},
        ],
        'reuse': 'NYC Open Data and NYC.gov terms apply. Calendar dates and published sign wording are attributed to NYC DOT.',
        'coverage': 'Calendar covers scheduled 2026–27 suspensions. Sign evidence is limited to the audited current street-cleaning subset. Regular blocks join only on unique LION endpoints. Unmatched roadbeds retain text evidence for explicit block questions.'
    }
    (args.output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({key: manifest[key] for key in ('calendar', 'blocks', 'verifiedSegmentsByBorough')}))


if __name__ == '__main__':
    main()
