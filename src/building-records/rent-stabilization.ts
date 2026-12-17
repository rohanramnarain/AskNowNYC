import { streetTokens } from '../addresses/index';
import type { MapLocation } from '../addresses/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { parseBuildingAddress } from './data';

const base = `${import.meta.env.BASE_URL}rent-stabilization/`;
export const rentProvenanceUrl = `${base}PROVENANCE.json`;
export const rentListingsUrl = 'https://rentguidelinesboard.cityofnewyork.us/resources/rent-stabilized-building-lists/';
export const askHcrUrl = 'https://portal.hcr.ny.gov/app/ask';
const pdfDirectory = 'https://rentguidelinesboard.cityofnewyork.us/wp-content/uploads/2026/11/';

type Address = [street: number, house: string, kind: 0 | 1 | 2];
type Entry = [page: number, row: number, zip: number, primary: Address, alternate: Address | null];
export type RentSnapshot = {
  schema: 1;
  registrationYear: number;
  registrationsAsOf: string;
  documents: { id: number; url: string; pages: number }[];
  streets: string[];
  lots: [bbl: number, entries: Entry[]][];
  hpd: [bbl: number, zip: number, street: number, house: string][];
};

type Listing = { bbl: number; page: number; row: number; house: string; street: string; kind: 0 | 1 };
type ListingBase = Pick<RentSnapshot, 'registrationYear' | 'registrationsAsOf'> & { location: MapLocation };
export type RentStabilizationResult = ListingBase & (
  | { kind: 'rent-listed'; listing: Listing; sourceUrl: string }
  | { kind: 'rent-unverified'; reason: 'no-match' | 'conflicting-lots' }
);

const keyFor = (borough: number, zip: number, street: string) => `${borough}:${zip}:${streetTokens(street).join(' ')}`;
const boroughOf = (bbl: number) => Math.floor(bbl / 1_000_000_000);

export function indexRentRegistrations(data: RentSnapshot) {
  const addresses = new Map<string, Listing[]>();
  const hpdLots = new Map<string, Set<number>>();
  for (const [bbl, entries] of data.lots) {
    for (const [page, row, zip, primary, alternate] of entries) {
      for (const address of [primary, alternate]) {
        if (!address || address[2] === 2) continue;
        const [streetId, house, kind] = address;
        const street = data.streets[streetId];
        const key = keyFor(boroughOf(bbl), zip, street);
        const records = addresses.get(key) ?? [];
        records.push({ bbl, page, row, street, house, kind });
        addresses.set(key, records);
      }
    }
  }
  for (const [bbl, zip, streetId, house] of data.hpd) {
    const key = `${keyFor(boroughOf(bbl), zip, data.streets[streetId])}:${house}`;
    const lots = hpdLots.get(key) ?? new Set<number>();
    lots.add(bbl);
    hpdLots.set(key, lots);
  }
  return { registrationYear: data.registrationYear, registrationsAsOf: data.registrationsAsOf,
    documents: new Map(data.documents.map(document => [document.id, document])),
    addresses, hpdLots };
}

function isWithinPublishedRange(house: string, range: string) {
  const parts = (value: string) => /^(?:(\d+)-)?(\d+)$/.exec(value);
  const [start, end] = range.split(' TO ').map(parts);
  const target = parts(house);
  if (!start || !end || !target || start[1] !== end[1] || start[1] !== target[1]) return false;
  const low = Number(start[2]);
  const high = Number(end[2]);
  const number = Number(target[2]);
  return low % 2 === high % 2 && number % 2 === low % 2 && number >= low && number <= high;
}

export function lookupRentStabilization(index: ReturnType<typeof indexRentRegistrations>, location: MapLocation): RentStabilizationResult {
  const base = { registrationYear: index.registrationYear, registrationsAsOf: index.registrationsAsOf, location };
  const unverified = { ...base, kind: 'rent-unverified', reason: 'no-match' } as const;
  const conflict = { ...unverified, reason: 'conflicting-lots' } as const;
  const address = parseBuildingAddress(location.label);
  if (!address?.zip) return unverified;

  const key = keyFor(Number(address.code), address.zip, address.street);
  const candidates = index.addresses.get(key) ?? [];
  const exact = candidates.filter(row => row.kind === 0 && row.house === address.house);
  const hpdLots = index.hpdLots.get(`${key}:${address.house}`);
  const ranges = candidates.filter(row => row.kind === 1 && isWithinPublishedRange(address.house, row.house));
  const matches = exact.length ? exact : ranges.filter(row => hpdLots?.has(row.bbl));
  if (!matches.length) return unverified;

  const listing = matches[0];
  if (matches.some(row => row.bbl !== listing.bbl)
      || hpdLots && (hpdLots.size !== 1 || !hpdLots.has(listing.bbl))) return conflict;
  const document = index.documents.get(Number(address.code));
  if (!document || listing.page < 1 || listing.page > document.pages) return unverified;
  return { ...base, kind: 'rent-listed', listing, sourceUrl: `${document.url}#page=${listing.page}` };
}

export function publishedRentAddress(listing: Listing) {
  const house = listing.house.replace(' TO ', '–');
  const street = listing.street.toLowerCase().replace(/\b[a-z]/g, first => first.toUpperCase());
  return `${house} ${street}`;
}

const load = retryableSnapshot(async () => {
  const manifest: { schema: number; file: string; version: string; counts: { lots: number; hpdAddressLots: number } }
    = await readSnapshotJSON(rentProvenanceUrl);
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version) || manifest.file !== `registrations-${manifest.version}.json.gz`) {
    throw new Error('Invalid rent stabilization snapshot manifest.');
  }
  const snapshot: RentSnapshot = await readSnapshotJSON(base + manifest.file);
  if (snapshot.schema !== 1 || !Number.isInteger(snapshot.registrationYear)
      || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(snapshot.registrationsAsOf)
      || snapshot.lots.length !== manifest.counts.lots || snapshot.hpd.length !== manifest.counts.hpdAddressLots
      || snapshot.documents.length !== 5 || !snapshot.documents.every(document =>
        document.url.startsWith(pdfDirectory) && /^\d{4}-DHCR-Bldg-File-(?:Manhattan|Bronx|Brooklyn|Queens|Staten-Island)\.pdf$/
          .test(document.url.slice(pdfDirectory.length)))) {
    throw new Error('Invalid rent stabilization snapshot.');
  }
  return indexRentRegistrations(snapshot);
});

export async function searchRentStabilization(location: MapLocation) {
  return lookupRentStabilization(await load(), location);
}
