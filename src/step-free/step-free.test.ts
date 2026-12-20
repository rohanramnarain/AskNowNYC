import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { publicShareReplay, readSharedQuestion } from '../shared-question';
import { lookupStepFree } from './data';
import { parseStepFreeQuestion, railwayExample, stationQuestion, stationsExample } from './query';

const fixtures = new URL('../../public/step-free/', import.meta.url);
const provenance = JSON.parse(readFileSync(new URL('PROVENANCE.json', fixtures), 'utf8'));
const snapshot: Parameters<typeof lookupStepFree>[0] = JSON.parse(gunzipSync(readFileSync(new URL(provenance.file, fixtures))).toString());
const adams: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };
const richmond: MapLocation = { label: '10 Richmond Ter, Staten Island 10301', point: [-74.07572, 40.64227] };
const east86: MapLocation = { label: '86 St and Lexington Ave, Manhattan', point: [-73.9557, 40.77949] };

function ask(question: string, location: MapLocation) {
  const parsed = parseStepFreeQuestion(question, location);
  if (parsed.kind !== 'ready') throw new Error(`Expected the station query to parse: ${question}`);
  return lookupStepFree(snapshot, parsed.parameters);
}

describe('step-free station search', () => {
  it('keeps every audited GTFS row and all five boroughs', () => {
    expect(snapshot.stations).toHaveLength(496);
    expect(new Set(snapshot.stations.map(station => station.stopId)).size).toBe(496);
    expect(new Set(snapshot.stations.filter(station => station.ada > 0).map(station => station.borough))).toEqual(new Set(['M', 'Bk', 'Bx', 'Q', 'SI']));
  });

  it.each([
    [stationsExample, 'manhattan'],
    ['Where can I catch a Brooklyn-bound 5 train without stairs near 360 Adams St, Brooklyn?', 'brooklyn'],
    ['Find step-free stations for 4/5 trains in both directions near 360 Adams St, Brooklyn.', 'both directions'],
  ])('matches Borough Hall 4/5 for %s', (question, direction) => {
    const result = ask(question, adams);
    expect(result.request.direction).toBe(direction);
    expect(result.request.routes).toEqual(direction === 'both directions' ? ['4', '5'] : [direction === 'manhattan' ? '4' : '5']);
    expect(result.matches[0]).toMatchObject({ id: 620, name: 'Borough Hall',
      services: [{ routes: ['4', '5'], departures: [{ label: 'Manhattan' }, { label: 'Brooklyn' }] }] });
    expect(result.matches[0].distance * 1609.344).toBeCloseTo(184, -1);
    expect(result.needsDirection).toBe(false);
  });

  it('filters the Court St R before grouping stations into complexes', () => {
    const direct = ask('Where can I catch an accessible R train near 360 Adams St, Brooklyn?', adams);
    expect(direct.matches[0]?.name).toBe('Jay St-MetroTech');
    expect(direct.matches.some(station => station.id === 620)).toBe(false);
    const all = ask('Find step-free subway stations near 360 Adams St, Brooklyn.', adams);
    expect(all.matches[0]).toMatchObject({ name: 'Borough Hall', services: [{ routes: ['2', '3'] }, { routes: ['4', '5'] }] });
  });

  it('shows the departing SIR service at St. George and does not invent a departure toward the terminal', () => {
    const result = ask(railwayExample, richmond);
    expect(result.matches[0]).toMatchObject({ name: 'St. George', services: [{ routes: ['SIR'],
      departures: [{ direction: 'southbound', label: 'South Shore' }] }] });
    expect(result.matches[0].distance * 1609.344).toBeCloseTo(240, -1);
    expect(result.matches.map(station => station.name)).toEqual(['St. George']);
    const north = ask('Show step-free St. George-bound Staten Island Railway stations near 10 Richmond Ter, Staten Island.', richmond);
    expect(north.matches).toHaveLength(0);
  });

  it('asks for direction near a one-way accessible platform and honors the local-only note', () => {
    const broad = ask('Find a step-free 6 train near Lexington Ave.', east86);
    expect(broad.matches[0]).toMatchObject({ name: '86 St', services: [{ routes: ['6'], notes: 'Uptown local only' }] });
    expect(broad.needsDirection).toBe(true);
    expect(ask('Find a step-free uptown 6 train.', east86).matches[0]?.id).toBe(397);
    expect(ask('Find a step-free downtown 6 train.', east86).matches.some(station => station.id === 397)).toBe(false);
    expect(ask('Find a step-free uptown 4 train.', east86).matches.some(station => station.id === 397)).toBe(false);
  });

  it('requires a published accessibility code even when both direction flags are present', () => {
    const result = ask(stationsExample, adams);
    const station = snapshot.stations.find(row => row.stopId === '423')!;
    const incomplete = { ...station, ada: undefined as unknown as typeof station.ada };
    expect(lookupStepFree({ ...snapshot, stations: [incomplete] }, result.request).matches).toEqual([]);
  });

  it('routes station questions and keeps live status and missing addresses separate', () => {
    for (const question of [stationsExample, railwayExample]) {
      expect(resolveCapability(question, { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'mta.step_free_stations' } });
    }
    expect(resolveCapability('360 Adams St, Brooklyn', { area: 'step-free' })).toMatchObject({ kind: 'ready', invocation: { id: 'mta.step_free_stations' } });
    expect(parseStepFreeQuestion('Find a wheelchair accessible station.')).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseStepFreeQuestion('Is the subway station elevator working right now?', adams)).toMatchObject({ kind: 'unsupported' });
  });

  it('routes the combined mobility suggestion and preserves the original point on replay', () => {
    const draft = stationQuestion('[NYC address]', { includeAmenities: true });
    for (const text of ['mobility journey', 'step-free stations, accessible bathrooms']) {
      expect(suggestQuestions(text, 'neighborhood')).toContainEqual({ area: 'step-free', question: draft });
    }
    const question = draft.replace('[NYC address]', adams.label);
    const result = ask(question, adams);
    expect(result.request.includeAmenities).toBe(true);
    expect(result.request.location).toEqual(adams);
    expect(stationQuestion('[NYC address]', result.request)).toBe(draft);
    expect(ask(stationsExample, adams).request.includeAmenities).toBe(false);
  });

  it('allows public restroom and seating terms alongside a specific step-free train', () => {
    const question = 'Find step-free 4/5 trains, accessible public restrooms and benches near 360 Adams St, Brooklyn.';
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'mta.step_free_stations' } });
    const result = ask(question, adams);
    expect(result.request).toMatchObject({ includeAmenities: true, routes: ['4', '5'] });
    expect(ask(stationQuestion(adams.label, result.request), adams).request).toEqual(result.request);
  });

  it('permits exact-address replay only with a location and removes it from the default share draft', () => {
    const replay = { area: 'step-free', question: stationsExample, place: adams } as const;
    const hash = (value: unknown) => '#question-v1=' + encodeURIComponent(JSON.stringify(value));
    expect(readSharedQuestion(hash(replay))).toEqual(replay);
    expect(readSharedQuestion(hash({ ...replay, place: undefined }))).toBeUndefined();
    expect(publicShareReplay({ replay })).toEqual({ area: 'step-free', question: 'Find step-free stations near [NYC address].', edit: true });
  });
});
