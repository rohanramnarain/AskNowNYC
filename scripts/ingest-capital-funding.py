"""Build the FY2027 Council capital additions snapshot from BetaNYC's checked tables."""

import argparse
from collections import Counter
import gzip
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import sqlite3
from tempfile import TemporaryDirectory
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
REPOSITORY = 'https://github.com/BetaNYC/New-York-City-Budget'
RELEASE = 'pdf-tables-2026-12-25-486a44e'
ARCHIVE = f'{REPOSITORY}/releases/download/{RELEASE}/pdf-tables.db.gz'
ARCHIVE_SHA = 'ecce767487c3eaf45e8d6b51e80358334bbbf2ee92c11d699fd3b177ae67ab19'
FINAL_PDF = ('https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/07/'
             'Supporting-Detail-for-FY2027-Changes-To-the-Executive-Capital-Budget-Pursuant-to-Section-254.FINAL-07.07.26.pdf')
FINAL_SHA = '9529bdc38876e85725e061cc2f8b6bb687ae7370ac82db6211ff6cbd541284ad'
UPSTREAM_PDF_SHA = '4c48252ec0d0a7b6795456feaa53f303193e6a8dcf608b2984758000139d5b90'
LICENSE_URL = ('https://raw.githubusercontent.com/BetaNYC/New-York-City-Budget/'
               '4b5d60ba9eca7189fda9fdb992c33318127e2451/LICENSE')
SPONSORS = {
    'HO CC1034': 'SPEAKER, BROOKS-POWERS, QUEENS DEL.',
    'P CC0992': 'SPEAKER, THOMAS-HENRY, QUEENS DELEGATION',
    'PV CC0985': 'SPEAKER, UNG, QUEENS DELEGATION',
    'PV CC1008': 'SPEAKER, WILLIAMS, QUEENS DELEGATION',
    'PV CC1010': 'SPEAKER, WILLIAMS, WON, QUEENS DELEGATION',
    'PV CC1110': 'SPEAKER, MANHATTAN DELEGATION',
}
LOCATIONS = {
    'LB CC0719': {'address': '6802 Fort Hamilton Pkwy, Brooklyn, NY 11219', 'point': [-74.0118, 40.62913]},
}
LOCATION_SOURCES = {
    'LB CC0719': {'site': 'https://www.bklynlibrary.org/locations/mckinley-park', 'coordinates': '/addresses/manifest.json'},
}


def read_rows(archive):
    if sha256(archive).hexdigest() != ARCHIVE_SHA:
        raise ValueError('BetaNYC archive digest mismatch')
    with TemporaryDirectory() as temporary:
        database = Path(temporary) / 'pdf-tables.db'
        with gzip.GzipFile(fileobj=BytesIO(archive)) as archived, database.open('wb') as output:
            shutil.copyfileobj(archived, output)
        db = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
        try:
            db.row_factory = sqlite3.Row
            return list(db.execute("""SELECT * FROM pdf_capital_sd WHERE fiscal_year=2027 AND part='I'
                                      ORDER BY pdf_page, row_in_page"""))
        finally:
            db.close()


def clean(field):
    return ' '.join(field.split())


def project(row):
    sub_id = row['sub_id']
    line = row['budget_line']
    key = re.sub(r'[^a-z0-9]+', '-', f'2027-i-{sub_id}-{line}'.lower()).strip('-')
    return {
        'key': key, 'subId': sub_id, 'budgetLine': line, 'borough': row['boro'],
        'agency': clean(row['agency']), 'title': clean(row['title']),
        'sponsor': clean(SPONSORS.get(sub_id, row['sponsor'])),
        'amounts': [row['amount_y1'], row['amount_y2']], 'pdfPage': row['pdf_page'],
        **LOCATIONS.get(sub_id, {}),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, help='Use a local copy of the pinned upstream archive')
    args = parser.parse_args()
    if args.archive:
        archive = args.archive.read_bytes()
    else:
        with urlopen(ARCHIVE, timeout=60) as response:
            archive = response.read()
    rows = read_rows(archive)
    records = [project(row) for row in rows]
    counts = Counter(record['borough'] for record in records)
    totals = [sum(amounts) for amounts in zip(*(record['amounts'] for record in records))]
    if len(records) != 1213 or len({record['key'] for record in records}) != len(records):
        raise ValueError('Unexpected number of distinct FY2027 Part I records')
    if counts != {'K': 285, 'M': 311, 'X': 199, 'Q': 325, 'R': 92, 'A': 1} or totals != [853688000, 44000000]:
        raise ValueError('Unexpected borough counts or published totals')
    example = next(record for record in records if record['key'] == '2027-i-lb-cc0719-lb-d104')
    if example['amounts'] != [1000000, 0] or example['pdfPage'] != 48:
        raise ValueError('McKinley Park Library record differs from the reviewed citation')
    data = {'schema': 1, 'reportFiscalYear': 2027, 'source': FINAL_PDF, 'sourceSha256': FINAL_SHA,
            'betaRelease': RELEASE, 'records': records}
    decoded = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    digest = sha256(decoded).hexdigest()
    packed = gzip.compress(decoded, compresslevel=9, mtime=0)
    filename = f'projects-fy2027-{digest[:12]}.json.gz'
    public = ROOT / 'public/capital-funding'
    public.mkdir(parents=True, exist_ok=True)
    license_file = public / 'BETANYC-LICENSE.txt'
    if not license_file.exists():
        with urlopen(LICENSE_URL, timeout=30) as response:
            license_file.write_bytes(response.read())
    (public / filename).write_bytes(packed)
    manifest = {'file': filename, 'decodedSha256': digest, 'fiscalYear': 2027, 'count': len(records)}
    (ROOT / 'src/capital-funding/asset.json').write_text(json.dumps(manifest, indent=2) + '\n')
    provenance = {
        **manifest, 'schema': 1, 'gzipBytes': len(packed), 'decodedBytes': len(decoded),
        'gzipSha256': sha256(packed).hexdigest(), 'boroughCounts': counts,
        'amountTotalsByFiscalYear': dict(zip(['2027', '2028'], totals)),
        'scope': 'Part I Council capital additions only. Amounts are budgeted, with FY2028 amounts from the FY2027 report.',
        'publisher': {'name': 'New York City Council', 'source': FINAL_PDF, 'sha256': FINAL_SHA,
                      'budget': 'https://council.nyc.gov/budget/fy2027/',
                      'openData': 'https://data.cityofnewyork.us/d/t474-a92g',
                      'openDataTerms': 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html'},
        'derivation': {'name': 'BetaNYC', 'release': f'{REPOSITORY}/releases/tag/{RELEASE}',
                       'archive': ARCHIVE, 'archiveSha256': ARCHIVE_SHA, 'sourceEditionSha256': UPSTREAM_PDF_SHA,
                       'license': './BETANYC-LICENSE.txt', 'licenseSource': LICENSE_URL},
        'changes': 'Selected factual fields, normalized whitespace, applied reviewed sponsor corrections, and assigned stable keys.',
        'reviewedSponsorCorrections': SPONSORS, 'verifiedSiteSources': LOCATION_SOURCES,
        'pageRowsByKey': {record['key']: row['row_in_page'] for record, row in zip(records, rows)},
    }
    (public / 'PROVENANCE.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(f'{len(records)} projects, {len(packed):,} bytes gzip, {len(decoded):,} bytes decoded ({filename})')


if __name__ == '__main__':
    main()
