import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { decodeRainGardenSnapshot, matchingRainGardens, rainGardenName, rainGardenPoints, rainGardenSetting, rainGardenSource,
  searchRainGardenSnapshot } from './data';
import { parseRainGardenQuestion, rainGardenExample, rainGardenQuestion, type GardenStage } from './query';

const manifest = JSON.parse(readFileSync('public/rain-gardens/PROVENANCE.json', 'utf8'));
const compact = JSON.parse(gunzipSync(readFileSync(`public/rain-gardens/${manifest.asset}`)).toString());
const snapshot = decodeRainGardenSnapshot(compact, manifest);
const boroughHall: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };

describe('Rain gardens in the local chat', () => {
  it('routes questions, suggestions, and a bare address in Rain gardens mode', () => {
    expect(suggestQuestions('rain gar', 'neighborhood')[0]?.area).toBe('rain-gardens');
    expect(resolveCapability(rainGardenExample, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'dep.rain_gardens' } });
    expect(resolveCapability('360 Adams St, Brooklyn', { area: 'rain-gardens' })).toMatchObject({ invocation: { id: 'dep.rain_gardens' } });
    const permitQuestion = 'Which NYC rules apply to rain garden permits near 360 Adams St?';
    for (const area of ['neighborhood', 'rain-gardens'] as const) {
      expect(resolveCapability(permitQuestion, { area })).toMatchObject({ invocation: { id: 'law.search' } });
    }
    expect(parseRainGardenQuestion(rainGardenExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseRainGardenQuestion('Are there rain gardens near 100 Broadway, Newark, NJ?')).toMatchObject({ kind: 'unsupported' });
  });

  it.each(['constructed', 'construction', 'design', 'upcoming', 'all'] as const)
    ('replays the %s filter from a shared question', stage => {
      expect(parseRainGardenQuestion(rainGardenQuestion(boroughHall.label, stage), boroughHall))
        .toEqual({ kind: 'ready', parameters: { location: boroughHall, stage } });
    });

  it('routes “locate” and “by” to the constructed installations at Eastern Parkway', () => {
    const question = 'Locate city rain gardens by 200 Eastern Pkwy.';
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'dep.rain_gardens' } });
    expect(resolveCapability('Are there city rain gardens by 200 Eastern Pkwy?', { area: 'neighborhood' }))
      .toMatchObject({ invocation: { id: 'dep.rain_gardens' } });
    const location: MapLocation = { label: '200 Eastern Pkwy, Brooklyn 11238', point: [-73.96368, 40.67135] };
    const request = parseRainGardenQuestion(question, location);
    if (request.kind !== 'ready') throw new Error('Expected an address lookup');
    const result = searchRainGardenSnapshot(snapshot, request.parameters);
    const constructed = matchingRainGardens(result.nearby, 'constructed');
    expect(constructed).toHaveLength(22);
    expect(matchingRainGardens(result.nearby, 'upcoming')).toHaveLength(0);
    expect(rainGardenSource(constructed[0].site).url).toBe('https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=104769');
  });

  it.each([
    ['1695 Seward Ave, Bronx', [-73.86844, 40.81867], 5, 185989],
    ['360 Adams St, Brooklyn', [-73.98921, 40.69390], 1, 142227],
    ['440 W 53 St, Manhattan', [-73.98936, 40.76601], 1, 142247],
    ['120-55 Queens Blvd, Queens', [-73.82821, 40.71364], 23, 124756],
    ['567 Tompkins Ave, Staten Island', [-74.07091, 40.61229], 4, 188326],
  ] as const)('reproduces the audited result for %s', (label, [lon, lat], count, id) => {
    const result = searchRainGardenSnapshot(snapshot, { location: { label, point: [lon, lat] }, stage: 'constructed' });
    const matches = matchingRainGardens(result.nearby, 'constructed');
    expect(matches).toHaveLength(count);
    expect(matches[0].site.id).toBe(id);
  });

  it('cites the audited on-site P.S. 261 installation and groups only coincident assets', () => {
    const stage: GardenStage = 'constructed';
    const result = searchRainGardenSnapshot(snapshot, { location: boroughHall, stage });
    expect(result.sourceDate).toBe('2026-12-02');
    const [first] = matchingRainGardens(result.nearby, stage);
    expect(first.distance).toBeCloseTo(.4481, 4);
    expect(rainGardenName(first.site)).toBe('P.S. 261');
    expect(rainGardenSetting(first.site)).toBe('School-site installation');
    expect(rainGardenSource(first.site).url).toBe('https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=142227');
    const samePoint = { ...first, site: { ...first.site, id: 1 } };
    expect(rainGardenPoints([first, samePoint])).toEqual([{ id: first.site.point.join(','), point: first.site.point, matches: [first, samePoint] }]);
  });

  it('separates the Boerum Park construction result from constructed rain gardens', () => {
    const result = searchRainGardenSnapshot(snapshot, { location: { label: '314 Pacific St, Brooklyn', point: [-73.98814, 40.68732] }, stage: 'construction' });
    expect(matchingRainGardens(result.nearby, 'constructed')).toHaveLength(11);
    expect(matchingRainGardens(result.nearby, 'construction').map(({ site }) => site.id)).toEqual([106046]);
    expect(matchingRainGardens(result.nearby, 'upcoming').map(({ site }) => site.id)).toEqual([106046]);
    expect(matchingRainGardens(result.nearby, 'design')).toEqual([]);
  });
});
