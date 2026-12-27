"""Recompute the B41 explorer comparison from two locally downloaded month files.

The files are parsed as data. This audit neither runs the explorer's JavaScript
nor writes source rows or a dataset into the repository.
"""

from argparse import ArgumentParser
from base64 import b64decode
from collections import Counter
from datetime import date
from gzip import compress, decompress
from hashlib import sha256
from json import dumps
from pathlib import Path
import re
from statistics import median, quantiles
from struct import Struct, unpack_from


START_METERS = 3_208  # Explorer's 8 Av measurement line
END_METERS = 1_026  # Explorer's Smith St measurement line
MORNING = range(7 * 3600, 10 * 3600)
FLOAT32 = Struct('<f')
MONTH_FILE = re.compile(rb'\s*B41\.month\("(\d{4}-\d\d)",\s*(\d+),\s*(\d+),\s*"([\w+/=]+)"\s*\);?\s*')


def read_month(path, month):
    wrapper = path.read_bytes()
    match = MONTH_FILE.fullmatch(wrapper)
    if not match or match[1].decode() != month:
        raise ValueError(f'{path} does not contain the expected explorer month {month}')

    trips, points = int(match[2]), int(match[3])
    compressed = b64decode(match[4], validate=True)
    data = decompress(compressed)
    if len(data) != 15 * trips + 4 * points:
        raise ValueError(f'{path} does not have the expected column sizes')

    starts = unpack_from(f'<{trips}i', data)
    deltas = unpack_from(f'<{points}H', data, 12 * trips)
    distances = unpack_from(f'<{points}H', data, 12 * trips + 2 * points)
    days, directions, lengths = (
        data[-3 * trips:-2 * trips], data[-2 * trips:-trips], data[-trips:]
    )
    if sum(lengths) != points or any(direction > 1 for direction in directions):
        raise ValueError(f'{path} has inconsistent trip lengths or directions')

    return (starts, deltas, distances, days, directions, lengths), {
        'sha256': sha256(wrapper).hexdigest(),
        'decoded_http_body_bytes': len(wrapper),
        'inner_gzip_bytes': len(compressed),
        'uncompressed_columns_bytes': len(data),
        'month_trip_records': trips,
        'month_position_records': points,
    }


def crossing_times(start_time, distances, deltas, direction=0):
    crossings = {}
    time = start_time
    for previous, current, interval in zip(distances, distances[1:], deltas[1:]):
        for boundary in (START_METERS, END_METERS):
            crossed = previous > boundary >= current if direction == 0 else previous < boundary <= current
            if crossed and boundary not in crossings:
                fraction = (previous - boundary) / (previous - current)
                stamp = FLOAT32.unpack(FLOAT32.pack(time + interval * fraction))[0]
                crossings[boundary] = (stamp, interval)
        if len(crossings) == 2:
            break
        time += interval
    return crossings


def compare_window(path, year, last_day, direction=0, hours=MORNING):
    month = f'{year}-12'
    columns, metadata = read_month(path, month)
    starts, deltas, distances, days, directions, lengths = columns
    # The explorer's holiday exclusions in December are outside both windows.
    eligible = {day for day in range(1, last_day + 1) if date(year, 12, day).weekday() < 5}
    counts = Counter()
    per_day = Counter()
    accepted = []
    entry, destination_gate = (START_METERS, END_METERS) if direction == 0 else (END_METERS, START_METERS)
    offset = 0
    for start, day, trip_direction, length in zip(starts, days, directions, lengths):
        first, offset = offset, offset + length
        if day not in eligible or trip_direction != direction:
            continue
        counts['weekday_downtown_records' if direction == 0 else 'weekday_outbound_records'] += 1
        crossings = crossing_times(start, distances[first:offset], deltas[first:offset], direction)
        origin = crossings.get(entry)
        if origin is None:
            counts['no_8_av_crossing' if direction == 0 else 'no_smith_st_crossing'] += 1
            continue
        entered, entry_interval = origin
        if not hours.start <= entered < hours.stop:
            counts['outside_entry_hours'] += 1
            continue
        destination = crossings.get(destination_gate)
        if destination is None:
            counts['no_smith_st_crossing' if direction == 0 else 'no_8_av_crossing'] += 1
            continue
        exited, exit_interval = destination
        duration = exited - entered
        if not 0 < duration < 5_400:
            counts['invalid_duration'] += 1
            continue
        if max(entry_interval, exit_interval) > 130:
            counts['crossing_interpolation_gap'] += 1
            continue
        per_day[day] += 1
        accepted.append((day, round(entered * 1000), round(duration * 1000)))

    durations = [row[2] / 1000 for row in accepted]
    deciles = quantiles(durations, n=10, method='inclusive')
    return {
        **metadata,
        'period': [f'{month}-01', f'{month}-{last_day:02d}'],
        'eligible_weekdays': len(eligible),
        'days_with_matches': len(per_day),
        'weekday_without_matches': sorted(eligible - per_day.keys()),
        'matched_trips_per_day': dict(sorted(per_day.items())),
        'matched_trips': len(durations),
        'median_seconds': median(durations),
        'p10_seconds': deciles[0],
        'p90_seconds': deciles[-1],
        'filter_counts': dict(counts),
    }, accepted


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('december_2025', type=Path)
    parser.add_argument('december_2026', type=Path)
    args = parser.parse_args()
    before, before_rows = compare_window(args.december_2025, 2025, 19)
    after, after_rows = compare_window(args.december_2026, 2026, 18)
    difference = after['median_seconds'] - before['median_seconds']

    # Measure a minimal payload for this exact preset only. Keep it in memory.
    subset = dumps({'route': 'B41', 'periods': [before['period'], after['period']],
                   'trips': [before_rows, after_rows]}, separators=(',', ':')).encode()
    print(dumps({'before': before, 'after': after, 'change_seconds': difference,
                 'change_percent': 100 * difference / before['median_seconds'],
                 'exact_preset_json_bytes': len(subset),
                 'exact_preset_gzip_bytes': len(compress(subset, mtime=0))}, indent=2))


if __name__ == '__main__':
    main()
