"""Create same-origin BikeStat assets from the hash-pinned public releases."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timezone
import gzip
import hashlib
from io import BytesIO
import json
from pathlib import Path
import urllib.request

import pyarrow.parquet as parquet
from shapely import from_wkb
from shapely.geometry import Point, shape
from shapely.ops import linemerge
from shapely.strtree import STRtree


ROOT = Path(__file__).resolve().parents[1]
LOCK_PATH = ROOT / "scripts/bikestat-inputs.json"
VEHICLES = ("BIKE", "EBIKE", "ESCOOTER", "DBIKE", "MOPED")
SCALE = 100_000


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_inputs(lock, cache, download):
    cache.mkdir(parents=True, exist_ok=True)
    for source in lock["inputs"]:
        path = cache / source["file"]
        if not path.exists() and download:
            with urllib.request.urlopen(source["url"], timeout=120) as response:
                data = response.read()
            require(digest(data) == source["sha256"], f"Upstream bytes changed for {path.name}")
            path.write_bytes(data)
        require(path.is_file(), f"Missing {path}. Restore the pinned input or try --download.")
        require(digest(path.read_bytes()) == source["sha256"], f"Unexpected SHA-256 for {path}")


def subdivisions(cache):
    csv.field_size_limit(4_000_000)
    with (cache / "pinned-community.csv").open() as handle:
        official = {int(row["identifier"]): from_wkb(bytes.fromhex(row["the_geom"])) for row in csv.DictReader(handle)}
    local = json.loads((ROOT / "public/boundaries/districts.json").read_text())
    community = next(layer for layer in local["layers"] if layer["id"] == "community")
    names = {int(region["id"]): region["name"] for region in community["regions"]}
    require(len(names) == 59 and len(official) == 71 and names.keys() <= official.keys(),
            "Unexpected community district coverage")
    return official, names


def line_parts(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "LineString":
        yield geometry
    elif geometry.geom_type in ("MultiLineString", "GeometryCollection"):
        for part in geometry.geoms:
            yield from line_parts(part)


def read_streets(cache, source_names):
    streets, names, backdrop = [], [], []
    seen = set()
    for file in source_names:
        path = cache / file
        for record in json.loads(path.read_text()):
            require(record["objectid"] not in seen, "Duplicate NYC Centerline record")
            seen.add(record["objectid"])
            if not record.get("the_geom"):
                continue
            name = record.get("stname_label") or record.get("full_street_name")
            mapped_street = bool(name and name != "UNNAMED") and (
                record["rw_type"] in ("1", "2", "3", "4") or int(record.get("streetwidth") or 0) >= 46
            )
            for line in line_parts(shape(record["the_geom"])):
                if name and name != "UNNAMED":
                    streets.append(line)
                    names.append(name.title())
                if mapped_street:
                    backdrop.append(line)
    require(len(seen) == 117_196, "Unexpected NYC Centerline extract size")
    return streets, names, backdrop


def packed_lines(lines, tree, district):
    clipped = [part for index in tree.query(district, predicate="intersects")
               for part in line_parts(lines[index].intersection(district))]
    if not clipped:
        return []
    packed = set()
    for line in line_parts(linemerge(clipped)):
        coordinates = []
        for lon, lat in line.simplify(0.00006, preserve_topology=False).coords:
            point = (round(lon * SCALE), round(lat * SCALE))
            if not coordinates or coordinates[-1] != point:
                coordinates.append(point)
        if len(coordinates) >= 2:
            points = min(tuple(coordinates), tuple(reversed(coordinates)))
            start_lon, start_lat = points[0]
            offsets = [part for (a, b), (c, d) in zip(points, points[1:]) for part in (c-a, d-b)]
            packed.add((start_lon, start_lat, *offsets))
    return sorted(packed)


def read_counts(cache, lock, official, names):
    meta = json.loads((cache / "meta.json").read_text())
    fields = ["evnt_key", "violation_date", "veh_category", "year", "month", "has_geom", "lat5", "lon5", "community_board"]
    seen = set()
    months, totals = Counter(), Counter()
    annual = defaultdict(Counter)
    districts = defaultdict(Counter)
    first, last = meta["min_date"], meta["max_date"]
    require([first[:7], last[:7]] == [lock["firstMonth"], lock["lastMonth"]], "Date coverage changed")
    for year in meta["years"]:
        for row in parquet.read_table(cache / f"summons-{year}.parquet", columns=fields).to_pylist():
            key, day, vehicle, district = (row[name] for name in ("evnt_key", "violation_date", "veh_category", "community_board"))
            require(key and key not in seen and day.year == year == row["year"] and day.month == row["month"],
                    f"Duplicate ID or invalid date in {year}")
            require(first <= day.isoformat() <= last and vehicle in VEHICLES, f"Unexpected date or vehicle in {year}")
            require(bool(row["has_geom"]) == (row["lon5"] is not None and row["lat5"] is not None), "Invalid geometry flag")
            seen.add(key)
            months[day.strftime("%Y-%m")] += 1
            annual[str(year)][vehicle] += 1
            if not row["has_geom"]:
                totals["missingCoordinates"] += 1
            elif district is None:
                totals["unassignedDistrict"] += 1
            elif district in names:
                totals["included"] += 1
                districts[district][(year, day.month, VEHICLES.index(vehicle), row["lon5"], row["lat5"])] += 1
            else:
                require(district in official, "Unknown district in BikeStat")
                totals["jointInterestAreas"] += 1
    totals["source"] = len(seen)
    expected_months = [f"{year}-{month:02d}" for year in meta["years"] for month in range(1, 13)
                       if lock["firstMonth"] <= f"{year}-{month:02d}" <= lock["lastMonth"]]
    require(dict(totals) == lock["rows"] and totals["source"] == meta["rows"]
            and totals["source"] - totals["missingCoordinates"] == meta["mapped"]
            and annual == meta["counts"] and sorted(months) == expected_months, "BikeStat totals failed reconciliation")
    audit = lock["crossCheck"]
    matching = [(month, lon, lat, count) for (year, month, vehicle, lon, lat), count in districts[int(audit["district"])].items()
                if year == audit["year"] and VEHICLES[vehicle] == audit["vehicle"]]
    require([sum(count for m, _, _, count in matching if month == m) for month in range(1, 13)] == audit["monthly"]
            and len({(lon, lat) for _, lon, lat, _ in matching}) == audit["mappedLocations"], "Independent City cross-check failed")
    return districts


def snapshots(cache, lock):
    official, districts = subdivisions(cache)
    counts = read_counts(cache, lock, official, districts)
    centerline = [source["file"] for source in lock["inputs"] if source["file"].startswith("centerline-")
                  and source["file"] != "centerline-meta.json"]
    street_geometry, street_names, streets = read_streets(cache, centerline)
    name_index = STRtree(street_geometry)
    route_features = json.loads((cache / "routes-current.geojson").read_text())["features"]
    routes = [part for feature in route_features for part in line_parts(shape(feature["geometry"]))]
    street_index, route_index = STRtree(streets), STRtree(routes)
    backdrop, records = {}, {}
    for district in sorted(districts):
        district_counts = counts[district]
        coords = sorted({(lon, lat) for _, _, _, lon, lat in district_counts})
        points = [Point(lon / SCALE, lat / SCALE) for lon, lat in coords]
        labels = {}
        if points:
            indices, distances = name_index.query_nearest(points, max_distance=0.00035, return_distance=True)
            # Resolve equal-distance ties deterministically. These are labels for orientation only.
            for (point, street), distance in zip(indices.T, distances):
                label = (distance, street_names[street])
                labels[int(point)] = min(label, labels.get(int(point), label))
        coord_index = {point: index for index, point in enumerate(coords)}
        years = defaultdict(list)
        for (year, month, vehicle, lon, lat), count in sorted(district_counts.items()):
            years[year].append([month, vehicle, coord_index[(lon, lat)], count])
        records[district] = {
            "points": [[lon, lat, labels.get(index, (0, ""))[1]] for index, (lon, lat) in enumerate(coords)],
            "years": years,
        }
        region = official[district]
        backdrop[district] = {
            "streets": packed_lines(streets, street_index, region),
            "routes": packed_lines(routes, route_index, region),
        }
    return records, backdrop


def write_asset(directory, name, data):
    content = json.dumps({"schema": 1, "districts": data}, separators=(",", ":"), ensure_ascii=False).encode()
    buffer = BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buffer, compresslevel=9, mtime=0) as compressor:
        compressor.write(content)
    compressed = buffer.getvalue()
    sha = digest(compressed)
    file = f"{name}-{sha[:16]}.json.gz"
    (directory / file).write_bytes(compressed)
    return {"file": file, "sha256": sha, "bytes": len(compressed)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=ROOT / ".cache/bikestat-b5.1")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "public/bikestat")
    parser.add_argument("--download", action="store_true", help="Retrieve missing inputs and require the pinned hashes")
    args = parser.parse_args()
    lock = json.loads(LOCK_PATH.read_text())
    check_inputs(lock, args.cache_dir, args.download)
    upstream = json.loads((args.cache_dir / "meta.json").read_text())
    centerline = json.loads((args.cache_dir / "centerline-meta.json").read_text())
    counts, backdrop = snapshots(args.cache_dir, lock)
    output = args.output_dir
    output.mkdir(parents=True, exist_ok=True)
    assets = {"counts": write_asset(output, "summons", counts), "map": write_asset(output, "map", backdrop)}
    manifest = {
        "schema": 1,
        "version": digest("".join(item["sha256"] for item in assets.values()).encode())[:16],
        "assets": assets,
        **lock,
        "mapData": {
            "centerlineUpdatedAt": datetime.fromtimestamp(centerline["rowsUpdatedAt"], timezone.utc).isoformat(timespec="seconds"),
            "routesUpdatedAt": datetime.fromtimestamp(upstream["routes"]["rowsUpdatedAt"], timezone.utc).isoformat(timespec="seconds"),
            "displayBoundary": {
                "file": "../boundaries/districts.json",
                "sha256": digest((ROOT / "public/boundaries/districts.json").read_bytes()),
            },
        },
        "transformations": [
            "Counted by community district, calendar month, vehicle category, and BikeStat's published display point.",
            "Map labels use the nearest NYC Centerline name within roughly 40 meters. Some points have no street label.",
            "Background lines show named NYC Centerline streets and the current-route BikeStat export. See mapData for publication dates.",
            "Excluded records have missing coordinates, no community district, or a Joint Interest Area assignment.",
        ],
    }
    pending = output / "PROVENANCE.tmp"
    pending.write_text(json.dumps(manifest, indent=2) + "\n")
    pending.replace(output / "PROVENANCE.json")
    print(f"BikeStat {manifest['version']}: {lock['rows']['included']:,} records in {len(counts)} community districts")
    for item in assets.values():
        print(f"  {item['file']}  {item['bytes']:,} bytes")


if __name__ == "__main__":
    main()
