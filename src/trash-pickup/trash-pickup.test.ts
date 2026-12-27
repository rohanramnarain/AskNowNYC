import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { packStreet } from '../addresses/codec.mjs';
import { parseAddressIndex, searchAddressIndex } from '../addresses/index';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { addressRouteIndex, collectionOn, decodePickupArea, summarizePickup } from './data';
import { christmasPickupExample, parsePickupQuestion, pickupDraft, pickupExample } from './query';

const load = (path: string) => JSON.parse(gunzipSync(readFileSync(path)).toString());
const manifest = JSON.parse(readFileSync('public/trash-pickup/PROVENANCE.json', 'utf8'));
const schedules = load('public/trash-pickup/' + manifest.schedule.asset);
const routes = load('public/trash-pickup/' + manifest.addresses.asset);
const geometry = load('public/trash-pickup/' + manifest.geometry.asset);
const addresses = parseAddressIndex(gunzipSync(readFileSync(`public/addresses/${routes.addressAsset}`)).toString());

function pickupAt(address: string, date?: string) {
  const place = searchAddressIndex(addresses, address, true, routes.addressAsset)[0];
  expect(place?.indexRow).toBeDefined();
  return summarizePickup(schedules, addressRouteIndex(routes, place.indexRow), { location: place, date, statedFriday: false, dateUnclear: false });
}

describe('DSNY street-side pickup', () => {
  it.each([
    ['129 Hillside Ave, Manhattan 10040', '1123B'],
    ['3556 Webster Ave, Bronx 10467', '2123C'],
    ['3191 E Tremont Ave, Bronx 10461', '2103E'],
    ['3201 E Tremont Ave, Bronx 10461', '2103D'],
    ['262 Jamaica Ave, Brooklyn 11207', '3051D'],
    ['265 Jamaica Ave, Brooklyn 11207', '3051C'],
    ['98-30 57 Ave, Queens 11368', '4043D'],
    ['111 Victory Blvd, Staten Island 10301', '5012C'],
    ['112 Victory Blvd, Staten Island 10301', '5012C'],
  ])('joins %s to the official DSNY route %s', (address, code) => {
    expect(pickupAt(address).route?.code).toBe(code);
  });

  it('withholds a close disagreement and refuses to read a different address index', () => {
    expect(pickupAt('3554 Webster Ave, Bronx 10467').route).toBeUndefined();
    expect(addressRouteIndex(routes, { asset: 'addresses-from-another-build', group: 1016, row: 16 })).toBe(0);
  });

  it('keeps route candidates for duplicate address points without changing autocomplete', () => {
    const duplicates = parseAddressIndex(packStreet('MAIN ST', '4', [
      ['30', '11368', '-73.86111', '40.74221'], ['30', '11368', '-73.86112', '40.74222'],
    ]));
    expect(searchAddressIndex(duplicates, '30 Main St, Queens 11368', true)).toHaveLength(1);
    expect(searchAddressIndex(duplicates, '30 Main St, Queens 11368', true, routes.addressAsset)
      .map(match => match.indexRow?.row)).toEqual([0, 1]);
  });

  it('maps the verified Adams Street route and shows the regular Saturday schedule', () => {
    const result = pickupAt('360 Adams St, Brooklyn 11201', '2026-12-25');
    expect(result.route).toMatchObject({ code: '3021B', trash: ['Tuesday', 'Thursday', 'Saturday'], recycling: ['Saturday'] });
    expect(result.movedStreams).toEqual([]);
    expect(decodePickupArea(geometry, result.route!)?.polygons[0][0].length).toBeGreaterThan(3);
  });

  it('applies Christmas only to the affected Friday streams and preserves the notice dates', () => {
    const address = '8122 3 Ave, Brooklyn 11209';
    expect(pickupAt(address, '2026-12-25')).toMatchObject({
      movedStreams: ['trash', 'recycling'],
      holiday: { setOut: '2026-12-25', collectionStarts: '2026-12-26' },
    });
    expect(pickupAt('262 Jamaica Ave, Brooklyn 11207', '2026-12-25').movedStreams).toEqual(['trash']);
    expect(pickupAt(address, '2027-12-25').holiday).toBeUndefined();
    expect(collectionOn('2026-12-25', null)).toBeNull();
  });
});

describe('pickup chat', () => {
  const now = new Date('2026-12-17T20:00:00Z');
  it('routes the examples into pickup and keeps legal questions in law search', () => {
    expect(resolveCapability(pickupExample, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'dsny.trash_pickup' } });
    expect(resolveCapability('What’s my garbage day?', { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'dsny.trash_pickup' } });
    expect(resolveCapability(christmasPickupExample, { area: 'laws' })).toMatchObject({ invocation: { id: 'dsny.trash_pickup' } });
    expect(resolveCapability('What are the rules for putting trash out for collection?', { area: 'neighborhood' }))
      .toMatchObject({ invocation: { id: expect.stringMatching(/^law\./) } });
    expect(suggestQuestions('trash', 'neighborhood')).toContainEqual({ area: 'trash-pickup', question: pickupDraft });
  });

  it('answers the dated Christmas example without an address and asks for a verified place for weekly pickup', () => {
    expect(parsePickupQuestion(christmasPickupExample, undefined, now)).toMatchObject({
      kind: 'ready', parameters: { date: '2026-12-25', statedFriday: true },
    });
    expect(parsePickupQuestion(pickupExample, undefined, now)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parsePickupQuestion('When is garbage pickup at 123 Main St, Newark, NJ?', undefined, now).kind).toBe('unsupported');
  });
});
