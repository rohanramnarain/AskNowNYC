#!/usr/bin/env python3
"""Build the browser's monthly district totals from the BoardStat public aggregate."""

import argparse
import hashlib
import json
import os
from datetime import date, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zoneinfo import ZoneInfo

import duckdb


ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://www.beta.nyc/boardstat/'
FILES = {
    'manifest.json': 'manifest.json',
    'month_type.parquet': 'agg/month_type.parquet',
    'LICENSE.txt': 'LICENSE.txt',
}
SERVICE_REQUESTS = 'https://data.cityofnewyork.us/d/erm2-nwe9'
LICENSE = 'https://opendatacommons.org/licenses/odbl/1-0/'
ZONE = ZoneInfo('America/New_York')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def download(path):
    with urlopen(SITE + 'data/' + path, timeout=45) as response:
        return response.read()


def read_bundle(directory):
    return {filename: (directory / filename).read_bytes() for filename in FILES}


def write_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    staging = path.with_suffix(f'{path.suffix}.{os.getpid()}.tmp')
    staging.write_bytes(data)
    staging.replace(path)


def json_bytes(value, pretty=False):
    return (json.dumps(value, ensure_ascii=False, indent=2 if pretty else None,
                       separators=None if pretty else (',', ':')) + '\n').encode()


def month_keys(start, end_exclusive):
    months = []
    month = start
    while month < end_exclusive:
        months.append(month.strftime('%Y-%m'))
        month = date(month.year + (month.month == 12), month.month % 12 + 1, 1)
    return months


def build(inputs, parquet, boundary_bytes, boundary_provenance):
    manifest = json.loads(inputs['manifest.json'])
    window = manifest['window']
    generated_at = datetime.fromisoformat(manifest['generated_at'].replace('Z', '+00:00'))
    first = datetime.fromisoformat(window['first_created']).date()
    last = datetime.fromisoformat(window['last_created']).date()
    start = date.fromisoformat(window['start'])
    verification_date = generated_at.astimezone(ZONE).date()
    cutoff = min(last.replace(day=1), verification_date.replace(day=1))
    require(start.day == 1 and first == start < cutoff <= last <= verification_date,
            'The declared dates cannot establish a complete calendar-month window')
    months = month_keys(start, cutoff)
    published_months = month_keys(start, date(last.year + (last.month == 12), last.month % 12 + 1, 1))
    require(manifest['files'][FILES['month_type.parquet']] == len(inputs['month_type.parquet']),
            'Aggregate size does not match the BoardStat manifest')
    source_boundaries = manifest['sources']['community_districts']
    require(manifest['sources']['service_requests']['id'] == 'erm2-nwe9' and source_boundaries['id'] == '5crt-au7u',
            'Unexpected BoardStat source datasets')
    require(manifest['license']['spdx'] == 'ODbL-1.0' and manifest['license']['url'] == LICENSE
            and manifest['license']['attribution'] in ' '.join(inputs['LICENSE.txt'].decode().replace('> ', '').split()),
            'BoardStat license or attribution changed')

    region_layer = next(layer for layer in json.loads(boundary_bytes)['layers'] if layer['id'] == 'community')
    regions = {region['id']: region['name'] for region in region_layer['regions']}
    published = manifest['districts']['cd']
    included = {str(row['id']) for row in published if row['jia'] is False}
    excluded = {str(row['id']) for row in published if row['jia'] is True}
    require(len(published) == source_boundaries['features'] == len(included | excluded)
            and len(included) == 59 and included == regions.keys() and not included & excluded,
            'BoardStat community-district IDs do not match the local district map')
    local_provenance = json.loads(boundary_provenance)
    local_community = next(layer for layer in local_provenance['layers'] if layer['id'] == 'community')
    require(sha(boundary_bytes) == local_provenance['assetSha256'] and source_boundaries['version'] == local_community['release'],
            'BoardStat and the local district map use different boundary releases')

    with duckdb.connect() as connection:
        rows, distinct_groups, invalid = connection.execute('''
            SELECT count(*), count(DISTINCT (geo_id, year_month, complaint_type)),
              count(*) FILTER (WHERE geo_id IS NULL OR year_month IS NULL OR n IS NULL OR n < 0)
            FROM read_parquet(?) WHERE geo_kind = 'cd'
        ''', [str(parquet)]).fetchone()
        require(rows == distinct_groups and not invalid and rows > 0, 'Invalid or duplicate BoardStat aggregate rows')
        rows_by_district = connection.execute('''
            SELECT geo_id, year_month, sum(n)
            FROM read_parquet(?) WHERE geo_kind = 'cd'
            GROUP BY geo_id, year_month
        ''', [str(parquet)]).fetchall()
    require({identifier for identifier, _, _ in rows_by_district} == included | excluded,
            'Some declared district IDs are missing from the aggregate')
    require(sorted({month for _, month, _ in rows_by_district}) == published_months,
            'The aggregate months do not match the declared source window')
    counts = {(identifier, month): count for identifier, month, count in rows_by_district}
    require(sum(counts.values()) == manifest['counts']['total'] - manifest['counts']['not_in_any_cd'],
            'District aggregate total does not match the published request count')
    require(all(0 <= count <= 2**53 - 1 for count in counts.values()), 'Count exceeds browser integer range')

    source_inputs = {
        name: {'url': SITE + 'data/' + path, 'bytes': len(inputs[name]), 'sha256': sha(inputs[name])}
        for name, path in FILES.items()
    }
    version = sha(json_bytes([record['sha256'] for record in source_inputs.values()] + [sha(boundary_bytes)]))[:16]
    sources = {'boardstatUrl': SITE, 'dataUrl': SERVICE_REQUESTS, 'licenseUrl': LICENSE,
               'licenseNoticeUrl': SITE + 'data/LICENSE.txt'}
    snapshot = {'schema': 1, 'version': version, 'snapshotDate': verification_date.isoformat(), 'months': months,
                'districts': {identifier: {'label': regions[identifier],
                                           'counts': [counts.get((identifier, month)) for month in months]}
                              for identifier in sorted(included)}, 'sources': sources}
    output = json_bytes(snapshot)
    provenance = {
        'schema': 1,
        'version': version,
        'attribution': manifest['license']['attribution'],
        'license': manifest['license']['spdx'],
        'licenseUrl': LICENSE,
        'licenseNotice': 'LICENSE.txt',
        'derivation': 'A monthly community-district count series aggregated from BoardStat. The aggregate snapshot is offered under the same ODbL 1.0.',
        'definition': 'Sum n across every request type for geo_kind cd and the same geo_id and year_month. BoardStat derives year_month from the 311 request created date in NYC local time. Counts measure requests assigned to one of the included districts.',
        'excluded': 'Records BoardStat could not assign to a district, the Joint Interest Areas listed below, and months not fully elapsed in the observed source data are outside this snapshot. The count is of service requests reported to 311. It does not estimate the number of separate underlying problems.',
        'missing': 'A null count means there was no verified row for this district and month. A zero value must be explicitly recorded by the source.',
        'sourceGeneratedAt': manifest['generated_at'],
        'sourceUpdatedAt': manifest['sources']['service_requests']['rowsUpdatedAt_iso'],
        'sourceRequestWindow': {'first': window['first_created'], 'last': window['last_created'], 'zone': 'America/New_York'},
        'sources': source_inputs,
        'boundaryCrosswalk': {'source': source_boundaries['url'], 'sourceId': source_boundaries['id'],
                             'version': source_boundaries['version'], 'localAsset': 'boundaries/districts.json',
                             'localSha256': sha(boundary_bytes), 'matched': len(included),
                             'jointInterestAreasExcluded': sorted(excluded)},
        'coverage': {'firstMonth': months[0], 'lastMonth': months[-1], 'months': len(months),
                     'districts': len(included), 'missingCells': sum(x is None for district in snapshot['districts'].values() for x in district['counts'])},
        'output': {'path': 'monthly-311.json', 'bytes': len(output), 'sha256': sha(output)},
    }
    return output, json_bytes(provenance, pretty=True), provenance['coverage']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--offline', action='store_true', help='read the cached source bundle without downloading')
    modes.add_argument('--refresh', action='store_true', help='download and verify the current published bundle')
    args = parser.parse_args()
    cache = Path(os.environ.get('ASKNOWNYC_BOARDSTAT_CACHE', ROOT / '.cache/boardstat'))
    output = Path(os.environ.get('ASKNOWNYC_BOARDSTAT_OUTPUT', ROOT / 'public/boardstat'))
    refresh = args.refresh or (not args.offline and not all((cache / name).is_file() for name in FILES))
    if refresh:
        inputs = {name: download(path) for name, path in FILES.items()}
        require(inputs['manifest.json'] == download('manifest.json'), 'The publisher refreshed the manifest during download. Try again.')
    else:
        inputs = read_bundle(cache)
        checksums = cache / 'SHA256.json'
        require(json.loads(checksums.read_bytes()) == {name: sha(data) for name, data in inputs.items()},
                'Cached inputs do not match their recorded checksums. Restore the bundle or use --refresh.')
    with TemporaryDirectory(prefix='asknownyc-boardstat-') as staging:
        parquet = Path(staging) / 'month_type.parquet'
        parquet.write_bytes(inputs['month_type.parquet'])
        boundaries = ROOT / 'public/boundaries'
        snapshot, provenance, coverage = build(inputs, parquet, (boundaries / 'districts.json').read_bytes(),
                                               (boundaries / 'PROVENANCE.json').read_bytes())
    if refresh:
        for name, data in inputs.items():
            write_file(cache / name, data)
        write_file(cache / 'SHA256.json', json_bytes({name: sha(data) for name, data in inputs.items()}))
    write_file(output / 'LICENSE.txt', inputs['LICENSE.txt'])
    write_file(output / 'PROVENANCE.json', provenance)
    write_file(output / 'monthly-311.json', snapshot)
    print(f"Built {coverage['districts']} districts across {coverage['months']} months "
          f"({coverage['firstMonth']} to {coverage['lastMonth']}, {coverage['missingCells']} unverified cells).")


if __name__ == '__main__':
    main()
