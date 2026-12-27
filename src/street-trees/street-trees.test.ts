import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeStreetTrees, lookupStreetTrees, type TreeManifest } from './data';
import { parseStreetTreeQuestion } from './query';

const directory = new URL('../../public/street-trees/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('PROVENANCE.json', directory), 'utf-8')) as TreeManifest & {
  sha256: string; byBorough: Record<string, { confirmed: number; newer: number }>;
};
const payload = readFileSync(new URL(manifest.file, directory));
const snapshot = decodeStreetTrees(gunzipSync(payload), manifest);
const location = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] as [number, number] };

describe('Citywide street-tree snapshot', () => {
  it('ships a hashed snapshot and reconciles both citywide counts across five boroughs', () => {
    expect(createHash('sha256').update(payload).digest('hex')).toBe(manifest.sha256);
    expect(Object.keys(manifest.byBorough).sort()).toEqual(['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']);
    for (const key of ['confirmed', 'newer'] as const) {
      expect(Object.values(manifest.byBorough).reduce((sum, borough) => sum + borough[key], 0)).toBe(manifest.counts[key]);
    }
    expect(manifest.counts).toMatchObject({ confirmed: 684_720, newer: 1_873 });
  });

  it('preserves every tree field, street line and shoreline from the original citywide release', () => {
    const rows = createHash('sha256');
    const geometry = createHash('sha256').update(
      JSON.stringify([snapshot.species, snapshot.conditions, snapshot.land.map(({ polygon }) => polygon)]) + '\n');
    const fields = Buffer.alloc(13);
    let confirmed = 0, newer = 0;
    for (const [cell, group] of snapshot.cells) {
      rows.update('[' + cell + ']\n');
      const entries = [...snapshot.readCell(group)].sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
      for (const [id, x, y, species, condition, day] of entries) {
        fields.writeUInt32LE(id, 0);
        fields.writeUInt16LE(x, 4);
        fields.writeUInt16LE(y, 6);
        fields.writeUInt16LE(species, 8);
        fields.writeUInt8(condition, 10);
        fields.writeUInt16LE(day, 11);
        rows.update(fields);
        if (day) newer++;
        else confirmed++;
      }
    }
    const city = { west: -Infinity, south: -Infinity, east: Infinity, north: Infinity };
    for (const line of snapshot.streetsNear(city)) geometry.update(JSON.stringify(line) + '\n');
    expect({ confirmed, newer }).toEqual({ confirmed: 684_720, newer: 1_873 });
    // Digests taken from the pre-compression a35153cd24bf3bc4 release.
    expect(rows.digest('hex')).toBe('4e1db17cac6ea5233298a82143803e67be963a4a30bae48b52f0f28483cd97a0');
    expect(geometry.digest('hex')).toBe('16374fb07c8641ee1b4a2561e5e497a2c528c7390b104a908d54e2178774032f');
  });

  it('replays the independent 360 Adams St audit with no double-counted plantings', () => {
    const result = lookupStreetTrees(location, snapshot);
    expect(result.confirmed).toHaveLength(78);
    expect(result.newer).toHaveLength(7);
    expect(result.confirmed[0]).toMatchObject({ id: 3638886, species: expect.stringContaining('Ginkgo') });
    expect(result.common.map(({ count }) => count)).toEqual([27, 16, 11]);
    expect(result.newer.map(({ id }) => id).sort((a, b) => a - b)).toEqual([18212639, 18229688, 18229689, 18229690, 18229691, 18229692, 18229693]);
    expect(result.newer.every(({ planted }) => planted === '2026-12-04')).toBe(true);
    expect(new Set([...result.confirmed, ...result.newer].map(({ id }) => id)).size).toBe(85);
  });

  it.each([
    ['Richmond Hill Library', [-73.83170, 40.70088], 86, 6418016],
    ['Windsor Park Library', [-73.75557, 40.73453], 71, 4676784],
    ['Manhattan', [-73.98485, 40.74838], 36, 1430659],
  ] as const)('matches the independently checked NYC Parks records near %s', (label, [lon, lat], count, nearest) => {
    const result = lookupStreetTrees({ label, point: [lon, lat] }, snapshot);
    expect(result.confirmed).toHaveLength(count);
    expect(result.newer).toHaveLength(0);
    expect(result.confirmed[0].id).toBe(nearest);
    expect(result.streets.length).toBeGreaterThan(0);
  });

  it('rejects a truncated snapshot', () => {
    const raw = gunzipSync(payload);
    expect(() => decodeStreetTrees(raw.subarray(0, -1), manifest)).toThrow('Invalid street-tree snapshot');
  });

  it('waits for a geocoded street address before looking up trees', () => {
    expect(parseStreetTreeQuestion('What street trees near me?')).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseStreetTreeQuestion('What street trees near 360 Adams St?', location)).toEqual({ kind: 'ready', parameters: location });
    expect(parseStreetTreeQuestion('What street trees near 36 Exchange Place, Jersey City, NJ?')).toMatchObject({ kind: 'unsupported' });
  });
});
