import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { bikeAddressDistrict, countBikeSummonses, type BikeManifest, type DistrictBackdrop, type DistrictCounts } from './data';
import { isBikeStatQuestion, parseBikeStatQuestion } from './query';
import type { BoundarySnapshot } from '../boundaries/types';

const asset = (path: string) => readFileSync(new URL(`../../public/${path}`, import.meta.url));
const manifest: BikeManifest = JSON.parse(asset('bikestat/PROVENANCE.json').toString());
const counts: Record<string, DistrictCounts> = JSON.parse(gunzipSync(asset(`bikestat/${manifest.assets.counts.file}`)).toString()).districts;
const backdrop: Record<string, DistrictBackdrop> = JSON.parse(gunzipSync(asset(`bikestat/${manifest.assets.map.file}`)).toString()).districts;
const boundaries: BoundarySnapshot = JSON.parse(asset('boundaries/districts.json').toString());
const regions = boundaries.layers.find(layer => layer.id === 'community')!.regions;
const annual = 'How many e-bike summonses were reported in Brooklyn Community District 4 in 2025?';
const address = { label: '350 5 Ave, Manhattan', point: [-73.9857, 40.7484] as [number, number] };

describe('BikeStat queries', () => {
  it('asks for a period on a request for summons numbers and keeps the vehicle and district', () => {
    const question = 'Can I get the e-bike summons numbers for Brooklyn CB 4?';
    expect(isBikeStatQuestion(question)).toBe(true);
    expect(parseBikeStatQuestion(question)).toEqual({ kind: 'ready', place: { districtId: '304' }, period: undefined, vehicle: 'EBIKE' });
    expect(parseBikeStatQuestion(question, { detail: { period: 'July 2025' } })).toMatchObject({
      kind: 'ready', place: { districtId: '304' }, period: { month: 7, year: 2025 }, vehicle: 'EBIKE',
    });
    expect(isBikeStatQuestion('Can I get an e-bike summons for riding on the sidewalk?')).toBe(false);
    expect(isBikeStatQuestion('Can I get my e-bike summons number?')).toBe(false);
  });
  it.each([
    [annual, '304', 2025, undefined, 'EBIKE'],
    ['Map e-scooter tickets in Queens CD 9 in March 2026', '409', 2026, 3, 'ESCOOTER'],
    ['BikeStat for Manhattan Community Board 6 in 2019-07', '106', 2019, 7, 'all'],
    ['Show bicycle summonses in Community District 3 in Staten Island in 2026', '503', 2026, undefined, 'BIKE'],
    ['Map moped summonses in Bronx CD 2 last year', '202', 2025, undefined, 'MOPED'],
    ['Count biking summonses for Queens Community District 2 in July 2025.', '402', 2025, 7, 'BIKE'],
  ])('routes and parses %s', (question, districtId, year, month, vehicle) => {
    expect(isBikeStatQuestion(question)).toBe(true);
    expect(parseBikeStatQuestion(question, {}, new Date('2026-12-12T12:00:00Z'))).toMatchObject({
      kind: 'ready', place: { districtId }, period: { year, ...(month !== undefined ? { month } : {}) }, vehicle,
    });
  });

  it('asks for a district and a date and carries the valid answer to each follow-up', () => {
    const question = 'Show me e-bike summonses in CD 4';
    expect(parseBikeStatQuestion(question)).toMatchObject({ kind: 'clarify', missing: 'district' });
    expect(parseBikeStatQuestion(question, { detail: { district: 'Brooklyn CD 4' } })).toMatchObject({ kind: 'ready', place: { districtId: '304' }, period: undefined });
    expect(parseBikeStatQuestion(question, { detail: { district: 'Brooklyn CD 4', period: 'July 2025' } })).toMatchObject({
      kind: 'ready', place: { districtId: '304' }, period: { year: 2025, month: 7 }, vehicle: 'EBIKE',
    });
    expect(parseBikeStatQuestion('Show e-bike tickets in the same district in 2025', { districtId: '304' }))
      .toMatchObject({ kind: 'ready', place: { districtId: '304' } });
    expect(parseBikeStatQuestion('Map e-bike tickets in Queens CD 9 in March')).toMatchObject({ kind: 'ready', period: undefined });
  });

  it('retains a resolved address for the district total and for a missing period', () => {
    const question = 'Can you map e-bike summonses near 350 5 Ave, Manhattan 10118 in 2025?';
    expect(parseBikeStatQuestion(question)).toMatchObject({ kind: 'clarify', missing: 'district' });
    expect(parseBikeStatQuestion(question, { address })).toMatchObject({
      kind: 'ready', place: { address }, period: { year: 2025 },
    });
    expect(parseBikeStatQuestion('Map e-bike summonses near 350 5 Ave', { address }))
      .toMatchObject({ kind: 'ready', place: { address }, period: undefined });
    expect(parseBikeStatQuestion('Show e-bike summonses in 2025', { detail: { district: '350 5 Ave, Manhattan 10118' } }))
      .toMatchObject({ kind: 'ready', place: { addressText: '350 5 Ave, Manhattan 10118' }, period: { year: 2025 } });
    expect(bikeAddressDistrict(regions, address)?.id).toBe('105');
    expect(bikeAddressDistrict(regions, { label: 'Outside NYC', point: [0, 0] })).toBeUndefined();
  });

  it('resolves named places, keeps unprovided dates blank, and asks about neighborhoods spanning districts', () => {
    const question = 'how many e-bike summons were there in oakland gardens';
    expect(parseBikeStatQuestion(question)).toMatchObject({ kind: 'ready', place: { districtId: '411', neighborhood: 'Oakland Gardens' }, period: undefined });
    expect(parseBikeStatQuestion(question, { detail: { period: '2025' } })).toMatchObject({
      kind: 'ready', place: { districtId: '411' }, period: { year: 2025 }, vehicle: 'EBIKE',
    });
    expect(parseBikeStatQuestion("How many e-bike tickets in Richmond Hill, Queens in 2025?"))
      .toMatchObject({ kind: 'clarify', missing: 'district', districts: ['409', '410'] });
    expect(parseBikeStatQuestion('Bay Terrace, Staten Island, in July 2025'))
      .toMatchObject({ kind: 'ready', place: { districtId: '503' }, period: { year: 2025, month: 7 } });
    expect(parseBikeStatQuestion('How many bicycle tickets in Oakland Gardens, Manhattan in 2025?'))
      .toMatchObject({ kind: 'clarify', missing: 'district' });
  });

  it.each([
    'Can I get a ticket for riding an e-bike on the sidewalk?',
    'What are the fines for e-bike tickets in NYC?',
    'Where are my bicycle tickets?',
    'Find my biking summonses',
  ])('leaves legal and personal requests to their ordinary search path: %s', question => {
    expect(isBikeStatQuestion(question)).toBe(false);
  });

  it.each([
    'Compare bike summonses in Brooklyn CD 4 from 2024 through 2025',
    'Show e-bike summonses and moped summonses in Brooklyn CD 4 in 2025',
    'How many e-bike tickets in Brooklyn CD 4 in spring 2025?',
    'Show e-bike tickets for running stop signs in Brooklyn CD 4 in 2025',
    'Map BikeStat e-bike summonses within a mile of 350 5 Ave in 2025',
  ])('does not silently answer an unsupported filter or metric: %s', question => {
    expect(parseBikeStatQuestion(question, { address })).toMatchObject({ kind: 'unsupported' });
  });
});

describe('the shipped BikeStat snapshot', () => {
  it('has all 59 standard community districts and reconciles to its published coverage', () => {
    const sum = Object.values(counts).flatMap(district => Object.values(district.years).flat()).reduce((total, row) => total + row[3], 0);
    expect(sum).toBe(237_322);
    expect(sum).toBe(manifest.rows.included);
    expect(sum + manifest.rows.missingCoordinates + manifest.rows.unassignedDistrict + manifest.rows.jointInterestAreas).toBe(manifest.rows.source);
    expect(Object.keys(counts).sort()).toEqual(regions.map(region => region.id).sort());
    expect(Object.keys(backdrop).sort()).toEqual(Object.keys(counts).sort());
    expect(Object.values(backdrop).every(district => district.streets.length > 0 && district.routes.length > 0)).toBe(true);
  });

  it('reproduces the City cross-check for Brooklyn CD 4, including the marker totals and monthly counts', () => {
    const annual = countBikeSummonses(counts['304'], { year: 2025 }, 'EBIKE', manifest);
    expect(annual).toMatchObject({ kind: 'count', count: 53, partial: false });
    if (annual.kind !== 'count') throw new Error('Expected a covered year');
    expect(annual.markers).toHaveLength(27);
    expect(annual.markers.reduce((sum, marker) => sum + marker.count, 0)).toBe(53);
    const monthly = Array.from({ length: 12 }, (_, month) => countBikeSummonses(counts['304'], { year: 2025, month: month + 1 }, 'EBIKE', manifest));
    expect(monthly.map(outcome => outcome.kind === 'count' ? outcome.count : null)).toEqual([3, 2, 24, 0, 14, 2, 2, 2, 0, 3, 1, 0]);
  });

  it('distinguishes true zero, incomplete years and time outside each vehicle’s coverage', () => {
    expect(countBikeSummonses(counts['304'], { year: 2025, month: 4 }, 'EBIKE', manifest)).toMatchObject({ kind: 'count', count: 0, markers: [] });
    expect(countBikeSummonses(counts['304'], { year: 2020 }, 'EBIKE', manifest)).toMatchObject({ kind: 'unavailable', coverage: { from: '2022-01' } });
    expect(countBikeSummonses(counts['304'], { year: 2026, month: 10 }, 'BIKE', manifest)).toMatchObject({ kind: 'unavailable' });
    expect(countBikeSummonses(counts['304'], { year: 2026 }, 'all', manifest)).toMatchObject({
      kind: 'count', partial: true, coverage: { from: '2026-01', through: '2026-09' },
    });
  });
});
