import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { MapLocation } from '../addresses/types';
import { isStormwaterQuestion, parseStormwaterQuestion } from './query';
import { lookupStormwater, type StormwaterGeometry } from './data';
import { openStormwaterPack, type Box } from './flood-pack';
import { publicShareReplay, readSharedQuestion, type SharedQuestion } from '../shared-question';

const scale = 1e9;
const west = -74 * scale;
const south = 40.7 * scale;
const size = 200_000;
const rectangle = (x: number, y: number, span: number) => [x, y, span, 0, 0, span, -span, 0, 0, -span];
const location = (x: number, y: number): MapLocation => ({
  label: 'Test NYC address', point: [(west + x) / scale, (south + y) / scale],
});
const depth1: StormwaterGeometry['lookup'][number] = [1, [west, south, west + size, south + size],
  [rectangle(west, south, size), rectangle(west + 50_000, south + 50_000, 70_000)]];
const depth2: StormwaterGeometry['lookup'][number] = [2, [west + 2 * size, south, west + 3 * size, south + size],
  [rectangle(west + 2 * size, south, size)]];
const data: StormwaterGeometry = { schema: 1, lookupScale: scale, displayScale: scale, lookup: [depth1, depth2], display: [depth1] };
const lookup = (x: number, y: number) => lookupStormwater(data, location(x, y), '2025-04-22');

describe('stormwater snapshot', () => {
  it('preserves all original lookup and display polygons, including fractional rings', () => {
    const manifest = JSON.parse(readFileSync('public/stormwater/PROVENANCE.json', 'utf8'));
    const file = readFileSync('public/stormwater/' + manifest.file);
    const raw = gunzipSync(file);
    expect(file.length).toBe(manifest.bytes);
    expect(raw.length).toBe(manifest.decodedBytes);
    expect(createHash('sha256').update(file).digest('hex')).toBe(manifest.sha256);
    expect(createHash('sha256').update(raw).digest('hex')).toBe(manifest.decodedSha256);
    const pack = openStormwaterPack(raw, manifest.counts);
    const all: Box = [-Infinity, -Infinity, Infinity, Infinity];
    // Polygon digests from the December 13 JSON release, in its original order.
    for (const [layer, expected] of [
      ['lookup', 'e65b60295a7b4f798a469cd5a6eddc8da6e3217a36b55c2067ec05e0e4445c9c'],
      ['display', '796f05fc4bfa2df0739e52f059bd66c81d21668b1b8bbc79c8af70e9b1582ef1'],
    ] as const) {
      const digest = createHash('sha256');
      let count = 0;
      for (const polygon of pack.polygons(layer, all)) {
        digest.update(JSON.stringify(polygon) + '\n');
        count++;
      }
      expect(count).toBe(24_998);
      expect(digest.digest('hex')).toBe(expected);
    }
  });

  it('uses the exact lookup geometry for both bands independently of the display geometry', () => {
    expect(lookup(25_000, 160_000)).toMatchObject({ band: 1, nearEdge: false });
    expect(lookup(500_000, 70_000)).toMatchObject({ band: 2, nearEdge: false });
    expect(lookup(500_000, 70_000).overlays[1].polygons).toEqual([]);
  });

  it('honors polygon holes and treats missing coverage as an absent band', () => {
    expect(lookup(85_000, 85_000)).toMatchObject({ band: null, nearEdge: false });
    expect(lookup(800_000, 800_000)).toMatchObject({ band: null, nearEdge: false });
  });

  it('identifies uncertainty on either side of a depth boundary', () => {
    expect(lookup(1_000, 80_000).nearEdge).toBe(true);
    expect(lookup(-1_000, 80_000).nearEdge).toBe(true);
    expect(lookup(50_000, 65_000).nearEdge).toBe(true);
  });

  it('routes practical map questions and separates live inquiries from the snapshot', () => {
    expect(isStormwaterQuestion('Does the City’s stormwater map show flooding around 360 Adams St?')).toBe(true);
    expect(isStormwaterQuestion('What does the law require landlords to disclose about flood risk?')).toBe(false);
    expect(parseStormwaterQuestion('Show me the stormwater map', {}).kind).toBe('clarify');
    expect(parseStormwaterQuestion('Is it flooding right now near 360 Adams St?', { address: location(1, 1) }).kind).toBe('unsupported');
    expect(parseStormwaterQuestion('Show flood risk near 2000 Broadway, Manhattan', { address: location(1, 1) }).kind).toBe('ready');
  });

  it('omits the exact point by default and requires a point to reopen a stormwater result', () => {
    const exact: SharedQuestion = { area: 'stormwater', question: 'Show the stormwater map at 360 Adams St.',
      place: location(1, 1) };
    const hash = (value: unknown) => '#question-v1=' + encodeURIComponent(JSON.stringify(value));
    expect(readSharedQuestion(hash(exact))).toEqual(exact);
    const draft = publicShareReplay({ replay: exact });
    expect(readSharedQuestion(hash(draft))).toEqual({ area: 'stormwater',
      question: 'Does the City’s stormwater map show flooding around [NYC address]?', edit: true });
    expect(readSharedQuestion(hash({ ...exact, edit: true }))).toBeUndefined();
    expect(readSharedQuestion(hash({ ...exact, place: undefined }))).toBeUndefined();
  });
});
