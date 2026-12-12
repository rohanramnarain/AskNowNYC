import { findAddressSpan } from '../addresses/address-span';
import { placeFollowUp } from '../locations/place-context';
import { distanceBetween, neighborhoodRadiusMeters, neighborhoodResultLimit } from './lookup';
import type { CityLicenseCategory, CityLicenseSource, FoundActivity, NeighborhoodResult } from './types';

const supportedCategories = ['business', 'dining'] as const;

interface CityLicenseRecord {
  category: CityLicenseCategory;
  id: string;
  name: string;
  address: string;
  detail: string;
  status: string;
  expirationDate?: string;
  point: [latitude: number, longitude: number];
}

export interface CityLicenseSnapshot {
  schema: 1;
  sources: Record<CityLicenseCategory, CityLicenseSource>;
  records: CityLicenseRecord[];
}

const publicRecords = /\b(?:what(?:['’]s| is) (?:currently )?(?:licensed|permitted)|(?:anything|businesses) (?:licensed|permitted)|(?:public records|licen[cs]es?(?: or permits?)?|permits?)(?: (?:near|nearby|around|at|by)|$))\b/i;
const specificSubject = /\b(?:construction|building|demolition|parking|filming|film|food (?:truck|cart)|vending|tobacco|e-cigarette|electronic cigarette|salon|pharmacy)\b/i;
const otherPeriod = /\b(?:(?:last|next|this) (?:week(?:end)?|month|year)|yesterday|tomorrow|what was|between 20\d{2}|(?:in|since|during) 20\d{2})\b/i;

export function selectCityLicenseCategories(question: string, result: NeighborhoodResult): CityLicenseCategory[] {
  const { filters } = result;
  if (result.kind !== 'address' || !result.location || !filters || filters.period) return [];

  const address = findAddressSpan(question, question.length, true);
  const terms = (address ? question.slice(0, address.start) + question.slice(address.end) : question).replace(/[.?!\s]+$/, '').trim();
  if (otherPeriod.test(terms) || filters.liquor.value === 'pending') return [];
  if (filters.categories.origin !== 'default') return supportedCategories.filter(category => filters.categories.value.includes(category));
  if ((!terms || placeFollowUp(terms).bare || publicRecords.test(terms)) && !specificSubject.test(terms)) {
    return [...supportedCategories];
  }
  return [];
}

let snapshot: Promise<CityLicenseSnapshot> | undefined;

export function loadCityLicenses() {
  snapshot ??= fetch(`${import.meta.env.BASE_URL}neighborhood/city-licenses.json`).then(async response => {
    if (!response.ok) throw new Error('City license snapshot download failed');
    const data = await response.json() as CityLicenseSnapshot;
    if (data.schema !== 1 || !Array.isArray(data.records) || !data.records.length
      || !supportedCategories.every(category => data.sources?.[category]?.date)) {
      throw new Error('City license snapshot format is unsupported');
    }
    return data;
  }).catch(error => {
    snapshot = undefined;
    throw error;
  });
  return snapshot;
}

function sourceLink(record: CityLicenseRecord) {
  if (record.category === 'business') {
    const id = new URLSearchParams({ license_nbr: record.id });
    return { sourceUrl: `https://data.cityofnewyork.us/resource/w7w3-xahh.json?${id}`, sourceLabel: 'DCWP license record' };
  }
  return {
    sourceUrl: `https://data.cityofnewyork.us/resource/fpeh-f7ci/${encodeURIComponent(record.id)}.json`,
    sourceLabel: 'DOT dining record',
  };
}

export function addCityLicenseResults(result: NeighborhoodResult, categories: CityLicenseCategory[],
  citySnapshot: CityLicenseSnapshot): NeighborhoodResult {
  if (!result.location) return result;
  const [lon, lat] = result.location.point;
  const center: CityLicenseRecord['point'] = [lat, lon];
  const matches = new Map<CityLicenseCategory, { record: CityLicenseRecord; meters: number }[]>(
    categories.map(category => [category, []]),
  );
  for (const record of citySnapshot.records) {
    const group = matches.get(record.category);
    if (!group) continue;
    const meters = distanceBetween(center, record.point);
    if (meters <= neighborhoodRadiusMeters) group.push({ record, meters });
  }
  // For the address radius, the City feed supplies the current dining layer.
  // SLAM's dining rows come from the same feed and can have different record IDs.
  const records: FoundActivity[] = result.records.filter(record => !categories.some(category => category === record.category));
  const counts = { ...result.counts };
  for (const [category, group] of matches) {
    counts[category] = group.length;
    group.sort((left, right) => left.meters - right.meters || left.record.id.localeCompare(right.record.id));
    records.push(...group.slice(0, neighborhoodResultLimit).map(({ record, meters }) => ({
      ...sourceLink(record), id: `city-${record.category}:${record.id}`, category: record.category,
      name: record.name, address: record.address, point: record.point, status: record.status,
      detail: record.category === 'business' ? `${record.detail} · License ${record.id}` : record.detail,
      ...(record.expirationDate ? { date: record.expirationDate, dateLabel: 'Listed expiration' } : {}),
      distanceMeters: Math.round(meters),
    })));
  }
  records.sort((left, right) => {
    if (left.distanceMeters === undefined) return right.distanceMeters === undefined ? 0 : 1;
    if (right.distanceMeters === undefined) return -1;
    return left.distanceMeters - right.distanceMeters || left.id.localeCompare(right.id);
  });
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return {
    ...result, records, total, counts, center, radiusMeters: neighborhoodRadiusMeters,
    categories: result.district ? [...new Set([...result.categories, ...categories])] : categories,
    cityLicenses: { state: 'ready', sources: categories.map(category => ({ ...citySnapshot.sources[category], category })) },
  };
}
