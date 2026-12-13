"""Build an on-device HPD building directory and open-violation counts."""
import argparse
from collections import Counter, defaultdict
import csv
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import gzip
from io import TextIOWrapper
from hashlib import sha256
import json
from pathlib import Path
import re
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = 'https://data.cityofnewyork.us'
BUILDINGS, VIOLATIONS = 'kj4p-ruqc', 'wvxf-dwi5'
DIRECTORY = "recordstatus = 'Active' AND lifecycle = 'Building'"
OPEN = "violationstatus = 'Open'"
FIELDS = ('buildingid', 'boroid', 'housenumber', 'lowhousenumber', 'highhousenumber', 'streetname', 'zip', 'bin')
BOROUGHS = ('Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island')
CLASSES = ('A', 'B', 'C', 'I')
LIMIT = 500000


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()


def fetch(path, *, as_csv=False, **query):
    url = BASE + path + ('?' + urlencode(query) if query else '')
    request = Request(url, headers={'Cache-Control': 'no-cache'})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=80) as response:
                if as_csv:
                    return list(csv.DictReader(TextIOWrapper(response, encoding='utf-8', newline='')))
                return json.load(response)
        except HTTPError as error:
            if error.code not in (408, 429, 500, 502, 503, 504) or attempt == 2:
                raise
        except (TimeoutError, URLError):
            if attempt == 2:
                raise
        sleep(2 ** attempt)


def resource(dataset, **query):
    return fetch(f'/resource/{dataset}.json', **query)


def capture(cache):
    versions = {}
    for dataset in (BUILDINGS, VIOLATIONS):
        metadata = fetch(f'/api/views/{dataset}.json')
        columns = {column['fieldName']: column['dataTypeName'] for column in metadata['columns']}
        required = ({field: 'number' if field in ('buildingid', 'boroid', 'bin') else 'text'
                     for field in (*FIELDS, 'recordstatus', 'lifecycle')} if dataset == BUILDINGS
                    else {'buildingid': 'number', 'violationid': 'number', 'class': 'text', 'violationstatus': 'text'})
        if any(columns.get(field) != kind for field, kind in required.items()):
            raise ValueError(f'Unexpected columns in HPD dataset {dataset}')
        versions[dataset] = metadata['rowsUpdatedAt']

    directory_count = int(resource(BUILDINGS, **{'$select': 'count(*) as n', '$where': DIRECTORY})[0]['n'])
    source = resource(VIOLATIONS, **{'$select': 'count(*) as n,count(distinct violationid) as ids', '$where': OPEN})[0]
    open_count = int(source['n'])
    if source['ids'] != source['n']:
        raise ValueError('HPD open violation IDs are duplicated or missing. Review before publishing counts.')

    # A single grouped CSV query keeps all open counts in the same source read.
    queries = {
        BUILDINGS: {'$where': DIRECTORY, '$select': ','.join(FIELDS), '$order': 'buildingid', '$limit': LIMIT},
        VIOLATIONS: {'$where': OPEN, '$select': 'buildingid,class,count(violationid) as n',
                     '$group': 'buildingid,class', '$order': 'buildingid,class', '$limit': LIMIT},
    }
    cache.mkdir(parents=True, exist_ok=True)
    capture_info = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = {dataset: pool.submit(fetch, f'/resource/{dataset}.csv', as_csv=True, **query)
                   for dataset, query in queries.items()}
        for dataset, job in pending.items():
            rows = job.result()
            if len(rows) >= LIMIT:
                raise ValueError(f'HPD export reached the row limit for {dataset}')
            if dataset == BUILDINGS and len(rows) != directory_count:
                raise ValueError(f'HPD directory count differs from the source total of {directory_count}')
            if dataset == VIOLATIONS and sum(int(row['n']) for row in rows) != open_count:
                raise ValueError(f'HPD grouped export differs from the distinct source count of {open_count}')
            body = gzip.compress(encode(rows), mtime=0)
            digest = sha256(body).hexdigest()
            (cache / f'{dataset}-{digest[:16]}.json.gz').write_bytes(body)
            capture_info[dataset] = {
                'sourceUpdatedAt': datetime.fromtimestamp(versions[dataset], timezone.utc).isoformat(),
                'rows': len(rows), 'sha256': digest, 'query': queries[dataset],
            }
            print(f'Captured {len(rows):,} rows from {dataset}', flush=True)
    for dataset, version in versions.items():
        if fetch(f'/api/views/{dataset}.json')['rowsUpdatedAt'] != version:
            raise ValueError('HPD refreshed during the capture. Run the refresh again.')
    capture_info[VIOLATIONS]['distinctOpenViolations'] = open_count
    manifest = cache / 'capture.tmp'
    manifest.write_bytes(encode(capture_info))
    manifest.replace(cache / 'capture.json')


def normalize_address(value):
    return ' '.join(value.upper().translate(str.maketrans('‐‑‒–—−', '------')).split())


def build(cache, output):
    info = json.loads((cache / 'capture.json').read_bytes())

    def load(dataset):
        body = (cache / f'{dataset}-{info[dataset]["sha256"][:16]}.json.gz').read_bytes()
        rows = json.loads(gzip.decompress(body))
        if sha256(body).hexdigest() != info[dataset]['sha256'] or len(rows) != info[dataset]['rows']:
            raise ValueError(f'Cached HPD data does not match its capture for {dataset}')
        return rows

    counts = defaultdict(Counter)
    for row in load(VIOLATIONS):
        building = int(row['buildingid'])
        kind = row.get('class', '')
        if kind in counts[building]:
            raise ValueError(f'Duplicate HPD group for building {building}')
        counts[building][kind] = int(row['n'])
    if sum(sum(group.values()) for group in counts.values()) != info[VIOLATIONS]['distinctOpenViolations']:
        raise ValueError('HPD snapshot does not match the distinct open-violation count')

    groups = defaultdict(list)
    seen = set()
    by_borough = {boro: Counter() for boro in BOROUGHS}
    omitted = Counter()
    for row in load(BUILDINGS):
        id = int(row['buildingid'])
        if id in seen:
            raise ValueError(f'Duplicate HPD directory building ID {id}')
        seen.add(id)
        boro = int(row['boroid'])
        house, street = (normalize_address(row.get(field, '')) for field in ('housenumber', 'streetname'))
        if not (1 <= boro <= 5 and re.fullmatch(r'[1-9]\d*[A-Z]?(?:-[0-9]+[A-Z]?)?', house) and re.search(r'[A-Z]', street)):
            omitted['unusableBuildingAddresses'] += 1
            continue
        # Only publisher-supplied endpoints. Expanding a range could assign a neighbor's record.
        aliases = sorted({number for field in ('lowhousenumber', 'highhousenumber')
                          if (number := normalize_address(row.get(field, ''))) != house
                          and re.fullmatch(r'[1-9]\d*[A-Z]?(?:-[0-9]+[A-Z]?)?', number)})
        tally = counts.pop(id, {})
        totals = [tally.get(kind, 0) for kind in CLASSES]
        totals.append(sum(tally.values()) - sum(totals))
        stats = by_borough[BOROUGHS[boro-1]]
        stats['buildings'] += 1
        stats['open'] += sum(totals)
        stats['zero'] += int(not any(totals))
        stats['other'] += totals[-1]
        groups[f'{boro} {street}'].append([house, int(row.get('zip') or 0), id, int(row.get('bin') or 0), aliases, totals])
    if any(not stats['buildings'] for stats in by_borough.values()):
        raise ValueError('The HPD snapshot is missing a borough')
    groups = dict(sorted(groups.items()))
    body = gzip.compress(encode({'schema': 1, 'streets': groups}), mtime=0)
    digest = sha256(body).hexdigest()
    filename = f'buildings-{digest[:16]}.json.gz'
    provenance = {
        'schema': 1, 'version': digest[:16], 'file': filename, 'sha256': digest, 'bytes': len(body),
        'publisher': 'NYC Department of Housing Preservation and Development',
        'buildingsUpdatedAt': info[BUILDINGS]['sourceUpdatedAt'], 'violationsUpdatedAt': info[VIOLATIONS]['sourceUpdatedAt'],
        'sources': {dataset: {**source, 'url': f'{BASE}/d/{dataset}'} for dataset, source in info.items()},
        'terms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
        'inspiration': 'https://www.beta.nyc/featured-tools/tenants-map/',
        'coverage': 'Count of distinct violations listed as Open for active, addressable buildings in the HPD jurisdiction file. '
                    'The browser matches the published house number and listed range endpoints only. '
                    'Unit details, contact information, and violation descriptions are omitted.',
        'counts': {'streets': len(groups), 'byBorough': by_borough, **omitted,
                   'excludedOpenViolations': sum(sum(group.values()) for group in counts.values())},
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / filename).write_bytes(body)
    (output / 'PROVENANCE.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(f'Published {sum(x["buildings"] for x in by_borough.values()):,} buildings in {len(body):,} gzip bytes')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--cache', type=Path, default=Path('.cache/building-records'))
    parser.add_argument('--output', type=Path, default=Path('public/building-records'))
    args = parser.parse_args()
    if args.refresh:
        capture(args.cache)
    build(args.cache, args.output)


if __name__ == '__main__':
    main()
