import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveComposerCapability } from '../capabilities/composer-routing';
import { parseBusQuestion } from './query';
import { decodeTimepointBlock, timepointDirectory } from './timepoint-pack';
import { compareTimepoints } from './timepoint-data';
import { selectedTimepointQuestion, timepointExample, type TimepointQuery } from './timepoint-query';
import manifest from './timepoints-manifest.json';

const pack = readFileSync(new URL(`../../public/bus-performance/${manifest.asset.file}`, import.meta.url));
const { offset: bodyStart, routes } = timepointDirectory(pack, manifest.routeIds);

function routeBytes(route: string) {
  const [offset, length] = routes[route];
  return gunzipSync(pack.subarray(bodyStart + offset, bodyStart + offset + length));
}

function blockFor(route: string) {
  return decodeTimepointBlock(routeBytes(route));
}

const cases = [
  ['B41', timepointExample, [6.27, 6.14], [273, 323]],
  ['M15+', 'Compare M15 SBS northbound timepoints from 1 Av/E 1 St to 1 Av/E 15 St on weekday mornings.', [4.25, 4.52], [523, 560]],
  ['BX12+', 'Compare weekday morning Bx12 SBS eastbound from Westchester Av/Bruckner Blvd to Mall/Bay Plaza.', [5.23, 5.43], [767, 745]],
  ['Q44+', 'Compare Q44 SBS northbound timepoints from Merrick Blvd/Archer Av to Main St/38 Av during weekday morning rush.', [47.24, 45.53], [551, 564]],
  ['SIM1', 'Compare SIM1 express northbound weekday morning travel time from Greenwich St/Battery Pl to Church St/Worth St.', [11.11, 9.98], [380, 376]],
] as const;

function parsedTimepoints(question: string): TimepointQuery {
  const parsed = parseBusQuestion(question);
  if (parsed.kind !== 'ready' || parsed.parameters.kind !== 'timepoints') throw new Error(`Timepoint routing failed: ${question}`);
  return parsed.parameters;
}

describe('published bus timepoint coverage', () => {
  it('publishes exactly one citywide pack and matching provenance', () => {
    const directory = new URL('../../public/bus-performance/', import.meta.url);
    expect(readdirSync(directory).filter(file => file.endsWith('.bin'))).toEqual([manifest.asset.file]);
    expect(JSON.parse(readFileSync(new URL('TIMEPOINT-PROVENANCE.json', directory), 'utf8'))).toMatchObject(manifest);
  });

  it('ships all 365 route IDs and every reporting row in both audited months', () => {
    expect(manifest.asset.formatVersion).toBe(2);
    expect(pack.byteLength).toBeLessThan(4_500_000);
    const canonical = createHash('sha256');
    let largestBlock = 0;
    expect(Object.keys(routes).sort()).toEqual(manifest.routeIds);
    expect(manifest.routeIds.length).toBe(365);
    expect(pack.byteLength).toBe(manifest.asset.bytes);
    expect(createHash('sha256').update(pack).digest('hex')).toBe(manifest.asset.sha256);

    const counts = { '2025-11': { rows: 0, routes: 0 }, '2026-11': { rows: 0, routes: 0 } };
    for (const route of manifest.routeIds) {
      expect(parsedTimepoints(`Compare bus timepoints on ${route}`).route).toBe(route);
      const bytes = routeBytes(route);
      largestBlock = Math.max(largestBlock, bytes.length);
      const block = decodeTimepointBlock(bytes);
      canonical.update(route + '\n').update(JSON.stringify(block)).update('\n');
      for (const month of Object.keys(counts) as (keyof typeof counts)[]) {
        const observations = block.rows[month] ?? [];
        counts[month].rows += observations.length;
        if (observations.length) counts[month].routes++;
      }
    }
    expect(counts).toEqual(manifest.months);
    expect(largestBlock).toBe(manifest.asset.largestDecodedRouteBytes);
    // Frozen from the original 18,536,627-byte v1 export, including decimal
    // strings, coordinates, conflicting bins and zero values for all routes.
    expect(canonical.digest('hex')).toBe('f62d6b4ff7f6da6ef17f2cc85102f24a28336068bdf6937fdd6ded734e750692');
  });

  it('rejects a stale directory, truncation, invalid rows and reserved speed codes', () => {
    const legacy = Buffer.from(pack);
    legacy.write('1', 4 + '{"version":'.length);
    expect(() => timepointDirectory(legacy, manifest.routeIds)).toThrow(/version/);
    expect(() => timepointDirectory(pack.subarray(0, -1), manifest.routeIds)).toThrow(/Incomplete/);
    const member = routeBytes('B41');
    expect(() => decodeTimepointBlock(member.subarray(0, -1))).toThrow(/Truncated/);
    const start = 4 + member.readUInt32LE(0);
    const count = (member.length - start) / 8;
    member[start + 7 * count] = 225;
    expect(() => decodeTimepointBlock(member)).toThrow(/speed code/);
    member[start] = 255;
    expect(() => decodeTimepointBlock(member)).toThrow(/observation/);
  });

  it.each(cases)('reproduces the audited %s comparison and reopens it from canonical public IDs', (route, question, averages, trips) => {
    expect(resolveComposerCapability(question)).toMatchObject({ invocation: { id: 'mta.bus_performance' } });
    const query = parsedTimepoints(question);
    const blocks = { [route]: blockFor(route) };
    const result = compareTimepoints(query, blocks);
    expect(result).toMatchObject({ kind: 'bus-timepoint-result', comparable: true });
    if (result.kind !== 'bus-timepoint-result') return;
    expect(result.samples.map(sample => Number(sample.meanMinutes?.toFixed(2)))).toEqual(averages);
    expect(result.samples.map(sample => sample.trips)).toEqual(trips);
    const canonical = selectedTimepointQuestion(query, result.segment);
    expect(canonical).toContain(`from stop ${result.segment.from.id} to stop ${result.segment.to.id}`);
    expect(compareTimepoints(parsedTimepoints(canonical), blocks)).toMatchObject({ samples: result.samples, comparable: true });
  });

  it('asks for endpoints, handles month-only availability, and does not silently swap stops', () => {
    const monthOnly = parsedTimepoints('Compare timepoints on T403.');
    const blocks = { T403: blockFor('T403') };
    const picker = compareTimepoints(monthOnly, blocks);
    expect(picker.kind).toBe('bus-timepoint-picker');
    if (picker.kind !== 'bus-timepoint-picker') return;
    const pair = picker.candidates[0];
    const canonical = selectedTimepointQuestion(monthOnly, pair);
    const result = compareTimepoints(parsedTimepoints(canonical), blocks);
    expect(result).toMatchObject({ kind: 'bus-timepoint-result', comparable: false, samples: [
      { month: '2025-11' }, { month: '2026-11', trips: expect.any(Number) },
    ] });
    const missing = compareTimepoints(parsedTimepoints('Compare B41 timepoints from Grand Central to Times Square.'), { B41: blockFor('B41') });
    expect(missing).toMatchObject({ kind: 'bus-timepoint-picker', message: expect.stringContaining('couldn’t match') });
  });

  it('distinguishes a repeated stop pair when its sequence changes between snapshots', () => {
    const query = parsedTimepoints('Compare B41 Limited southbound weekday morning timepoints from Flatbush Av/Ocean Av to Flatbush Av/Church Av.');
    const blocks = { B41: blockFor('B41') };
    const result = compareTimepoints(query, blocks);
    if (result.kind !== 'bus-timepoint-picker') throw new Error('Expected a choice of published segments');
    expect(result.candidates.map(({ order, months }) => ({ order, months }))).toEqual([
      { order: '15', months: ['2025-11'] },
      { order: '14', months: ['2026-11'] },
    ]);
    const selected = selectedTimepointQuestion(query, result.candidates[1]);
    expect(compareTimepoints(parsedTimepoints(selected), blocks)).toMatchObject({
      kind: 'bus-timepoint-result', comparable: false, samples: [{ month: '2025-11' },
        { month: '2026-11', meanMinutes: expect.any(Number) }],
    });
  });

  it('rejects unsupported dates, sub-hour times, and a bus reliability request', () => {
    for (const question of [
      'Compare B41 timepoints on November 12, 2026.',
      'Compare B41 timepoints in December 2026.',
      'Compare B41 timepoints at 2:30 p.m.',
      'Compare B41 timepoints for on-time performance.',
    ]) expect(parseBusQuestion(question).kind, question).toBe('unsupported');
  });
});
