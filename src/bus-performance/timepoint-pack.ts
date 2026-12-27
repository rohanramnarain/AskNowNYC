import type { TimepointBlock } from './timepoint-data';
import { dayNames, timepointMonths } from './timepoint-query';

type Directory = { version: number; routes: Record<string, [offset: number, length: number]> };
type Metadata = Pick<TimepointBlock, 'stops' | 'segments'> & {
  months: Record<string, number>;
  distances: string[];
  literals: string[];
};

function readHeader<T>(bytes: Uint8Array) {
  const start = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true) + 4;
  if (start >= bytes.length) throw new Error('Invalid timepoint header.');
  const header: T = JSON.parse(new TextDecoder().decode(bytes.subarray(4, start)));
  return { start, header };
}

export function timepointDirectory(bytes: Uint8Array, routeIds: string[]) {
  const { start, header } = readHeader<Directory>(bytes);
  if (header.version !== 2 || Object.keys(header.routes).length !== routeIds.length) {
    throw new Error('Unexpected timepoint version or route count.');
  }
  let end = 0;
  for (const route of routeIds) {
    const [offset, length] = header.routes[route] ?? [];
    if (offset !== end || !Number.isSafeInteger(length) || length <= 0) throw new Error('Invalid timepoint block.');
    end += length;
  }
  if (start + end !== bytes.length) throw new Error('Incomplete timepoint file.');
  return { offset: start, routes: header.routes };
}

// Inverse of speed_code in ingest-bus-timepoints.py. Both the whole-microhour
// correction and the float64 correction are stored, so even the last digit of
// the published speed survives. Outliers use literal text (code 255).
function restoreSpeed(code: number, miles: string, ticks: number, trips: number, scratch: DataView) {
  if (code >= 225) throw new Error('Invalid timepoint speed code.');
  const microhours = Math.floor((ticks * trips + 5) / 10) + Math.floor(code / 25) - 4;
  const steps = code % 25 - 12;
  let mph = Number(miles) * trips / (microhours / 1_000_000);
  if (steps) {
    scratch.setFloat64(0, mph);
    scratch.setBigUint64(0, scratch.getBigUint64(0) + BigInt(steps));
    mph = scratch.getFloat64(0);
  }
  return Number.isInteger(mph) ? mph.toFixed(1) : String(mph);
}

export function decodeTimepointBlock(bytes: Uint8Array): TimepointBlock {
  const { start, header: { stops, segments, months, distances, literals } } = readHeader<Metadata>(bytes);
  // After the metadata: eight byte-wide columns, with the 24-bit time
  // split into low, middle and high bytes to improve gzip compression.
  const size = (bytes.length - start) / 8;
  if (!Number.isInteger(size)) throw new Error('Truncated timepoint columns.');
  const [edges, hours, miles, trips, low, middle, high, speeds] = Array.from({ length: 8 },
    (_, i) => bytes.subarray(start + i * size, start + (i + 1) * size));
  const rows: TimepointBlock['rows'] = {};
  const scratch = new DataView(new ArrayBuffer(8));
  let i = 0;
  let literal = 0;
  for (const month of timepointMonths) {
    if (!Object.hasOwn(months, month)) continue;
    const count = months[month];
    if (!Number.isInteger(count) || count < 1 || i + count > size) throw new Error('Invalid timepoint month.');
    const observations: TimepointBlock['rows'][string] = [];
    rows[month] = observations;
    for (let j = 0; j < count; j++, i++) {
      const distance = distances[miles[i]];
      const slot = hours[i];
      const ticks = low[i] | middle[i] << 8 | high[i] << 16;
      if (!segments[edges[i]] || slot >= 168 || distance === undefined || !trips[i] || !ticks) {
        throw new Error('Invalid timepoint observation.');
      }
      const speed = speeds[i] === 255 ? literals[literal++] : restoreSpeed(speeds[i], distance, ticks, trips[i], scratch);
      observations[j] = [edges[i], dayNames[Math.floor(slot / 24)], String(slot % 24), distance,
        (ticks * 6 / 1_000_000).toFixed(6), speed, String(trips[i])];
    }
  }
  if (i !== size || literal !== literals.length) throw new Error('Inconsistent timepoint columns.');
  return { stops, segments, rows };
}
