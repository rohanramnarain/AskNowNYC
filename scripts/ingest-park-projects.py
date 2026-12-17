"""Rebuild the citywide Parks project snapshot from the audited NYC Open Data captures."""
import argparse
from collections import Counter, defaultdict
from datetime import date
import gzip
from hashlib import sha256
import json
from pathlib import Path
from urllib.parse import urlencode

from shapely import make_valid
from shapely.geometry import Point, shape

OUTPUT = Path(__file__).resolve().parents[1] / 'public/park-projects'
PORTAL = 'https://data.cityofnewyork.us'
PROJECT_DATASET = f'{PORTAL}/d/4hcv-tc5r'
PARK_DATASET = f'{PORTAL}/d/enfh-gkve'
BOROUGH_DATASET = f'{PORTAL}/d/gthc-hcne'
PROJECT_URL = f'{PORTAL}/resource/4hcv-tc5r.json?' + urlencode({'$limit': 10000, '$order': ':id'})
PARK_URL = f'{PORTAL}/resource/enfh-gkve.json?' + urlencode({
    '$select': 'gispropnum,signname,name311,borough,retired', '$order': ':id', '$limit': 10000,
})
BOROUGH_URL = f'{PORTAL}/resource/gthc-hcne.geojson?$limit=10'
SOURCE_SHA = '5eee43480168c7b9ff54cce503e12626832281a3da7e235d03cf52d46c466fe3'
PARK_SHA = 'c759d0d9b6d9a9a2199998fd11fc7d56084b8a543e613ebf922298a177db98e2'
BOROUGH_SHA = 'be770a4463b68c2bacc0b0443380fe77936be0fb9c1835b5e9de53ff21effc34'
SOURCE_UPDATED = '2026-12-17T14:00:54+00:00'
BOROUGHS = ('Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island')
PARK_CODE = dict(zip('MXBQR', BOROUGHS, strict=True))
PROJECT_FIELDS = ('fmsid', 'title', 'currentphase', 'lastupdated', 'constructionadjustedcompletion',
                  'constructionprojectedcom', 'constructionactualcompletion', 'constructionpercentcomplete')
PHASES = {'proposed', 'plan', 'design', 'procurement', 'design-procurement', 'construction', 'completed', 'canceled'}


def pinned_json(path, expected):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError(f'Capture checksum does not match the audited source: {path}')
    return json.loads(data)


def readable_park_names(properties):
    names = defaultdict(set)
    for row in properties:
        name = (row.get('signname') or row.get('name311') or '').strip()
        borough = PARK_CODE.get(row['borough'])
        if not row.get('retired') and name and borough:
            names[row['gispropnum'], borough].add(name)
    return {key: next(iter(choices)) for key, choices in names.items() if len(choices) == 1}


def snapshot(rows, borough_features, properties):
    boundaries = {feature['properties']['boroname']: make_valid(shape(feature['geometry']))
                  for feature in borough_features}
    if set(boundaries) != set(BOROUGHS):
        raise ValueError('Expected five borough boundary geometries.')
    names = readable_park_names(properties)
    project_values, project_sites = {}, defaultdict(list)
    exclusions, coverage = Counter(), Counter()
    matched_names = 0

    for row in rows:
        tracker_id = int(row['trackerid'])
        values = tuple(row.get(key) for key in PROJECT_FIELDS)
        if project_values.setdefault(tracker_id, values) != values:
            raise ValueError(f'Project {tracker_id} has conflicting source records.')
        lon, lat = float(row['longitude']), float(row['latitude'])
        if lon == lat == 0:
            exclusions['zeroCoordinate'] += 1
            continue
        point = Point(lon, lat)
        matches = [borough for borough, boundary in boundaries.items() if boundary.covers(point)]
        if len(matches) != 1:
            exclusions['outsideOneBorough'] += 1
            continue
        borough, = matches
        reported_borough = row.get('borough')
        if reported_borough in boundaries and reported_borough != borough:
            exclusions['reportedBoroughConflict'] += 1
            continue
        park_id = row.get('parkid')
        if park_id and park_id[1:4].isdecimal() and PARK_CODE.get(park_id[0], borough) != borough:
            exclusions['parkIdBoroughConflict'] += 1
            continue
        name = names.get((park_id, borough))
        matched_names += int(name is not None)
        coverage[borough] += 1
        project_sites[tracker_id].append([park_id, row.get('name'), BOROUGHS.index(borough)+1,
                                         round(lon*1e6), round(lat*1e6), name])

    def calendar_day(value):
        return date.fromisoformat(value[:10]).isoformat() if value else None

    projects = []
    for tracker_id, sites in sorted(project_sites.items()):
        fms, title, phase, updated, adjusted, original, completed, progress = project_values[tracker_id]
        if phase not in PHASES or not title or not updated:
            raise ValueError(f'Incomplete project record {tracker_id}.')
        forecast = 'adjusted' if adjusted else 'original' if original else None
        sites.sort(key=lambda site: (str(site[0]), str(site[1]), *site[2:5]))
        projects.append([tracker_id, fms, title, phase, calendar_day(updated), calendar_day(adjusted or original),
                         forecast, calendar_day(completed), float(progress) if phase == 'construction' else None, sites])
    site_count = sum(coverage.values())
    if (len(projects), site_count) != (2006, 2507) or len(coverage) != 5:
        raise ValueError('The project or site count changed from the audited capture.')
    data = {
        'schema': 1, 'published': SOURCE_UPDATED, 'capturedOn': '2026-12-17', 'source': PROJECT_DATASET,
        'boroughs': BOROUGHS,
        'projectColumns': ['trackerId', 'fmsId', 'title', 'phase', 'lastUpdated', 'constructionForecast',
                           'forecastKind', 'constructionCompleted', 'constructionProgress', 'sites'],
        'siteColumns': ['parkId', 'sourceLocation', 'boroughCode', 'longitudeE6', 'latitudeE6', 'parkName'],
        'projects': projects,
    }
    raw = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()
    compressed = gzip.compress(raw, compresslevel=9, mtime=0)
    digest = sha256(compressed).hexdigest()
    asset = f'projects-{digest[:16]}.json.gz'
    manifest = {
        'schema': 1, 'asset': asset, 'sha256': digest, 'bytes': len(compressed), 'jsonBytes': len(raw),
        'sourceUpdated': SOURCE_UPDATED, 'projectRowsUpdated': '2026-12-15', 'capturedOn': '2026-12-17',
        'counts': {'projects': len(projects), 'sites': site_count, 'namedSites': matched_names,
                   'sourceRows': len(rows), 'sourceProjects': len(project_values), 'sitesByBorough': dict(sorted(coverage.items()))},
        'excluded': dict(sorted(exclusions.items())),
        'sources': {
            'projects': {'publisher': 'NYC Parks', 'url': PROJECT_DATASET, 'export': PROJECT_URL, 'sha256': SOURCE_SHA},
            'siteNames': {'publisher': 'NYC Parks', 'url': PARK_DATASET, 'export': PARK_URL, 'sha256': PARK_SHA,
                          'sourceUpdated': '2026-11-25T14:08:56+00:00'},
            'boroughs': {'publisher': 'NYC Department of City Planning', 'url': BOROUGH_DATASET,
                         'export': BOROUGH_URL, 'sha256': BOROUGH_SHA},
            'terms': 'https://www.nyc.gov/main/terms-of-use',
            'openDataPolicies': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
            'dictionary': 'https://www.nycgovparks.org/bigapps/desc/DPR_CapitalProjectTracker_001.txt',
        },
        'coverage': 'Mapped NYC Parks project sites in all five boroughs. Points with unresolved locations are outside this snapshot.',
        'transform': 'Group by TrackerID. Keep verified on-land site coordinates and use exact nonretired park ID and borough matches for site names. Keep factual phase and date fields and omit staff names, narrative descriptions, and imagery.',
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / asset).write_bytes(compressed)
    (OUTPUT / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{asset}: {len(projects):,} projects, {site_count:,} sites, {matched_names:,} named sites, {len(compressed):,} bytes gzip')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tracker', type=Path, required=True, help='Pinned NYC Parks tracker JSON')
    parser.add_argument('--boroughs', type=Path, required=True, help='Pinned DCP borough boundaries GeoJSON')
    parser.add_argument('--park-names', type=Path, required=True, help='Pinned NYC Parks property names JSON')
    args = parser.parse_args()
    snapshot(pinned_json(args.tracker, SOURCE_SHA), pinned_json(args.boroughs, BOROUGH_SHA)['features'],
             pinned_json(args.park_names, PARK_SHA))
