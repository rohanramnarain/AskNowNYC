import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import type { MapLocation } from '../addresses/types';
import { publicShareReplay, readSharedQuestion } from '../shared-question';
import { lookupRestaurants, type RestaurantSnapshot } from './data';
import { parseRestaurantQuestion, restaurantDraft, restaurantExample, restaurantNameExample } from './query';

const dir = new URL('../../public/restaurants/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('PROVENANCE.json', dir), 'utf8'));
const snapshot: RestaurantSnapshot = JSON.parse(gunzipSync(readFileSync(new URL(manifest.file, dir))).toString());
const adams: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };
const idOrder = ['41648183', '50046718', '50088736', '50174079', '50051766'];

function ask(question: string, location?: MapLocation) {
  const parsed = parseRestaurantQuestion(question, location);
  if (parsed.kind !== 'ready') throw new Error(`Restaurant query did not parse: ${JSON.stringify(parsed)}`);
  return lookupRestaurants(snapshot, parsed.parameters);
}

describe('citywide restaurant inspections', () => {
  it('keeps the audited permits and validated points across all five boroughs', () => {
    expect(new Set(snapshot.establishments.map(row => row.i)).size).toBe(31506);
    const mapped = snapshot.establishments.filter(row => row.p);
    expect(mapped).toHaveLength(30620);
    expect(new Set(mapped.map(row => row.b))).toEqual(new Set(['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island']));
  });

  it('keeps the five closest audited permits separate, including the four with one point', () => {
    const result = ask(restaurantExample, adams);
    expect(result.total).toBe(272);
    expect(result.matches.map(match => match.id)).toEqual(idOrder);
    expect(new Set(result.matches.slice(0, 4).map(match => match.point?.join(','))).size).toBe(1);
    expect(result.matches.map(match => match.status)).toEqual(['A', 'A', 'A', 'A', 'A']);
    expect(result.matches.map(match => match.gradeDate)).toEqual(['2026-06-26', '2026-09-23', '2026-02-02', '2026-01-16', '2026-01-27']);
  });

  it('keeps the pending and reopening dates, an older letter, and closures distinct', () => {
    const pending = ask('Which restaurants near 360 Adams St, Brooklyn, have a pending grade?', adams);
    expect(pending.matches[0]).toMatchObject({ id: '40679327', status: 'pending', notices: [['2026-10-14', 'reopened']] });
    const result = ask('What is the inspection grade for Empanada Loca Beer Garden?');
    expect(result.matches[0]).toMatchObject({ id: '50082440', status: 'closed', previousLetter: ['A', '2023-03-20', '2023-03-20'],
      notices: [['2024-11-19', 'closed']] });
    expect(ask('Which restaurants were closed near 360 Adams St, Brooklyn?', adams).matches.every(match => match.status === 'closed')).toBe(true);
    expect(ask('What is the restaurant inspection grade for Hana House / Bokki?').matches[0]).toMatchObject({ status: 'A', gradeDate: '2024-02-26',
      latestInspections: [['2025-05-28', expect.any(String), expect.any(String), 0, '', '']] });
  });

  it('keeps permit-only sites searchable by name', () => {
    expect(ask("Harry's Caribbean Soul Food").matches[0]).toMatchObject({ id: '50194086', status: 'ungraded', latestInspections: [] });
    const missing = snapshot.establishments.find(row => row.p === null && row.n && row.n.length > 4)!;
    const result = lookupRestaurants(snapshot, { name: missing.n, grade: 'all' });
    expect(result.matches).toContainEqual(expect.objectContaining({ id: missing.i, point: null }));
  });

  it('routes grade searches and keeps restaurant law questions in law search', () => {
    for (const question of [restaurantExample, restaurantNameExample, 'Which restaurants have a B grade near here?']) {
      expect(resolveCapability(question, { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'health.restaurant_grades' } });
    }
    expect(resolveCapability('What laws require restaurants to post grades?', { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: expect.stringMatching(/^law\./) } });
    expect(parseRestaurantQuestion('Find restaurant inspection grades near me.')).toMatchObject({ kind: 'clarify' });
    expect(parseRestaurantQuestion('Show restaurant grades near 360 Adams St, Brooklyn.')).toMatchObject({ kind: 'clarify' });
    expect(ask(restaurantNameExample).matches[0]?.id).toBe('50046718');
  });

  it('supports name-only share replays and redacts resolved addresses from the public draft', () => {
    const replay = { area: 'restaurants', question: restaurantNameExample } as const;
    const hash = (value: unknown) => '#question-v1=' + encodeURIComponent(JSON.stringify(value));
    expect(readSharedQuestion(hash(replay))).toEqual(replay);
    expect(publicShareReplay({ replay: { area: 'restaurants', question: restaurantExample, place: adams } }))
      .toEqual({ area: 'restaurants', question: restaurantDraft, place: undefined, edit: true });
  });
});
