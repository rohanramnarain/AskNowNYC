import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findAddressSpan } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import type { BoundarySnapshot } from '../boundaries/types';
import { capabilities, resolveCapability } from '../capabilities/registry';
import { lookupFood, type FoodSnapshot } from './data';
import { parseFoodQuestion } from './query';
import { foodSnapHandoff } from './snap';

const load = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../public/${path}`, import.meta.url), 'utf8'));
const manifest = load<{ file: string }>('foodscape/PROVENANCE.json');
const data = load<FoodSnapshot>(`foodscape/${manifest.file}`);
const boundaries = load<BoundarySnapshot>('boundaries/districts.json');
const nearby = 'Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays?';
const center: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };

function query(question: string, location?: MapLocation) {
  const outcome = parseFoodQuestion(question, location);
  if (outcome.kind !== 'ready') throw new Error(outcome.message);
  return lookupFood(data, boundaries, outcome.request);
}

describe('Foodscape search', () => {
  it('routes the example through chat and keeps legal questions on the law path', () => {
    expect(resolveCapability(nearby, { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'foodscape.nearby' } });
    expect(resolveCapability('Does a food pantry need a license?', { area: 'foodscape' })).toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
    expect(resolveCapability('Brooklyn CD 16', { area: 'foodscape' })).toMatchObject({ kind: 'ready', invocation: { id: 'foodscape.nearby' } });
    expect(resolveCapability('What’s licensed near 375 Greenwich St?', { area: 'foodscape' })).toMatchObject({ kind: 'ready', invocation: { id: 'neighborhood.records' } });
    expect(capabilities['foodscape.nearby'].templates[0].label).toBe(nearby);
  });

  it('returns three listings in independent City source order and retains the first site’s Saturdays', () => {
    const result = query(nearby, center);
    expect(result.matches.map(({ site }) => site.id)).toEqual([463, 272, 167]);
    expect(result.matches[0].distance).toBeCloseTo(.687, 2);
    expect(result.matches[0].matching[0].schedule).toMatchObject({
      confirm: true, weeks: { 5: [2, 3, 4] },
    });
    expect(result.matches[0].matching[0].schedule.days[5]).toEqual([[540, 630]]);
  });

  // Independent HRA rows joined to full NYC Planning 26c boundaries.
  it.each([['Bronx', 9, 4, 2], ['Brooklyn', 17, 10, 76], ['Manhattan', 10, 3, 214],
    ['Queens', 3, 3, 33], ['Staten Island', 1, 4, 434]])('matches the City records for %s CD %i', (borough, district, count, id) => {
    const result = query(`Which food pantries are open on Saturday in ${borough} CD ${district}?`);
    expect(result.matches).toHaveLength(count);
    expect(result.matches.some(row => row.site.id === id)).toBe(true);
  });

  it('keeps a published day with contradictory hours out of confirmed schedule results', () => {
    const result = query('Which food pantries in Brooklyn CD 16 are open Saturdays?');
    expect(result.matches).toHaveLength(7);
    expect(result.unknown.map(({ site }) => site.id)).toEqual([91]);
    expect(result.shown.at(-1)?.site.name).toBe('LITTLE JERUSALEM HOUSE OF PRAYER');
  });

  it('keeps pantry and meal schedules distinct and checks the time against the intended service', () => {
    const result = query('Find community kitchens near 360 Adams St on Monday at 9:30 AM', center);
    expect(result.matches.find(item => item.site.id === 463)?.matching.map(item => item.kind)).toEqual(['kitchen']);
    expect(query('Find community kitchens near 360 Adams St on Monday at 10 AM', center).matches.some(item => item.site.id === 463)).toBe(false);
  });

  it('asks for unresolved or ambiguous locations and for incomplete clock times', () => {
    expect(parseFoodQuestion(nearby)).toMatchObject({ kind: 'detail', message: /couldn’t confirm/ });
    expect(parseFoodQuestion('Find food pantries in Community District 4')).toMatchObject({ kind: 'detail', message: /borough and district/ });
    expect(parseFoodQuestion('Find food pantries in Brooklyn CD 4 or Queens CD 4')).toMatchObject({ kind: 'detail', message: /Which NYC community district/ });
    expect(parseFoodQuestion('Find a pantry in Brooklyn CD 4 on Saturday at 10')).toMatchObject({ kind: 'detail', message: /AM or PM/ });
  });
});

describe('pantry lookup with SNAP application help', () => {
  it.each([
    ['en', 'Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays, and how do I apply for SNAP?'],
    ['es', '¿Qué despensas de alimentos cerca de 360 Adams St, Brooklyn, atienden los sábados y cómo solicito SNAP?'],
  ])('keeps location and Saturday filters in %s', (language, question) => {
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'foodscape.nearby' } });
    expect(parseFoodQuestion(question, center)).toMatchObject({ kind: 'ready', snapLanguage: language, request: {
      area: { kind: 'address', location: center }, services: ['pantry'], days: [5], dateSensitive: false,
    } });
    expect(query(question, center).matches.map(({ site }) => site.id)).toEqual([463, 272, 167]);
    expect(parseFoodQuestion(question)).toMatchObject({ kind: 'detail', snapLanguage: language });
  });

  it('handles a partial Spanish address and a Spanish clock time', () => {
    const prefix = '¿Qué despensas cerca de 360 Adam';
    expect(findAddressSpan(prefix + ' atienden los sábados y cómo solicito SNAP?', prefix.length)?.text).toBe('360 Adam');
    const question = '¿Qué despensas cerca de 360 Adams St, Brooklyn, atienden el sábado a las 11 a. m. y cómo solicito SNAP?';
    expect(parseFoodQuestion(question, center)).toMatchObject({ request: { days: [5], minute: 660 } });
    expect(query(question, center).matches.map(({ site }) => site.id)).toEqual([272, 167]);
  });

  it('allows reversed clauses without treating SNAP-only or legal questions as pantry lookups', () => {
    expect(foodSnapHandoff(`How do I apply for SNAP? ${nearby}`)).toEqual({ pantry: nearby, language: 'en' });
    expect(foodSnapHandoff('How do I apply for SNAP?')).toBeUndefined();
    expect(foodSnapHandoff('Does a food pantry need a license, and how do I apply for SNAP?')).toBeUndefined();
    expect(foodSnapHandoff(nearby)).toBeUndefined();
  });
});
