import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { addressSlot, suggestQuestions } from '../capabilities/question-suggestions';
import { publicShareReplay } from '../shared-question';
import { nearbyTrafficCrashes, type CrashSnapshot } from './data';
import { crashExample, crashRecordUrl, parseTrafficCrashQuestion } from './query';

const folder = new URL('../../public/traffic-crashes/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('PROVENANCE.json', folder), 'utf8'));
const data: CrashSnapshot = JSON.parse(gunzipSync(readFileSync(new URL(manifest.asset, folder))).toString());
const location = { point: [-73.98921, 40.69390] as [number, number], label: '360 Adams St, Brooklyn 11201' };

describe('2025 traffic crashes', () => {
  it('finds 32 Brooklyn crashes and counts 34 people across 26 points', () => {
    const result = nearbyTrafficCrashes(data, { location, filter: 'cyclist' });
    expect(result).toMatchObject({ crashes: 32, cyclists: 34 });
    expect(result.points).toHaveLength(26);
    const all = result.points.flatMap(point => point.crashes);
    expect(new Set(all.map(row => row.id)).size).toBe(32);
    expect(all.every(row => row.cyclist >= 1)).toBe(true);
    expect(result.points[0]).toMatchObject({ label: 'ADAMS ST & JOHNSON ST' });
    expect(result.points.at(-1)).toMatchObject({ label: 'BERGEN ST & SMITH ST', crashes: [
      { id: 'e9054686f0b50677e7a882dbc3d9372c', date: '2025-02-27', cyclist: 1 },
      { id: 'd3ab753290a9941ee8875436910ecf0c', date: '2025-08-04', cyclist: 1 },
    ] });
  });

  it('filters pedestrian injuries and keeps the citywide coverage metadata', () => {
    expect(data.crashes).toHaveLength(12863);
    expect(new Set(data.crashes.map(row => row[5])).size).toBe(5);
    const pedestrians = nearbyTrafficCrashes(data, { location, filter: 'pedestrian' });
    expect(pedestrians.crashes).toBeGreaterThan(0);
    expect(pedestrians.points.every(point => point.crashes.every(crash => crash.pedestrian > 0))).toBe(true);
    const either = nearbyTrafficCrashes(data, { location, filter: 'either' });
    expect(either.crashes).toBeGreaterThan(pedestrians.crashes);
    expect(new Set(either.points.flatMap(point => point.crashes.map(crash => crash.id))).size).toBe(either.crashes);
  });

  it('routes, validates scope and uses only public crash IDs in source links', () => {
    expect(resolveCapability(crashExample, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'nypd.traffic_crashes' } });
    expect(suggestQuestions('traffic crash', 'neighborhood').some(suggestion => suggestion.area === 'traffic-crashes')).toBe(true);
    expect(parseTrafficCrashQuestion(crashExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseTrafficCrashQuestion(crashExample, location)).toMatchObject({ kind: 'ready', parameters: { filter: 'cyclist', location } });
    expect(parseTrafficCrashQuestion('Pedestrian injury crashes near 360 Adams St in 2025', location))
      .toMatchObject({ kind: 'ready', parameters: { filter: 'pedestrian' } });
    expect(parseTrafficCrashQuestion(crashExample.replace('2025', '2024'), location)).toMatchObject({ kind: 'unsupported' });
    expect(parseTrafficCrashQuestion(crashExample.replace('half a mile', 'two miles'), location)).toMatchObject({ kind: 'unsupported' });
    expect(parseTrafficCrashQuestion(crashExample.replace('half a mile', '1.5 miles'), location)).toMatchObject({ kind: 'unsupported' });
    expect(parseTrafficCrashQuestion(crashExample.replace('half a mile', 'a quarter-mile'), location)).toMatchObject({ kind: 'unsupported' });
    expect(parseTrafficCrashQuestion(crashExample.replace('half a mile', '0.5 miles'), location)).toMatchObject({ kind: 'ready' });
    const replay = { area: 'traffic-crashes', question: crashExample, place: location } as const;
    const share = publicShareReplay({ replay });
    expect(share.edit).toBe(true);
    expect(share.place).toBeUndefined();
    expect(share.question).not.toContain('360 Adams');
    const source = new URL(crashRecordUrl('e9054686f0b50677e7a882dbc3d9372c'));
    expect([...source.searchParams]).toEqual([['collision_id', 'e9054686f0b50677e7a882dbc3d9372c']]);
  });

  it.each([
    ['NYPD MVCs cyclists injured', 'cyclist'],
    ['ped injury MVCs', 'pedestrian'],
    ['People on foot and bike riders injured in MVCs', 'either'],
  ])('uses the same injury filter for %s and its suggestion', (draft, filter) => {
    const suggestion = suggestQuestions(draft, 'neighborhood')[0];
    expect(suggestion.area).toBe('traffic-crashes');
    for (const question of [draft + ' near ' + location.label + ' in 2025', suggestion.question.replace(addressSlot, location.label)]) {
      expect(parseTrafficCrashQuestion(question, location)).toMatchObject({ kind: 'ready', parameters: { location, filter } });
    }
    expect(suggestQuestions(draft + ' in 2024', 'neighborhood')).toEqual([]);
  });
});
