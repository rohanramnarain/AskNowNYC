"""Build a small, offline alias table from the GeoNames US postal download."""

import subprocess
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile


root = Path(__file__).resolve().parents[1]
address_dir = root / "public" / "addresses"
cache = root / ".cache" / "addresses" / "geonames-us-postal.zip"
source = "https://download.geonames.org/export/zip/US.zip"
digest = "7e18032ab71d3ba158906ed5354f7da02793ca672ba65ba5cd523722f55b02fb"
city_counties = {"005", "047", "061", "081", "085"}
standard_localities = {"Bronx", "Brooklyn", "New York", "Staten Island"}

if not cache.exists():
    with urlopen(source, timeout=30) as response:
        data = response.read()
    if sha256(data).hexdigest() != digest:
        raise SystemExit("GeoNames changed its export. Review the differences before pinning a new copy.")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(data)
if sha256(cache.read_bytes()).hexdigest() != digest:
    raise SystemExit("The cached GeoNames export does not match the pinned source.")

with subprocess.Popen(['node', root / 'scripts/expand-addresses.mjs', address_dir / 'manifest.json'],
                      stdout=subprocess.PIPE, encoding='utf-8') as points:
    indexed_zips = {line.split("\t", 2)[1] for line in points.stdout if not line.startswith("\t")}
    if points.wait():
        raise SystemExit("Address expansion failed.")

localities = defaultdict(set)
with ZipFile(cache) as archive, archive.open("US.txt") as rows:
    for row in rows:
        _, code, name, _, state, _, county, *_ = row.decode("utf-8").rstrip("\r\n").split("\t")
        if state == "NY" and county in city_counties and code in indexed_zips and name not in standard_localities:
            localities[name].add(code)

output = {name: sorted(codes) for name, codes in sorted(localities.items())}
(root / "src" / "addresses" / "postal-localities.json").write_text(
    json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
)
print(f"{len(output)} NYC postal localities.")
