// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { publicShareReplay, readSharedQuestion, sharedQuestionUrl, type SharedQuestion } from '../shared-question';
import { isRentStabilizationQuestion, parseBuildingRecordsQuestion, rentQuestionDraft } from './query';
import { indexRentRegistrations, lookupRentStabilization, publishedRentAddress, type RentSnapshot } from './rent-stabilization';

const manifest = JSON.parse(readFileSync('public/rent-stabilization/PROVENANCE.json', 'utf8'));
const data: RentSnapshot = JSON.parse(gunzipSync(readFileSync(`public/rent-stabilization/${manifest.file}`)).toString());
const index = indexRentRegistrations(data);
const location = (label: string) => ({ label, point: [-73.92085, 40.86413] as [number, number] });
const lookup = (label: string) => lookupRentStabilization(index, location(label));

describe('rent-stabilized building registrations', () => {
  it('matches the audited Post Ave range, opposite side of the street, and alternate entrances', () => {
    const post = lookup('101 Post Ave, Manhattan 10034');
    expect(post).toMatchObject({ kind: 'rent-listed', registrationYear: 2025, registrationsAsOf: '2026-10',
      listing: { bbl: 1022190001, page: 211, row: 3, house: '99 TO 109', kind: 1 } });
    if (post.kind !== 'rent-listed') throw new Error('The audited listing is missing');
    expect(publishedRentAddress(post.listing)).toBe('99–109 Post Ave');
    expect(post.sourceUrl).toMatch(/2025-DHCR-Bldg-File-Manhattan\.pdf#page=211$/);
    expect(lookup('100 Post Ave, Manhattan 10034')).toMatchObject({ kind: 'rent-listed', listing: { bbl: 1022220041, house: '100 TO 102' } });
    expect(lookup('107 Post Ave, Manhattan 10034')).toMatchObject({ kind: 'rent-listed', listing: { bbl: 1022190001, house: '107', kind: 0 } });
    expect(lookup('553 W 204 St, Manhattan 10034')).toMatchObject({ kind: 'rent-listed', listing: { bbl: 1022190001, house: '553', kind: 0 } });
  });

  it.each([
    ['342 E 146 St, Bronx 10451', 2023260026],
    ['131 Amity St, Brooklyn 11201', 3002910045],
    ['73-21 260 St, Queens 11004', 4084460001],
    ['7 Arlo Rd, Staten Island 10301', 5005930590],
  ])('matches the audited official row for %s', (label, bbl) => {
    expect(lookup(label)).toMatchObject({ kind: 'rent-listed', listing: { bbl, page: 1 } });
  });

  it('withholds ambiguous, unconfirmed, or date-shaped matches', () => {
    expect(lookup('175 Field Pl, Bronx 10468')).toMatchObject({ kind: 'rent-unverified', reason: 'conflicting-lots' });
    expect(lookup('29-03 148 St, Queens 11354')).toMatchObject({ kind: 'rent-unverified', reason: 'conflicting-lots' });
    expect(lookup('5-46 51 Ave, Queens 11101').kind).toBe('rent-unverified');
    expect(lookup('101 Post Ave, Manhattan').kind).toBe('rent-unverified');
    expect(lookup('101 Post Ave, Manhattan 10035').kind).toBe('rent-unverified');
    const noCrosswalk = indexRentRegistrations({ ...data, hpd: [] });
    expect(lookupRentStabilization(noCrosswalk, location('101 Post Ave, Manhattan 10034')).kind).toBe('rent-unverified');
    const postStreet = data.streets.indexOf('POST AVE');
    const conflict = indexRentRegistrations({ ...data, hpd: [...data.hpd, [1022220041, 10034, postStreet, '101']] });
    expect(lookupRentStabilization(conflict, location('101 Post Ave, Manhattan 10034')))
      .toMatchObject({ kind: 'rent-unverified', reason: 'conflicting-lots' });
  });

  it('routes building status to the lookup and keeps tenants’ legal questions in law search', () => {
    const question = 'Is apartment 8 at 101 Post Ave rent-stabilized?';
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'building_records.hpd' } });
    expect(parseBuildingRecordsQuestion(question, {})).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseBuildingRecordsQuestion(question, { address: location('101 Post Ave, Manhattan 10034') }))
      .toMatchObject({ kind: 'ready', parameters: { lookup: 'rent-stabilization' } });
    expect(isRentStabilizationQuestion('What is rent stabilization?')).toBe(false);
    expect(isRentStabilizationQuestion('Can my landlord evict me from a rent-stabilized apartment?')).toBe(false);
    expect(isRentStabilizationQuestion('Are rent increases legal in a rent-stabilized building?')).toBe(false);
  });

  it('validates both share modes and redacts the private location and unit details by default', () => {
    const replay: SharedQuestion = { area: 'building-records', question: 'Is the building at 101 Post Ave, Manhattan 10034 on the rent-stabilized building list?',
      place: location('101 Post Ave, Manhattan 10034') };
    expect(readSharedQuestion(new URL(sharedQuestionUrl(replay)).hash)).toEqual(replay);
    expect(publicShareReplay({ replay })).toEqual({ area: 'building-records', question: rentQuestionDraft, edit: true });
    expect(readSharedQuestion(new URL(sharedQuestionUrl({ ...replay, buildingId: 26984 })).hash)).toBeUndefined();
  });
});
