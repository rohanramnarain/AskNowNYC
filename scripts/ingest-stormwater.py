"""Pack the audited City Planning export of DEP's current-sea-level stormwater scenario."""
import argparse
from hashlib import sha256
import gzip
import json
from math import ceil, floor
from pathlib import Path
from urllib.request import urlopen

import geopandas as gpd

SOURCE = 'https://nyc3.digitaloceanspaces.com/ceqr-data-hub/latest/dep_stormwater_moderate_current.shp.zip'
SOURCE_HASH = 'fe3c633f1a9886681a92b2dc9eb527bff5b7c8166eb14f6262611ef5c723a771'
CITY_DATA = 'https://data.cityofnewyork.us/d/9i7c-xyvv'
CITY_MAP = 'https://experience.arcgis.com/experience/6f5482ced986448a8ba86a0e9bb8ad88/'
LOOKUP_SCALE = 1_000_000_000
DISPLAY_SCALE = 10_000_000


def encode(data):
    return json.dumps(data, separators=(',', ':')).encode()


def pack_ring(ring, scale, rounded=True):
    packed = []
    prev_x, prev_y = 0, 0
    for lon, lat in ring.coords:
        x, y = lon * scale, lat * scale
        if rounded:
            x, y = round(x), round(y)
        if packed and (x, y) == (prev_x, prev_y):
            continue
        packed.extend((x - prev_x, y - prev_y))
        prev_x, prev_y = x, y
    if len(packed) < 8:
        if rounded:
            return pack_ring(ring, scale, rounded=False)
        raise ValueError('Unexpected degenerate source ring.')
    return packed


def pack_polygons(data, scale):
    records = []
    for row in data.to_crs(4326).itertuples():
        for polygon in row.geometry.geoms:
            west, south, east, north = polygon.bounds
            bounds = [floor(west * scale), floor(south * scale), ceil(east * scale), ceil(north * scale)]
            records.append([int(row.flooding_c), bounds,
                            [pack_ring(ring, scale) for ring in (polygon.exterior, *polygon.interiors)]])
    return records


def build(source, output):
    digest = sha256(source.read_bytes()).hexdigest()
    if digest != SOURCE_HASH:
        raise ValueError(f'City Planning export changed. Audit this revision before using it ({digest}).')
    data = gpd.read_file(source).sort_values('flooding_c')
    if data.crs.to_epsg() != 2263 or data.flooding_c.tolist() != [1, 2] \
            or not data.geom_type.eq('MultiPolygon').all() or not data.is_valid.all():
        raise ValueError('Unexpected stormwater geometry or categories.')
    lookup = pack_polygons(data, LOOKUP_SCALE)
    # Three US survey feet in the source projection. Keep the lookup rings unsimplified.
    display = pack_polygons(data.set_geometry(data.simplify(3, preserve_topology=True)), DISPLAY_SCALE)
    body = gzip.compress(encode({'schema': 1, 'lookupScale': LOOKUP_SCALE, 'displayScale': DISPLAY_SCALE, 'lookup': lookup, 'display': display}), mtime=0)
    checksum = sha256(body).hexdigest()
    filename = f'flood-{checksum[:16]}.json.gz'
    provenance = {
        'schema': 1,
        'version': checksum[:16],
        'file': filename,
        'sha256': checksum,
        'bytes': len(body),
        'counts': {'lookup': len(lookup), 'display': len(display)},
        'scenario': {'rainfallInchesPerHour': 2.13, 'seaLevels': 'Current', 'depthBands': {
            '1': '4 inches to under 1 foot',
            '2': '1 foot or more',
        }},
        'source': {'publisher': 'NYC Department of Environmental Protection', 'attribution': 'Arcadis',
                   'dataset': CITY_DATA, 'download': SOURCE, 'sha256': SOURCE_HASH, 'cityPlanningVersion': '2025-04-22',
                   'cityPlanningCatalog': 'https://nycplanning.github.io/ceqr-data-hub/pages/datasets.html',
                   'cityCatalogUpdatedAt': '2024-10-17', 'cityMap': CITY_MAP,
                   'attributionSource': 'https://services2.arcgis.com/IsDCghZ73NgoYoz5/ArcGIS/rest/services/Moderate_Current_Sea_Levels/FeatureServer/0'},
        'terms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
        'limitations': 'Informational model of rainfall ponding. It excludes actual conditions, coastal flooding, '
                       'property-specific factors, exact depths, and areas outside the published model. '
                       'The source export contains the two depth bands and omits the viewer’s analysis mask.',
        'transformations': 'Reprojected EPSG:2263 to EPSG:4326. Full unsimplified lookup rings '
                           'use 9 decimal places. Display rings use topology-preserving simplification '
                           'at 3 US survey feet in the source projection and 7 decimal places. '
                           'Rings too small to round are retained at full precision.',
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(body)
    (output / 'PROVENANCE.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(f'Published {len(lookup):,} stormwater polygons in {len(body):,} gzip bytes')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('.cache/stormwater/b11.1/ceqr.zip'))
    parser.add_argument('--output', type=Path, default=Path('public/stormwater'))
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    if args.refresh:
        with urlopen(SOURCE, timeout=90) as response:
            body = response.read()
        if sha256(body).hexdigest() != SOURCE_HASH:
            raise ValueError('City Planning export changed. Audit the new geometry before replacing the cache.')
        args.source.parent.mkdir(parents=True, exist_ok=True)
        args.source.write_bytes(body)
    build(args.source, args.output)


if __name__ == '__main__':
    main()
