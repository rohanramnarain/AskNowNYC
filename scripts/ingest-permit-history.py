"""Build one citywide, building-indexed release from the two audited DOB projections."""
import argparse
import csv
from collections import Counter, defaultdict
from datetime import date, datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
AUDIT = json.loads((ROOT / 'evaluation/b30/audit.json').read_text())
BOROUGHS = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island']
CONTACT = re.compile(
    r'@|https?://|www\.|(?:\d[\s.()/-]*){9}|'
    r'\b(?:e-?mail|tel(?:ephone)?|phone|cellular phone|call|contact|fax|ssn|mr|mrs|ms|dr|attention|attn)\b', re.I)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def retained_releases(output, latest):
    """Keep each published (content version, capture day) with its original sources."""
    catalog = output / 'PROVENANCE.json'
    if not catalog.exists():
        return []
    previous = json.loads(catalog.read_text())
    history = previous.pop('archives', [])
    retained = []
    seen = {latest['version']}
    for release in [previous, *history]:
        version, captured = release['version'], release['date']
        if version in seen:
            # One content version always refers to one dated release. Rebuilding
            # the same data must never invalidate links already in circulation.
            if (release['sha256'], captured) != (latest['sha256'], latest['date']):
                raise ValueError('Conflicting DOB revisions. Preserve the original date for identical content.')
            continue
        if (not re.fullmatch('[0-9a-f]{16}', version) or release['schema'] != 1
                or version != release['sha256'][:16] or release['file'] != f'permits-{version}.tsv.gz'
                or date.fromisoformat(captured) > date.fromisoformat(latest['date'])
                or digest((output / release['file']).read_bytes()) != release['sha256']):
            raise ValueError('Unable to retain a verified DOB release')
        seen.add(version)
        retained.append(release)
    return retained


def source(cache, feed):
    name = f'{feed}-2026.csv'
    spec = AUDIT['queries'][name]
    path = cache / name
    if not path.exists():
        print(f'Downloading audited public projection {name}')
        with urllib.request.urlopen(spec['url'], timeout=180) as response:
            data = response.read()
        if digest(data) != spec['sha256']:
            raise ValueError(f'{name} changed upstream. Supply the pinned capture or audit a new release.')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    if digest(path.read_bytes()) != spec['sha256']:
        raise ValueError(f'Unexpected DOB capture {name}')
    with path.open(newline='', encoding='utf-8') as f:
        yield from csv.DictReader(f)


def day(value):
    if not value:
        return None
    if '/' in value:
        return datetime.strptime(value, '%m/%d/%Y').date().isoformat()
    return date.fromisoformat(value[:10]).isoformat()


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def build(cache, output):
    groups = {}
    conflicts = set()
    counts = Counter()
    for feed in ('now', 'bis'):
        for r in source(cache, feed):
            counts[feed + 'Rows'] += 1
            now = feed == 'now'
            borough = r['borough'].title()
            code = str(BOROUGHS.index(borough) + 1)
            bin_id = r['bin' if now else 'bin__']
            lot = r['bbl'] or None
            house = r['house_no' if now else 'house__'].strip().upper()
            street = ' '.join(r['street_name'].upper().split())
            if now:
                filing, permit = r['job_filing_number'], r['work_permit']
                seq, tracking = r['sequence_number'], r['tracking_number']
                key = (permit, seq, tracking)
                work = r['work_type']
                description = ' '.join(r['job_description'].split()) or None
                if description and CONTACT.search(description):
                    description = None
                    counts['descriptionsWithheldRows'] += 1
                if not (re.fullmatch(r'[BMQSX]\d{8}-[A-Z]\d(?:-[A-Z0-9]{1,4}){1,2}', permit)
                        and re.fullmatch(r'\d{1,2}', seq) and re.fullmatch(r'\d{9}', tracking)):
                    counts['incompleteRows'] += 1
                    continue
                if filing != permit[:12] or permit[0] != 'MXBQS'[int(code) - 1]:
                    conflicts.add(key)
                    continue
            else:
                filing = r['job__'] + '/' + r['job_doc___']
                permit, seq, tracking = r['permit_si_no'], r['permit_sequence__'], None
                key = (permit,)
                work = ' · '.join(dict.fromkeys(v for v in (r['permit_type'], r['permit_subtype'], r['work_type']) if v))
                description = None
                if not re.fullmatch(r'\d{1,10}', permit):
                    counts['incompleteRows'] += 1
                    continue
            if (not re.fullmatch(code + r'\d{6}', bin_id) or bin_id.endswith('000000')
                    or (lot and not re.fullmatch(code + r'\d{9}', lot))):
                conflicts.add(key)
                continue
            issued = day(r['issued_date' if now else 'issuance_date'])
            expires = day(r['expired_date' if now else 'expiration_date'])
            if not issued or not issued.startswith('2026-'):
                raise ValueError('Wrong issuance window')
            facts = (lot, filing, permit, seq, tracking, r['permit_status'] or None, issued, expires, description)
            identity = (bin_id, house, street, facts)
            original, types = groups.setdefault(key, (identity, set()))
            if original != identity:
                conflicts.add(key)
            if work:
                types.add(work)

    buildings = defaultdict(list)
    counts['conflictingKeys'] = len(conflicts)
    by_borough = Counter()
    for key, ((bin_id, house, street, facts), types) in groups.items():
        if key in conflicts:
            continue
        buildings[bin_id].append((house, street, [*facts, sorted(types)]))
        by_borough[BOROUGHS[int(bin_id[0]) - 1]] += 1
        counts['nowPermits' if len(key) == 3 else 'bisPermits'] += 1
        if len(types) > 1:
            counts['multipleWorkTypes'] += 1

    # One small header and one payload per BIN. A browser can leave all other
    # buildings' descriptions as bytes while indexing streets and parcels.
    data = bytearray()
    for bin_id, items in sorted(buildings.items()):
        addresses = sorted({(house, street) for house, street, _ in items if house and street})
        lots = sorted({row[0] for _, _, row in items if row[0]})
        rows = sorted((row for _, _, row in items), key=lambda row: (row[6], row[2], row[3], row[4] or ''))
        header = compact([bin_id, addresses, lots])
        data.extend((header + '\t' + compact(rows) + '\n').encode())
    counts['buildings'] = len(buildings)
    compressed = gzip.compress(bytes(data), compresslevel=9, mtime=0)
    sha = digest(compressed)
    version = sha[:16]
    file = f'permits-{version}.tsv.gz'
    manifest = {
        'schema': 1, 'version': version, 'date': AUDIT['captured'], 'file': file, 'sha256': sha,
        'bytes': len(compressed), 'decodedBytes': len(data), 'decodedSha256': digest(data),
        'counts': counts, 'issuancesByBorough': by_borough,
        'publisher': AUDIT['publisher'], 'terms': AUDIT['terms'],
        'window': {'from': '2026-01-01', 'through': max(AUDIT['sources'][k]['last'][:10] for k in ('now', 'bis'))},
        'sources': {k: {**{field: AUDIT['sources'][k][field] for field in ('dataset', 'updated', 'last')},
                        'capture': AUDIT['queries'][f'{k}-2026.csv']} for k in ('now', 'bis')},
        'method': 'Group DOB NOW by work permit, sequence and tracking number. BIS uses permit_si_no. Combine work types only for agreeing rows. Match street addresses within a borough, then group by BIN.',
        'limitations': [
            'Issued dates only. Older active permits, separate DOB NOW electrical, elevator and limited alteration feeds and after-hours variances are outside this history.',
            'Records with conflicting identifiers are withheld. Addresses may be missing or listed under a different entrance.',
            'Applicant and owner fields are excluded. Descriptions are public filing text with whitespace normalized. Potential contact details cause the description to be withheld. BIS supplies codes only.',
            'Check DOB for corrections. A sign-off concerns the listed work and does not establish building operations or funding.',
        ],
    }
    output.mkdir(exist_ok=True, parents=True)
    manifest['archives'] = retained_releases(output, manifest)
    (output / file).write_bytes(compressed)
    (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    print(file, len(compressed), len(data), counts, by_borough)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache/b30.1')
    parser.add_argument('--output', type=Path, default=ROOT / 'public/permit-history')
    args = parser.parse_args()
    build(args.cache, args.output)
