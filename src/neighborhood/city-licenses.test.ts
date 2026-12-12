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

test('scopes specific searches and keeps dated queries on the historical path', () => {
  const query = `Show outdoor dining licenses near ${location.label}`;
  expect(selectCityLicenseCategories(query, lookupNeighborhood(query, slam, confirmed))).toEqual(['dining']);
  const historical = `What was licensed near ${location.label} in 2025?`;
  expect(selectCityLicenseCategories(historical, lookupNeighborhood(historical, slam, confirmed))).toEqual([]);
});

test('merges City and SLAM records within a covered district using one dining feed', () => {
  const covered: MapLocation = { label: '375 Greenwich St, Manhattan', point: [-74.01026, 40.71963] };
  const query = `What’s licensed near ${covered.label}?`;
  const inside = lookupNeighborhood(query, slam, { address: covered, boundaries });
  expect(inside.district?.id).toBe('mn-cd1');
  expect(inside.records.some(record => record.category === 'dining')).toBe(true);
  const categories = selectCityLicenseCategories(query, inside);
  expect(categories).toEqual(['business', 'dining']);
  const merged = addCityLicenseResults(inside, categories, city);
  const cityOnly = addCityLicenseResults({ ...inside, district: undefined, counts: {}, records: [], total: 0 }, categories, city);
  expect(merged.counts?.business).toBe(cityOnly.counts?.business);
  expect(merged.counts?.dining).toBe(cityOnly.counts?.dining);
  expect(merged.counts?.dining).toBeGreaterThan(0);
  expect(merged.records.filter(record => record.category === 'dining').every(record => record.id.startsWith('city-dining:'))).toBe(true);
  expect(merged.counts).toMatchObject({ liquor: inside.counts?.liquor, cannabis: inside.counts?.cannabis, events: inside.counts?.events });
  expect(merged.records.map(record => record.id)).toEqual(expect.arrayContaining(
    inside.records.filter(record => record.category !== 'dining').map(record => record.id),
  ));
  expect(merged.total).toBe(cityOnly.total + inside.total - (inside.counts?.dining ?? 0));
});

test.each<[string, MapLocation]>([
  ['Manhattan', { label: '350 5 Ave, Manhattan 10118', point: [-73.98485, 40.74838] }],
  ['Bronx', { label: '1 E 161 St, Bronx 10451', point: [-73.92742, 40.82881] }],
  ['Brooklyn', { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] }],
  ['Queens', location],
  ['Staten Island', { label: '10 Richmond Ter, Staten Island 10301', point: [-74.07572, 40.64227] }],
])('checks City licenses at a public address in %s', (_borough, address) => {
  const result = lookupNeighborhood(`${address.label}?`, slam, { address, boundaries });
  const categories = selectCityLicenseCategories(`${address.label}?`, result);
  expect(categories).toEqual(['business', 'dining']);
  const found = addCityLicenseResults(result, categories, city);
  expect(found.counts?.business).toBeGreaterThan(0);
  expect(found.records.some(record => record.id.startsWith('city-business:'))).toBe(true);
});

test('keeps City records available when SLAM or its boundary data cannot load', () => {
  for (const result of [
    lookupNeighborhood(question, undefined, confirmed),
    lookupNeighborhood(question, slam, { address: location }),
  ]) {
    expect(result).toMatchObject({ coverage: 'unavailable', location });
    const categories = selectCityLicenseCategories(question, result);
    expect(addCityLicenseResults(result, categories, city).records.length).toBeGreaterThan(0);
  }
});

test('skips City license data for an explicitly out-of-city address', () => {
  const query = 'What’s licensed near 123 Main St, Jersey City, NJ?';
  const result = lookupNeighborhood(query, slam);
  expect(result.kind).toBe('unmatched');
  expect(selectCityLicenseCategories(query, result)).toEqual([]);
});

test('preserves a true zero and retains the address for district maps', () => {
  const result = lookupNeighborhood(question, slam, confirmed);
  const noNearby = { ...city, records: city.records.filter(record => record.address.endsWith(', Staten Island')) };
  expect(addCityLicenseResults(result, ['business', 'dining'], noNearby)).toMatchObject({
    location, total: 0, records: [], cityLicenses: { state: 'ready' },
  });
});
