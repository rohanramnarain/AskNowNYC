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
