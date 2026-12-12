import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { MapLocation } from '../addresses/types';
import type { BoundarySnapshot } from '../boundaries/types';
import { addCityLicenseResults, selectCityLicenseCategories, type CityLicenseSnapshot } from './city-licenses';
import { lookupNeighborhood } from './lookup';
import type { NeighborhoodSnapshot } from './types';

const slam = JSON.parse(readFileSync('public/neighborhood/slam-snapshot.json', 'utf8')) as NeighborhoodSnapshot;
const boundaries = JSON.parse(readFileSync('public/boundaries/districts.json', 'utf8')) as BoundarySnapshot;
const city = JSON.parse(readFileSync('public/neighborhood/city-licenses.json', 'utf8')) as CityLicenseSnapshot;
const location: MapLocation = { label: '89-11 Merrick Blvd, Queens 11432', point: [-73.79503, 40.70766] };
const confirmed = { address: location, boundaries };
const question = `What's licensed near ${location.label}?`;

test('uses both City sources at a confirmed address outside SLAM coverage', () => {
  const result = lookupNeighborhood(question, slam, confirmed);
  expect(result).toMatchObject({ coverage: 'outside', otherDistrict: 'Queens Community District 12', total: 0 });
  const categories = selectCityLicenseCategories(question, result);
  expect(categories).toEqual(['business', 'dining']);
  const merged = addCityLicenseResults(result, categories, city);
  expect(merged.cityLicenses).toMatchObject({ state: 'ready' });
  expect(merged.location).toEqual(location);
  expect(merged.radiusMeters).toBe(305);
  expect(merged.total).toBeGreaterThan(0);
  expect(merged.records.some(record => record.category === 'business' && record.status === 'Active')).toBe(true);
  expect(merged.records.every(record => record.distanceMeters !== undefined && record.distanceMeters <= 305)).toBe(true);
  expect(merged.records.every(record => new URL(record.sourceUrl).hostname === 'data.cityofnewyork.us')).toBe(true);
});

test.each(['liquor licenses', 'cannabis licenses', 'street events', 'building permits', 'pending licenses'])(
  'does not substitute City records for %s', subject => {
    const query = `Show ${subject} near ${location.label}`;
    expect(selectCityLicenseCategories(query, lookupNeighborhood(query, slam, confirmed))).toEqual([]);
  },
);

test('scopes specific searches, and preserves SLAM for covered areas and historical questions', () => {
  const query = `Show outdoor dining licenses near ${location.label}`;
  expect(selectCityLicenseCategories(query, lookupNeighborhood(query, slam, confirmed))).toEqual(['dining']);
  const historical = `What was licensed near ${location.label} in 2025?`;
  expect(selectCityLicenseCategories(historical, lookupNeighborhood(historical, slam, confirmed))).toEqual([]);
  const covered: MapLocation = { label: '375 Greenwich St, Manhattan', point: [-74.01, 40.72] };
  const downtown = `What’s licensed near ${covered.label}?`;
  const inside = lookupNeighborhood(downtown, slam, { address: covered, boundaries });
  expect(inside.district?.id).toBe('mn-cd1');
  expect(selectCityLicenseCategories(downtown, inside)).toEqual([]);
});

test('preserves a true zero and retains the address for district maps', () => {
  const result = lookupNeighborhood(question, slam, confirmed);
  const noNearby = { ...city, records: city.records.filter(record => record.address.endsWith(', Staten Island')) };
  expect(addCityLicenseResults(result, ['business', 'dining'], noNearby)).toMatchObject({
    location, total: 0, records: [], cityLicenses: { state: 'ready' },
  });
});
