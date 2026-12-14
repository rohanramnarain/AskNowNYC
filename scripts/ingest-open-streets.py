#!/usr/bin/env python3
"""Build the pinned Open Streets snapshot. Requires beautifulsoup4, pyogrio, pyproj and shapely."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from csv import DictReader
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata

from bs4 import BeautifulSoup
import pyogrio
from pyproj import Transformer
from shapely import from_wkb
from shapely.geometry import shape
from shapely.ops import transform, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
CAPTURE = '2026-12-14'
DOT = 'https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml'
VERIFICATION = 'https://services.arcgis.com/wmZOI9vyUBq1zTZx/arcgis/rest/services/Open_Streets_Program/FeatureServer/0'
LION = 'https://data.cityofnewyork.us/download/2v4z-66xt/application/zip'
SCHOOL_CALENDAR = 'https://www.schools.nyc.gov/calendar/2026-2027-school-year-calendar'
SCHOOL_DIRECTORY = 'https://data.cityofnewyork.us/d/3bkj-34v2'
SCHOOL_ROSTER = 'https://data.cityofnewyork.us/api/views/3bkj-34v2/files/56813139-9b9d-44fb-b81d-068553b7a9b7'
INPUTS = {
    'schedule.html': ('.cache/b15.1/schedule.html', 'fdf1a187cbed56f4998e72970de78d5f19a664a1a4a32d7e11c2f3f21f68b20b'),
    'dot-geojson.json': ('.cache/b15.1/dot-geojson.json', 'c63e9476e1a7a7e10bbe619cf4b95310c21dfdd2b96a3f290137bc8b7d806805'),
    'lion.zip': ('.cache/b15.2/lion.zip', '9fdf0803d840009d2e25c98b48e3ddb28aa29cb38b9dfd82fe7de8db3b3dac31'),
    'nycps-calendar.html': ('.cache/b15.3/nycps-calendar.html', 'e6cf357213b004e7eeadce8afd649ae05c80678c29fe8cac8e5d61187940d5f5'),
    'nycps-roster.csv': ('.cache/b15.3/nycps-roster.csv', '810a9cdba3a3df48f70370690175b7fed9b1544aca2685c32413f5c5754dc37a'),
}
DAY_NAMES = 'monday tuesday wednesday thursday friday saturday sunday'.split()
TIME = r'(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?'
WINDOW = re.compile(rf'{TIME}\s+to\s+{TIME}', re.I)
CLOSURES = {'Full Closure': 'full', 'Limited Local Access': 'limited', 'Full Closure: Schools': 'school'}
CITY = Transformer.from_crs(4326, 2263, always_xy=True)
WGS = Transformer.from_crs(2263, 4326, always_xy=True)


def load_input(name, folder):
    path, expected = INPUTS[name]
    file = folder / name if folder else ROOT / path
    with file.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != expected:
            raise ValueError(f'{file} does not match the pinned source capture')
    return file.resolve()


def normal(value):
    value = re.sub(r'\b(\d+)(?:st|nd|rd|th)\b', r'\1', value.casefold())
    return ' '.join(re.sub('[^a-z0-9 ]', ' ', value).split())


def corridor_key(borough, street, start, end):
    return normal(borough), normal(street), *sorted((normal(start), normal(end)))


def utc_date(stamp):
    return datetime.fromtimestamp(stamp / 1000, timezone.utc).date().isoformat()


def html_date(text):
    return datetime.strptime(text, '%B %d, %Y').date().isoformat()


def minutes(hour, minute, meridiem):
    return 60 * (int(hour) % 12 + (12 if meridiem.lower() == 'p' else 0)) + int(minute or 0)


def parse_days(text):
    named = [index for index, name in enumerate(DAY_NAMES) if re.search(rf'\b(?:{name}|{name[:3]})s?\b', text, re.I)]
    if named:
        return named
    return {'daily': list(range(7)), 'weekends': [5, 6], 'weekdays': list(range(5)),
            'school days': list(range(5))}.get(text.strip().lower(), [])


def schedule(parts, kind):
    days = []
    by_day = [[] for _ in DAY_NAMES]
    for line in parts:
        match = WINDOW.search(line)
        label = line[:match.start()].strip() if match else line
        if kind == 'school' and match and label.lower().startswith('school days '):
            days = parse_days('school days')
            label = label[len('school days '):]
        if kind != 'school' or not match:
            days = parse_days(label)
        if match:
            event = re.fullmatch(r'(Arrival|Recess|Dismissal) from', label, re.I) if kind == 'school' else None
            if not days or (kind == 'school' and not event) or line[match.end():].strip():
                raise ValueError(line)
            start, end = minutes(*match.groups()[:3]), minutes(*match.groups()[3:])
            for day in days:
                by_day[day].append([start, end + (1440 if end < start else 0), event[1] if event else None])
        elif not days:
            raise ValueError(line)
    return by_day


def school_key(name, borough):
    name = ''.join(letter for letter in unicodedata.normalize('NFKD', name) if not unicodedata.combining(letter))
    name = re.sub(r'^[A-Z]{2,}\s+(?:LAB\s*//\s*)', '', name, flags=re.I)
    name = re.sub(r'\b([pi])\.s\.?', r'\1s', name, flags=re.I)
    name = re.sub(r'\b0+(?=\d)', '', name)
    return normal(borough), normal(name)


def public_schools(path):
    by_name = defaultdict(set)
    with path.open(encoding='cp1252', newline='') as stream:
        for school in DictReader(stream):
            code = school['ATS System Code'].strip()
            if school['Managed By Name'] == 'DOE' and re.fullmatch(r'\d{2}[KMQXR]\d{3}', code):
                by_name[school_key(school['Location Name'], school['Borough'])].add(code)
    return {key: next(iter(codes)) for key, codes in by_name.items() if len(codes) == 1}


def public_school_calendar(html):
    soup = BeautifulSoup(html, 'html.parser')
    table = next(table for table in soup.find_all('table') if 'First day of school' in table.get_text())
    suspended = []
    for row in table.find_all('tr'):
        cells = [' '.join(cell.get_text(' ', strip=True).split()) for cell in row.find_all('td')]
        if len(cells) != 3:
            continue
        dates, _, event = cells
        label, _, condition = event.partition(',')
        if not (condition.strip() == 'schools closed' or event.startswith('Election Day, school will be in session remotely for all students')
                or event.endswith('students do not attend school')):
            continue
        days = re.split(r'\s*[–—]\s*', dates)
        normalized = []
        for value in days:
            month = datetime.strptime(value.split()[0], '%B').month
            year = 2026 if month >= 9 else 2027
            normalized.append(html_date(f'{value}, {year}'))
        suspended.append([normalized[0], normalized[-1], label.split(';')[0]])
    if len(suspended) != 14:
        raise ValueError('Unexpected NYC Public Schools calendar dates')
    return suspended


def dot_listings(html, geojson, schools):
    applications = defaultdict(list)
    for feature in geojson['features']:
        applications[feature['properties']['appID']].append(feature)
    indexed = {}
    for app, features in applications.items():
        q = features[0]['properties']
        key = (*corridor_key(q['boroughName'], q['apprOnStreet'], q['apprFromStreet'], q['apprToStreet']),
               utc_date(q['apprStartDate']), utc_date(q['apprEndDate']))
        if key in indexed:
            raise ValueError(f'Ambiguous approval for {key}')
        indexed[key] = app, unary_union([transform(CITY.transform, shape(f['geometry'])) for f in features])

    soup = BeautifulSoup(html, 'html.parser')
    listings = []
    issues = []
    for heading in soup.find_all('h3'):
        if 'Open Streets Locations:' not in heading.get_text():
            continue
        borough = heading.get_text(strip=True).split(' Open Streets')[0]
        for row in heading.find_next('table').find_all('tr')[1:]:
            street, start, end, hours, operator = row.find_all('td')
            street, start, end, operator = [' '.join(cell.get_text(' ', strip=True).split()) for cell in (street, start, end, operator)]
            dates = re.search(r'\(([A-Za-z]+ \d+, \d{4}) to ([A-Za-z]+ \d+, \d{4})\)$', operator)
            since, until = map(html_date, dates.groups())
            app, reference = indexed.pop((*corridor_key(borough, street, start, end), since, until))
            label, *parts = (' '.join(line.split()) for line in hours.get_text('|', strip=True).split('|'))
            kind = CLOSURES[label]
            try:
                hours_by_day = schedule(parts, kind)
            except ValueError:
                hours_by_day = None
                issues.append((app, street, parts))
            listing = dict(id=app, borough=borough, street=street, fromStreet=start, toStreet=end,
                           start=since, end=until, closure=kind, hours=hours_by_day)
            if kind == 'school':
                listing['school'] = operator[:dates.start()].strip()
                code = schools.get(school_key(listing['school'], borough))
                if code:
                    listing['publicSchool'] = code
            listings.append((listing, reference))
    if indexed:
        raise ValueError(f'{len(indexed)} official map approvals missing from DOT schedule')
    return listings, issues


def line_parts(geometry):
    if geometry.geom_type == 'LineString':
        return [geometry]
    return [line for item in geometry.geoms for line in line_parts(item)] if hasattr(geometry, 'geoms') else []


def lion_index(archive, listings):
    meta, _, geometries, fields = pyogrio.raw.read(f'/vsizip/{archive}/lion/lion.gdb', layer='lion',
                                                  columns=['Street', 'SAFStreetName', 'SegmentID', 'FeatureTyp', 'SegmentTyp'])
    data = dict(zip(meta['fields'], fields))
    names = {normal(row['street']) for row, _ in listings}
    segments = []
    for wkb, street, alternate, segment, feature, segment_type in zip(
            geometries, data['Street'], data['SAFStreetName'], data['SegmentID'], data['FeatureTyp'], data['SegmentTyp']):
        matched = {normal(name) for name in (street, alternate) if name} & names
        if wkb is not None and matched and segment and feature in ('0', 'C'):
            segments.append((segment, matched, from_wkb(wkb), segment_type))
    return segments, STRtree([line for _, _, line, _ in segments])


def attach_centerlines(row, reference, segments, tree):
    # Select signed centerlines close to and substantially overlapping the DOT reference.
    corridor = reference.buffer(30, cap_style='flat')
    name = normal(row['street'])
    matches = [segments[i] for i in tree.query(corridor)
               if name in segments[i][1] and (line := segments[i][2]).length
               and line.intersection(corridor).length >= .80 * line.length]
    # Prefer generic street centerlines; keep verified roadbed lines where generic lines leave a gap.
    for candidate in ([match for match in matches if match[3] != 'R'], matches):
        pieces = unary_union([line for _, _, line, _ in candidate])
        buffered = pieces.buffer(42)
        coverage = reference.intersection(buffered).length / reference.length
        if coverage >= .94 and all(line.intersection(buffered).length >= .85 * line.length for line in line_parts(reference)):
            geographic = transform(WGS.transform, pieces.simplify(3))
            lines = sorted([[[round(n, 6) for n in point] for point in line.coords] for line in line_parts(geographic)])
            return sorted({segment for segment, _, _, _ in candidate}), lines, coverage
    return [], [], coverage



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inputs', type=Path, help='Directory with the five pinned source captures')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/open-streets')
    args = parser.parse_args()
    html, dot, lion, calendar, roster = [load_input(name, args.inputs) for name in INPUTS]
    school_closures = public_school_calendar(calendar.read_bytes())
    listings, issues = dot_listings(html.read_bytes(), json.loads(dot.read_bytes()), public_schools(roster))
    segments, tree = lion_index(lion, listings)
    unmapped = []
    for row, reference in listings:
        row['segments'], row['lines'], coverage = attach_centerlines(row, reference, segments, tree)
        if not row['lines']:
            unmapped.append((row['id'], row['borough'], row['street'], round(coverage, 2)))
    rows = sorted((row for row, _ in listings), key=lambda row: row['id'])
    data = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
    compressed = gzip.compress(data, compresslevel=9, mtime=0)
    digest = hashlib.sha256(compressed).hexdigest()
    asset = f'corridors-{digest[:12]}.json.gz'
    boroughs = Counter(row['borough'] for row in rows)
    mapped = Counter(row['borough'] for row in rows if row['lines'])
    manifest = dict(schema=2, snapshotDate=CAPTURE, asset=asset, bytes=len(compressed), rawBytes=len(data), sha256=digest,
                    listings=len(rows), mapped=sum(mapped.values()), boroughs=boroughs, mappedBoroughs=mapped,
                    missingHours=len(issues), unmapped=unmapped, missingScheduleIds=[app for app, _, _ in issues],
                    firstDate=min(row['start'] for row in rows), lastDate=max(row['end'] for row in rows),
                    verifiedPublicSchools=sum('publicSchool' in row for row in rows),
                    publicSchoolClosures=school_closures,
                    sources=[
                        dict(publisher='NYC DOT', url=DOT+'#locations', sha256=INPUTS['schedule.html'][1],
                             use='Published locations, closure categories, approval dates, and factual weekly hours.'),
                        dict(publisher='NYC Planning', url='https://data.cityofnewyork.us/d/2v4z-66xt', download=LION,
                             sha256=INPUTS['lion.zip'][1], use='Normalized and simplified LION street centerlines.'),
                        dict(publisher='NYC DOT', url=VERIFICATION,
                             download=VERIFICATION+'/query?f=geojson&where=1%3D1&outFields=%2A&outSR=4326', sha256=INPUTS['dot-geojson.json'][1],
                             use='Verified approvals and geographic matches during ingestion. Feature service geometry is excluded from the distributed snapshot.'),
                        dict(publisher='NYC Public Schools', url=SCHOOL_CALENDAR, sha256=INPUTS['nycps-calendar.html'][1],
                             use='Scheduled citywide days without in-person instruction during the 2026–27 school year.'),
                        dict(publisher='NYC Open Data', url=SCHOOL_DIRECTORY, download=SCHOOL_ROSTER, sha256=INPUTS['nycps-roster.csv'][1],
                             use='Exact borough and normalized name matches for DOE-managed school operators; charter schools excluded.'),
                    ], reuse='NYC Open Data and NYC.gov terms apply to their respective sources.',
                    terms=['https://www.nyc.gov/main/terms-of-use', 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html'])
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / asset).write_bytes(compressed)
    (args.output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{len(rows)} listings, {manifest["mapped"]} mapped, {len(compressed):,} gzip bytes')
    for issue in issues + unmapped:
        print(issue)


if __name__ == '__main__':
    main()
