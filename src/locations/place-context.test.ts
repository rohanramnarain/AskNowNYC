import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import type { BoundaryResult } from '../boundaries/types';
import type { NeighborhoodResult } from '../neighborhood/types';
import { acceptBoundaryPlace, acceptNeighborhoodPlace, inheritNeighborhoodFilters, lastCalendarYear, placeFollowUp, retainLocation, selectPlaceCategory } from './place-context';

const point: MapLocation = { label: '375 Greenwich St, Manhattan', point: [-74.01007, 40.71962] };
const boundary: BoundaryResult = { kind: 'address', title: point.label, point: point.point, layerId: 'council',
  regionId: '1', matches: [{ layerId: 'council', regionId: '1' }], snapshot: {
    schema: 1, snapshotDate: '2026-11-02', layers: [{ id: 'council', label: 'City Council districts', sourceUrl: 'https://data.cityofnewyork.us/',
      regions: [{ id: '1', name: 'City Council District 1', polygons: [] }] }],
  } };
const activity: NeighborhoodResult = { kind: 'address', location: point, title: point.label, snapshotDate: '2026-12-10',
  district: { id: 'mn-cd1', name: 'Manhattan Community District 1', url: 'https://slam.beta.nyc/mn-cd1/' },
  categories: ['liquor'], records: [], total: 0, filters: { categories: { value: ['liquor'], origin: 'selected' }, liquor: { value: 'all', origin: 'default' } } };

describe('local place context', () => {
  it('recognizes named follow-ups and computes the last calendar year in NYC', () => {
    expect(placeFollowUp('What about last year?')).toEqual({ reusePlace: false, lastYear: true, bare: true });
    expect(placeFollowUp('Show City Council districts for that address.')).toEqual({ reusePlace: true, lastYear: false, bare: false });
    expect(placeFollowUp('Same address')).toEqual({ reusePlace: true, lastYear: false, bare: true });
    expect(placeFollowUp('What does the law say?')).toEqual({ reusePlace: false, lastYear: false, bare: false });
    expect(lastCalendarYear(new Date('2027-01-01T04:59:59Z'))).toBe(2025);
    expect(lastCalendarYear(new Date('2027-01-01T05:00:00Z'))).toBe(2026);
  });

  it('retains the selected point, filter and source-specific districts across map types', () => {
    const selected = retainLocation(undefined, point, 'selected');
    const fromNeighborhood = acceptNeighborhoodPlace(selected, activity);
    const fromBoundaries = acceptBoundaryPlace(fromNeighborhood, boundary);
    expect(fromBoundaries).toMatchObject({ location: point, origin: 'selected', area: 'boundaries',
      neighborhoodDistrictId: 'mn-cd1', filters: activity.filters, districts: [
        { id: '1', layer: 'council', source: 'boundaries', date: '2026-11-02' },
        { id: 'mn-cd1', layer: 'community', source: 'slam', date: '2026-12-10' },
      ] });
    expect(inheritNeighborhoodFilters(fromBoundaries, point)).toEqual(activity.filters);
    const withChip = selectPlaceCategory(fromBoundaries, 'events');
    expect(withChip?.filters?.categories).toEqual({ value: ['events'], origin: 'selected' });
    expect(selectPlaceCategory(withChip, 'all', activity.filters)?.filters?.categories).toEqual(activity.filters?.categories);
  });

  it('discards dependent context when a new point or incompatible region is selected', () => {
    const previous = acceptNeighborhoodPlace(undefined, activity);
    const nextPoint: MapLocation = { label: '30 Broad St, Manhattan', point: [-74.011, 40.706] };
    expect(inheritNeighborhoodFilters(previous, nextPoint)).toBeUndefined();
    expect(retainLocation(previous, nextPoint, 'resolved')).toEqual({ label: nextPoint.label, location: nextPoint, origin: 'resolved', districts: [] });
    const next = acceptBoundaryPlace(previous, { ...boundary, kind: 'region', title: 'City Council District 1', point: undefined });
    expect(next?.location).toBeUndefined();
    expect(next?.filters).toBeUndefined();
    expect(next?.neighborhoodDistrictId).toBeUndefined();
    expect(acceptBoundaryPlace(previous, { ...boundary, kind: 'overview' })).toBeUndefined();
  });

  it('can retain a covered district independently of any street address', () => {
    const place = acceptNeighborhoodPlace(undefined, { ...activity, kind: 'district', title: 'Manhattan Community District 1', location: undefined });
    expect(place?.neighborhoodDistrictId).toBe('mn-cd1');
    expect(place?.location).toBeUndefined();
  });
});
