import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isNeighborhoodQuestion, lookupNeighborhood } from './lookup';
import type { BoundarySnapshot } from '../boundaries/types';
import type { NeighborhoodSnapshot } from './types';

const snapshot: NeighborhoodSnapshot = JSON.parse(readFileSync('public/neighborhood/slam-snapshot.json', 'utf8'));
const boundaries: BoundarySnapshot = JSON.parse(readFileSync('public/boundaries/districts.json', 'utf8'));

describe('local neighborhood lookup', () => {
  it('routes address record searches and preserves questions about legal rules', () => {
    expect(isNeighborhoodQuestion('What’s licensed or permitted near 375 Greenwich St, Manhattan?')).toBe(true);
    expect(isNeighborhoodQuestion('375 Greenwich Street, Manhattan')).toBe(true);
    expect(isNeighborhoodQuestion('Brooklyn Community District 4')).toBe(true);
    expect(isNeighborhoodQuestion('Do I need a permit for outdoor dining at 375 Greenwich St?')).toBe(false);
    expect(isNeighborhoodQuestion('What’s the law on cannabis near schools?')).toBe(false);
    expect(isNeighborhoodQuestion('What restrictions apply to liquor licenses near 375 Greenwich St, Manhattan?')).toBe(false);
    expect(isNeighborhoodQuestion('Who can get a cannabis license near 375 Greenwich St, Manhattan?')).toBe(false);
    expect(isNeighborhoodQuestion('Where is NYC Admin. Code § 27-2029?')).toBe(false);
  });

  it('recognizes walking-distance wording for the local license lookup', () => {
    for (const question of [
      'Are there active premises licenses within walking distance of 89-27 118 St, Queens?',
      'List business licenses within a short walk of 89-27 118 St.',
    ]) {
      expect(isNeighborhoodQuestion(question, false, false)).toBe(true);
      expect(lookupNeighborhood(question, snapshot).categories).toEqual(['business']);
    }
    expect(isNeighborhoodQuestion('What are the rules for premises licenses within walking distance of schools?', false, false)).toBe(false);
  });

  it('uses a real point, preserves record statuses and leaves district events without distance', () => {
    const result = lookupNeighborhood('What’s licensed or permitted near 375 Greenwich Street, Manhattan?', snapshot);
    expect(result).toMatchObject({ kind: 'address', radiusMeters: 305, district: { id: 'mn-cd1' } });
    expect(result.center).toHaveLength(2);
    expect(result.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'liquor_pending:NA-0340-26-134452', status: 'Pending application', distanceMeters: 0 }),
      expect.objectContaining({ category: 'dining', name: 'LOCANDA VERDE' }),
      expect.objectContaining({ category: 'cannabis', name: 'PACIFIC PALMS GROUP LLC' }),
      expect.objectContaining({ category: 'events', status: 'Permitted event' }),
    ]));
    for (const record of result.records) {
      if (record.category === 'events') expect(record.distanceMeters).toBeUndefined();
      else expect(record.distanceMeters).toBeLessThanOrEqual(305);
    }
  });

  it('filters pending applications and can browse a covered district without a fabricated location', () => {
    const pending = lookupNeighborhood('Pending liquor applications in Manhattan Community District 1', snapshot);
    expect(pending.kind).toBe('district');
    expect(pending.total).toBeGreaterThan(0);
    expect(pending.records.every(record => record.id.startsWith('liquor_pending:') && record.distanceMeters === undefined)).toBe(true);
    const events = lookupNeighborhood('Street events in Brooklyn Community District 4', snapshot);
    expect(events).toMatchObject({ kind: 'district', district: { id: 'bk-cd4' }, categories: ['events'] });
    expect(events.records.length).toBeGreaterThan(0);
  });

  it('uses the directory to explain coverage for a named neighborhood', () => {
    const question = 'Are any SLAM records for street events available around Oakland Gardens?';
    expect(isNeighborhoodQuestion(question)).toBe(true);
    expect(lookupNeighborhood(question, snapshot)).toMatchObject({ kind: 'unmatched', records: [],
      detail: 'Oakland Gardens is listed in Queens Community District 11. SLAM’s six-district snapshot does not cover this neighborhood.' });
    expect(lookupNeighborhood('Show street events near Bushwick, Brooklyn.', snapshot)).toMatchObject({
      kind: 'district', district: { id: 'bk-cd4' }, categories: ['events'],
    });
    expect(isNeighborhoodQuestion('Can I legally host a street fair around Oakland Gardens?')).toBe(false);
  });

  it('asks which location to use and distinguishes missing coverage from zero records', () => {
    const result = lookupNeighborhood('Outdoor dining near 375 Greenwich St or 30 Broad St?', snapshot);
    expect(result.kind).toBe('ambiguous');
    expect(result.records).toEqual([]);
    expect(result.choices).toHaveLength(2);
    const choice = result.choices?.find(item => item.label.includes('375'));
    expect(lookupNeighborhood(choice!.query, snapshot)).toMatchObject({ kind: 'address', categories: ['dining'] });
    expect(lookupNeighborhood('375 Greenwich St, Queens', snapshot).kind).toBe('unmatched');
    expect(lookupNeighborhood('Licenses at 375 Greenwich St in Jersey City', snapshot).kind).toBe('unmatched');
    expect(lookupNeighborhood('Coffee near 999999 Greenwich Street, Manhattan Community District 1', snapshot).kind).toBe('unmatched');
  });

  it('handles a spelled-out numbered avenue in an address', () => {
    expect(lookupNeighborhood('362 Third Avenue, Manhattan 10016', snapshot)).toMatchObject({
      kind: 'address', district: { id: 'mn-cd6' },
    });
  });

  it('does not reuse a NYC street match for an explicitly out-of-city address', () => {
    for (const address of ['375 Greenwich St, NJ', '375 Greenwich St NJ', '375 Greenwich St., Philadelphia']) {
      expect(lookupNeighborhood(`What’s licensed near ${address}?`, snapshot)).toMatchObject({ kind: 'unmatched', records: [] });
    }
  });

  it('uses the community polygon and the confirmed point even when SLAM does not list the address', () => {
    const address = { streetAddress: '250 Greenwich St', borough: 'Manhattan', label: '250 Greenwich St, Manhattan',
      point: [-74.012, 40.7133] as [number, number] };
    const withoutAddress: NeighborhoodSnapshot = { ...snapshot, districts: snapshot.districts.map(district => ({ ...district,
      records: district.records.filter(record => !/\b250\s+Greenwich\b/i.test(record.address ?? '')) })) };
    const question = 'What’s licensed near 250 Greenwich St, Manhattan?';
    expect(lookupNeighborhood(question, withoutAddress).kind).toBe('unmatched');
    const result = lookupNeighborhood(question, withoutAddress, { address, boundaries });
    expect(result).toMatchObject({ kind: 'address', district: { id: 'mn-cd1' }, title: address.label, center: [40.7133, -74.012] });
    expect(result.total).toBeGreaterThan(0);
  });

  it('distinguishes a confirmed address outside SLAM coverage from a covered empty result', () => {
    const address = { streetAddress: '350 5th Ave', borough: 'Manhattan', label: '350 5th Ave, Manhattan',
      point: [-73.985656, 40.748441] as [number, number] };
    expect(lookupNeighborhood('What’s licensed near 350 5th Ave, Manhattan?', snapshot, { address, boundaries })).toMatchObject({
      kind: 'address', title: address.label, coverage: 'outside', otherDistrict: 'Manhattan Community District 5', total: 0,
    });
    const empty: NeighborhoodSnapshot = { ...snapshot, districts: snapshot.districts.map(district => ({ ...district, records: [] })) };
    const covered = { streetAddress: '250 Greenwich St', borough: 'Manhattan', label: '250 Greenwich St, Manhattan',
      point: [-74.012, 40.7133] as [number, number] };
    const result = lookupNeighborhood('What’s licensed near 250 Greenwich St, Manhattan?', empty, { address: covered, boundaries });
    expect(result).toMatchObject({ kind: 'address', district: { id: 'mn-cd1' }, total: 0 });
    expect(result.coverage).toBeUndefined();
  });

  it('inherits a covered district and selected filters and applies a calendar-year range to eligible dates', () => {
    const selected = lookupNeighborhood('Pending liquor applications in Manhattan Community District 1', snapshot);
    const result = lookupNeighborhood('Last year', snapshot, undefined, { districtId: selected.district?.id,
      inherited: selected.filters, year: 2025 });
    expect(result).toMatchObject({ kind: 'district', district: { id: 'mn-cd1' }, history: 'dated-records', filters: {
      categories: { value: ['liquor'], origin: 'inherited' }, liquor: { value: 'pending', origin: 'inherited' },
      period: { year: 2025, start: '2025-01-01', endExclusive: '2026-01-01', origin: 'selected' },
    } });
    expect(result.total).toBeGreaterThan(0);
    for (const record of result.records) {
      expect(record.dateLabel).toBe('Received');
      expect(record.date).toMatch(/^2025-/);
    }

    const differentFilter = lookupNeighborhood('Cannabis at the same address', snapshot, undefined, { districtId: 'mn-cd1', inherited: result.filters });
    expect(differentFilter.filters).toMatchObject({ categories: { value: ['cannabis'], origin: 'selected' }, period: { year: 2025, origin: 'inherited' } });
  });

  it('distinguishes unavailable history from a covered area with zero historical matches', () => {
    const unavailable = lookupNeighborhood('Active liquor near 375 Greenwich St, Manhattan last year', snapshot, undefined, { year: 2025 });
    expect(unavailable).toMatchObject({ kind: 'address', history: 'unavailable', total: 0 });
    expect(unavailable.records).toEqual([]);
    const emptyDistrict: NeighborhoodSnapshot = { ...snapshot, districts: snapshot.districts.map(district => district.id === 'mn-cd1'
      ? { ...district, records: [] } : district) };
    expect(lookupNeighborhood('Pending liquor in Manhattan Community District 1 last year', emptyDistrict, undefined, { year: 2025 }))
      .toMatchObject({ kind: 'district', district: { id: 'mn-cd1' }, history: 'dated-records', total: 0 });
  });
});
