import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isBoundaryQuestion, lookupBoundaries } from './lookup';
import { containsPoint } from './geometry';
import type { BoundaryRegion, BoundarySnapshot } from './types';
import type { NeighborhoodSnapshot } from '../neighborhood/types';

const snapshot: BoundarySnapshot = JSON.parse(readFileSync('public/boundaries/districts.json', 'utf8'));
const addresses: NeighborhoodSnapshot = JSON.parse(readFileSync('public/neighborhood/slam-snapshot.json', 'utf8'));

describe('NYC district lookup', () => {
  it('routes district questions and leaves laws and permits in their own search paths', () => {
    expect(isBoundaryQuestion('Which City Council district covers 375 Greenwich St, Manhattan?')).toBe(true);
    expect(isBoundaryQuestion('Where are the boundaries of Brooklyn Community Board 4?')).toBe(true);
    expect(isBoundaryQuestion('Show NYC school districts')).toBe(true);
    expect(isBoundaryQuestion('What districts cover 375 Greenwich St?')).toBe(true);
    expect(isBoundaryQuestion('What are the powers of the City Council?')).toBe(false);
    expect(isBoundaryQuestion('What law controls how the City Council draws districts?')).toBe(false);
    expect(isBoundaryQuestion('Which liquor licenses are pending in Manhattan Community District 1?')).toBe(false);
  });

  it('finds explicit council, community, school, precinct and borough regions', () => {
    expect(lookupBoundaries('Where is NYC City Council District 34?', snapshot)).toMatchObject({ kind: 'region', regionId: '34' });
    expect(lookupBoundaries('Show Brooklyn Community Board 4 on the map', snapshot)).toMatchObject({ kind: 'region', regionId: '304' });
    expect(lookupBoundaries('Map the 94th Precinct', snapshot)).toMatchObject({ kind: 'region', regionId: '94' });
    expect(lookupBoundaries('Show School District 15', snapshot)).toMatchObject({ kind: 'region', regionId: '15' });
    expect(lookupBoundaries('Map the borough of Staten Island', snapshot)).toMatchObject({ kind: 'region', regionId: '5' });
    expect(lookupBoundaries('Show the school districts in Queens', snapshot)).toMatchObject({ kind: 'overview', layerId: 'school', focusBoroughId: '4' });
  });

  it('uses the shared Council roster for district names and keeps shared surnames ambiguous', () => {
    expect(isBoundaryQuestion('Which district does Lincoln Restler represent?')).toBe(true);
    expect(lookupBoundaries('Which district does Lincoln Restler represent?', snapshot)).toMatchObject({ kind: 'region', layerId: 'council', regionId: '33' });
    expect(lookupBoundaries('Which district does Sanchez represent?', snapshot)).toMatchObject({ kind: 'ambiguous', choices: [
      { query: 'Show Council District 14' }, { query: 'Show Council District 17' },
    ] });
  });

  it('matches a Council member’s district by address and uses the Council layer', () => {
    const address = { streetAddress: '314 Pacific St', borough: 'Brooklyn', label: '314 Pacific St, Brooklyn 11201',
      point: [-73.98814, 40.68732] as [number, number] };
    for (const question of [
      "Which council member's district contains 314 Pacific St in Brooklyn?",
      'What City Councilmember’s district includes 314 Pacific St?',
      'Look up the Council member’s district for 314 Pacific St.',
      'Show me the City Council district for 314 Pacific St',
    ]) {
      expect(isBoundaryQuestion(question, false, false)).toBe(true);
      expect(lookupBoundaries(question, snapshot, undefined, address)).toMatchObject({
        kind: 'address', layerId: 'council', regionId: '33', point: address.point,
      });
    }
    expect(isBoundaryQuestion('What rules control a council member’s district?', false, false)).toBe(false);
  });

  it('shows intersecting districts using the mapped public address and an equivalent point', () => {
    const result = lookupBoundaries('Which City Council district covers 375 Greenwich St, Manhattan?', snapshot, addresses);
    expect(result).toMatchObject({ kind: 'address', layerId: 'council', regionId: '1', title: '375 Greenwich St, Manhattan' });
    expect(result.matches).toEqual(expect.arrayContaining([
      { layerId: 'borough', regionId: '1' }, { layerId: 'community', regionId: '101' },
      { layerId: 'council', regionId: '1' }, { layerId: 'police', regionId: '1' }, { layerId: 'school', regionId: '2' },
    ]));
    const [lon, lat] = result.point!;
    expect(lookupBoundaries(`Which police precinct covers ${lat}, ${lon}?`, snapshot)).toMatchObject({ kind: 'address', layerId: 'police', regionId: '1' });
  });

  it('looks up a confirmed address outside the neighborhood activity index', () => {
    const confirmed = { streetAddress: '350 5th Ave', borough: 'Manhattan', label: '350 5th Ave, Manhattan',
      point: [-73.985656, 40.748441] as [number, number] };
    const question = 'Which community district covers 350 5th Ave, Manhattan?';
    expect(lookupBoundaries(question, snapshot, addresses).kind).toBe('unmatched');
    const result = lookupBoundaries(question, snapshot, undefined, confirmed);
    expect(result).toMatchObject({ kind: 'address', layerId: 'community', regionId: '105', title: confirmed.label, point: confirmed.point });
    expect(result.matches).toHaveLength(5);
  });

  it('asks for clarification and withholds an area when the location or region is unavailable', () => {
    const ambiguous = lookupBoundaries('Map Community District 1', snapshot);
    expect(ambiguous).toMatchObject({ kind: 'ambiguous' });
    expect(ambiguous.choices).toHaveLength(5);
    expect(lookupBoundaries(ambiguous.choices![0].query, snapshot).kind).toBe('region');
    expect(lookupBoundaries('Which Council district covers 999999 Greenwich Street, Manhattan?', snapshot, addresses).kind).toBe('unmatched');
    expect(lookupBoundaries('Which Council district covers 375 Greenwich St in Jersey City?', snapshot, addresses).kind).toBe('unmatched');
    expect(lookupBoundaries('Which district covers my address?', snapshot).kind).toBe('unmatched');
    expect(lookupBoundaries('Map Police Precinct 999', snapshot).kind).toBe('unmatched');
  });

  it('withholds a map for an incomplete address and rejects explicit locations outside NYC', () => {
    expect(lookupBoundaries('Which district covers 375 Greenw?', snapshot, addresses)).toMatchObject({
      kind: 'unmatched', title: 'Complete the street address',
    });
    for (const address of ['375 Greenwich St, NJ', '375 Greenwich St NJ', '375 Greenwich St., Philadelphia']) {
      expect(lookupBoundaries(`Which Council district covers ${address}?`, snapshot, addresses)).toMatchObject({
        kind: 'unmatched', title: 'Outside NYC coverage',
      });
    }
  });

  it('does not assign points in holes, and recognizes disjoint polygons', () => {
    const region: BoundaryRegion = { id: 'test', name: 'Test', polygons: [
      [[[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]], [[1, 1], [5, 1], [5, 5], [1, 5], [1, 1]]],
      [[[8, 0], [10, 0], [10, 2], [8, 2], [8, 0]]],
    ] };
    expect(containsPoint(region, [.5, .5])).toBe(true);
    expect(containsPoint(region, [3, 3])).toBe(false);
    expect(containsPoint(region, [9, 1])).toBe(true);
    expect(containsPoint(region, [7, 1])).toBe(false);
  });

  it('shows the point without assigning a district when it is near a mapped edge', () => {
    const region: BoundaryRegion = { id: '1', name: 'Police Precinct 1', polygons: [
      [[[-74.02, 40.71], [-74.01, 40.71], [-74.01, 40.72], [-74.02, 40.72], [-74.02, 40.71]]],
    ] };
    const bounds: BoundarySnapshot = { ...snapshot, layers: [{ id: 'police', label: 'Police precincts', sourceUrl: 'https://data.cityofnewyork.us/', regions: [region] }] };
    expect(lookupBoundaries('Which police precinct covers 40.715, -74.0101?', bounds)).toMatchObject({
      kind: 'address', layerId: 'police', regionId: undefined, matches: [], detail: expect.stringMatching(/near a boundary/),
    });
  });
});
