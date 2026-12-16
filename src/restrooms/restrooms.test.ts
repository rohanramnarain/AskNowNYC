import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { isScheduledOpen, matchingRestrooms, restroomHours, restroomMapPoints, restroomSiteSources, searchRestroomSnapshot, type RestroomSite } from './data';
import { parseRestroomQuestion, restroomDraft, restroomExample, restroomQuestion, type RestroomQuery } from './query';

const manifest = JSON.parse(readFileSync(resolve('public/restrooms/PROVENANCE.json'), 'utf-8'));
const snapshot = JSON.parse(gunzipSync(readFileSync(resolve('public/restrooms', manifest.asset))).toString());
const boroughHall = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.6939] as [number, number] };
const filters = { wheelchair: true, changing: true };
const noFilters = { wheelchair: false, changing: false };
const site = (name: string): RestroomSite => snapshot.restrooms.find((entry: RestroomSite) => entry.facility_name === name);

describe('public restroom routing and lookup', () => {
  it('suggests and routes public restroom questions, address-only inputs, and explicit playground or law questions', () => {
    expect(suggestQuestions('public bathroom', 'neighborhood').some(item => item.question === restroomDraft)).toBe(true);
    expect(resolveCapability(restroomExample, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'operations.public_restrooms' } });
    expect(resolveCapability(boroughHall.label, { area: 'restrooms' })).toMatchObject({ kind: 'ready', invocation: { id: 'operations.public_restrooms' } });
    expect(resolveCapability('Which playgrounds with public restrooms are near 360 Adams St?', { area: 'playgrounds' })).toMatchObject({ kind: 'ready', invocation: { id: 'playgrounds.nearby' } });
    expect(resolveCapability('What laws require a business to have a public restroom?', { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
  });

  it('round trips shared filters and asks for a street address when missing', () => {
    const asOf = new Date('2026-12-16T18:33:00Z');
    expect(parseRestroomQuestion(restroomQuestion(boroughHall.label, filters, true), boroughHall, asOf)).toEqual({
      kind: 'ready', parameters: { location: boroughHall, filters, time: { weekday: 'Wednesday', minute: 813 } },
    });
    expect(parseRestroomQuestion(restroomDraft)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseRestroomQuestion('Which bathrooms are open at 7 p.m. near 360 Adams St?', boroughHall)).toMatchObject({ kind: 'unsupported' });
    expect(parseRestroomQuestion('Find public restrooms near 1 Newark Ave, Jersey City, NJ')).toMatchObject({ kind: 'unsupported' });
  });

  it('finds Columbus Park Modular first with the audited hours and removes the closure and inaccessible matches', () => {
    const request: RestroomQuery = { location: boroughHall, filters };
    const result = searchRestroomSnapshot(snapshot, request);
    expect(result.nearby).toHaveLength(7);
    expect(matchingRestrooms(result.nearby, noFilters)).toHaveLength(6);
    const matching = matchingRestrooms(result.nearby, filters);
    expect(matching.map(({ site }) => site.facility_name)).toEqual([
      'Columbus Park Modular', 'Brooklyn Heights Library, BPL', 'Center for Brooklyn History, BPL', 'Cadman Plaza Park',
    ]);
    expect(restroomHours(matching[0].site)).toBe('7 a.m. to 10 p.m. daily');
    expect(restroomSiteSources(matching[0].site)[0].url).toBe('https://portal.311.nyc.gov/article/?kanumber=KA-03748');
  });

  it('keeps distinct colocated facilities on a single map point and retains both source IDs for grouped rows', () => {
    const matches = [site('Catbird Playground'), site('Carl Schurz Main Lawn')].map(site => ({ site, distance: 0.1 }));
    expect(restroomMapPoints(matches)).toEqual([{ id: '-73.945,40.77358', coordinates: [-73.945, 40.77358], matches }]);
    expect(restroomSiteSources(site('Ancient Playground'))).toHaveLength(2);
  });

  it('keeps unknowns out of accessibility filters and honors changing-table qualifiers', () => {
    const sample = site('Columbus Park Modular');
    const match = (site: RestroomSite) => ({ site, distance: 0.1 });
    expect(matchingRestrooms([match({ ...sample, accessibility: undefined }), match({ ...sample, accessibility: 'Partially Accessible' }),
      match({ ...sample, changing_stations: undefined }), match({ ...sample, changing_stations: '"Yes, in women’s restroom only"' })], filters))
      .toHaveLength(1);
  });

  it('honors a published daily or weekday window and withholds ambiguous schedules and seasonal or closed listings', () => {
    const sample = site('Columbus Park Modular');
    const at = (minute: number) => ({ weekday: 'Wednesday', minute });
    expect(isScheduledOpen(sample, at(420))).toBe(true);
    expect(isScheduledOpen(sample, at(1320))).toBe(false);
    expect(isScheduledOpen(site('Brooklyn Heights Library, BPL'), at(720))).toBe(true);
    expect(isScheduledOpen(site('Cadman Plaza Park'), at(720))).toBe(false);
    expect(isScheduledOpen({ ...sample, open: 'Seasonal' }, at(720))).toBe(false);
    expect(isScheduledOpen({ ...sample, status: 'Closed for Construction' }, at(720))).toBe(false);
    expect(isScheduledOpen({ ...sample, hours_of_operation: undefined }, at(720))).toBe(false);
  });
});
