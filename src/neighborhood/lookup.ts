import { hasOutsideNYCAddress } from '../addresses/address-span';
import { outsideLocationMention } from '../addresses/jurisdiction';
import type { MapLocation } from '../addresses/types';
import { containsPoint, nearBoundary } from '../boundaries/geometry';
import type { BoundarySnapshot } from '../boundaries/types';
import { communityDistrictLabel } from '../locations/community-districts';
import { communityNeighborhoodMention } from '../locations/neighborhoods';
import { activityCategories, type ActivityCategory, type ActivityDistrict, type ActivityRecord, type FoundActivity, type LocationChoice, type NeighborhoodFilters, type NeighborhoodRequestFilters, type NeighborhoodResult, type NeighborhoodSnapshot } from './types';

export const neighborhoodRadiusMeters = 305;
export const neighborhoodResultLimit = 6;

const streetWords: Record<string, string> = {
  avenue: 'ave', boulevard: 'blvd', center: 'ctr', circle: 'cir', court: 'ct', drive: 'dr', east: 'e',
  lane: 'ln', north: 'n', parkway: 'pkwy', place: 'pl', road: 'rd', south: 's', square: 'sq',
  street: 'st', terrace: 'ter', west: 'w', highway: 'hwy',
};
const avenueNumbers: Record<string, string> = {
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7',
  eighth: '8', ninth: '9', tenth: '10', eleventh: '11', twelfth: '12',
};

function normalize(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[’']/g, '')
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1').replace(/[^a-z0-9 -]+/g, ' ')
    .replace(/\b([a-z]+)(?=\s+(?:ave|avenue|st|street)\b)/g, word => avenueNumbers[word] ?? word)
    .trim().split(/\s+/)
    .map(word => streetWords[word] ?? word).join(' ');
}

const categories: Record<ActivityCategory, RegExp> = {
  business: /\b(?:dcwp|business licen[cs]es?|licen[cs]ed businesses|premises licen[cs]es?)\b/i,
  liquor: /\b(?:liquor|alcohol|sla)\b/i,
  cannabis: /\b(?:cannabis|dispensar(?:y|ies)|marijuana|weed|ocm)\b/i,
  dining: /\b(?:outdoor (?:dining|seating)|dining out|sidewalk caf(?:es?\b|és?(?=\W|$)))/i,
  events: /\b(?:events?|parades?|block part(?:y|ies)|street fairs?)\b/i,
};

export function hasNeighborhoodActivityTopic(question: string) {
  return Object.values(categories).some(pattern => pattern.test(question));
}

const districtPattern = /\b(manhattan|brooklyn|bronx|queens|staten island)\s+(?:(?:community\s+(?:district|board)|district|cd|cb)\s*)#?\s*(\d{1,2})(?!\d)/i;
const streetPattern = /\b\d+[a-z]?(?:-\d+[a-z]?)?\s+(?:[^\n,.?!]+?\s)?(?:st(?:reet)?|ave(?:nue)?|rd|road|blvd|boulevard|pl(?:ace)?|dr(?:ive)?|ln|lane|ct|court|ter(?:race)?|broadway|way|sq(?:uare)?|parkway|pkwy|world trade center)(?:\b|$)/i;
const slamName = /\b(?:slam|street license and activity map)\b/i;
const streetEvents = /\b(?:street[- ]events?|block part(?:y|ies)|street fairs?)\b/i;
const coverageRequest = /\b(?:covers?|coverage|included|available)\b/i;
export const walkingDistanceCue = /\b(?:within (?:easy )?(?:walking distance|(?:a short|an easy) walk)(?: of| from)?|a short walk from)\b/i;

export function isNeighborhoodQuestion(question: string, hasAddressFragment = false, assumePlaceLookup = true) {
  const value = question.trim();
  if (/§|\b(?:what(?:['’]s| is) the law|what law|(?:il)?legal to|legally|is it allowed|am i allowed|do i need (?:an? )?(?:license|permit)|rules? for|law says|code says|regulations?|requirements?|restrictions?|who can (?:get|apply|qualify)|how (?:do|can) (?:i|we|you) (?:apply|qualify|obtain))\b/i.test(value)) return false;
  const directAddress = /^\d+[a-z]?(?:-\d+[a-z]?)?\s/i.test(value) && streetPattern.test(value);
  const district = districtPattern.test(value);
  if (assumePlaceLookup && (directAddress || (district && /^(?:manhattan|brooklyn|(?:the )?bronx|queens|staten island)\b/i.test(value)))) return true;
  const records = hasNeighborhoodActivityTopic(value)
    || /\b(?:licenses?|applications?|permits?|licensed|permitted|pending)\b/i.test(value);
  if (slamName.test(value) && (records || coverageRequest.test(value))) return true;
  if (streetEvents.test(value) && communityNeighborhoodMention(value)) return true;
  const localSearch = /\b(?:near(?:by)?|around|close to|at|by)\b/i.test(value) || walkingDistanceCue.test(value);
  if (records && (district || localSearch && (hasAddressFragment || streetPattern.test(value)))) return true;
  // Recognize requests for covered records even when the place needs clarification.
  return /\b(?:licensed|(?:liquor|cannabis|business|premises) licen[cs]es?|outdoor dining|street[- ]event permits?)\b/i.test(value)
    && (localSearch || /\b(?:community (?:district|board)|where (?:are|can)|find|show|list|check(?: for)?)\b/i.test(value));
}

export const neighborhoodExamples = [
  { label: '375 Greenwich St, Manhattan', query: 'What’s licensed or permitted near 375 Greenwich St, Manhattan?' },
  { label: 'Brooklyn Community District 4', query: 'Brooklyn Community District 4' },
  { label: 'Business licenses near Queens Central Library', query: 'What business licenses are near 89-11 Merrick Blvd, Queens?' },
] as const;

interface Address {
  key: string;
  label: string;
  district: ActivityDistrict;
  record: ActivityRecord & { point: NonNullable<ActivityRecord['point']> };
}

function isMapped(record: ActivityRecord): record is Address['record'] {
  return Boolean(record.point && Number.isFinite(record.point[0]) && Number.isFinite(record.point[1]));
}

function streetLabel(address: string) {
  return address.split(/\s+(?:a\/?k\/?a\.?|suite|ste\b|unit|apt\.?|apartment|fl\b|floor|space|#)\s*|,|\s+\d+(?:st|nd|rd|th) floor\b/iu)[0].trim();
}

export function distanceBetween(a: NonNullable<ActivityRecord['point']>, b: NonNullable<ActivityRecord['point']>) {
  const radians = Math.PI / 180;
  const lat = (b[0] - a[0]) * radians;
  const lon = (b[1] - a[1]) * radians;
  const haversine = Math.sin(lat / 2) ** 2 + Math.cos(a[0] * radians) * Math.cos(b[0] * radians) * Math.sin(lon / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

function addressChoices(question: string, districts: ActivityDistrict[]) {
  const phrase = ` ${normalize(question)} `;
  const matches: (Address & { at: number })[] = [];
  for (const district of districts) {
    for (const record of district.records) {
      if (!record.address || !isMapped(record)) continue;
      for (const variant of record.address.split(/,?\s+a\/?k\/?a\.?\s+/i)) {
        const label = streetLabel(variant);
        const key = normalize(label);
        const at = phrase.indexOf(` ${key} `);
        if (at < 0 || !/^\d+[a-z]?(?:-\d+[a-z]?)? [a-z0-9]/.test(key)) continue;
        const rest = phrase.replace(` ${key} `, ' ');
        const borough = /\b(manhattan|brooklyn|bronx|queens|staten island)\b/.exec(rest)?.[1];
        const zip = /\b(\d{5})(?:-\d{4})?\b/.exec(rest)?.[1];
        if ((borough && district.borough.toLowerCase() !== borough) || (zip && record.zip?.slice(0, 5) !== zip)) continue;
        if (matches.some(match => match.key === key && match.district.borough === district.borough
          && ((record.addressId && record.addressId === match.record.addressId) || distanceBetween(record.point, match.record.point) < 32))) continue;
        matches.push({ key, label, district, record, at });
      }
    }
  }
  return matches.filter(match => !matches.some(other => other.at <= match.at && other.key.length > match.key.length
    && other.at + other.key.length >= match.at + match.key.length));
}

export function indexedAddressMatches(question: string, snapshot: NeighborhoodSnapshot) {
  if (outsideNeighborhoodJurisdiction(question)) return [];
  return addressChoices(question, snapshot.districts).map(({ label, district, record }) => ({
    label: `${label}, ${district.borough}`,
    query: `${label}, ${district.borough}${record.zip ? ` ${record.zip.slice(0, 5)}` : ''}`,
    point: record.point,
  }));
}

export function outsideNeighborhoodJurisdiction(question: string) {
  return outsideLocationMention.test(question) || hasOutsideNYCAddress(question);
}

function districtChoice(district: ActivityDistrict): LocationChoice {
  return { label: district.name, query: district.name };
}

function resolveFilters(question: string, request?: NeighborhoodRequestFilters): NeighborhoodFilters {
  const selected = (['business', ...activityCategories] as const).filter(category => categories[category].test(question));
  const pendingLiquor = /\b(?:pending|applications?)\b/i.test(question);
  const activeLiquor = /\b(?:active|issued)\b/i.test(question);
  const inherited = request?.inherited;
  const year = request?.year;
  const period = year && Number.isInteger(year) && year >= 1900 && year < 9999
    ? { year, start: `${year}-01-01`, endExclusive: `${year + 1}-01-01`, origin: 'selected' as const }
    : inherited?.period ? { ...inherited.period, origin: 'inherited' as const } : undefined;
  return {
    categories: selected.length ? { value: selected, origin: 'selected' }
      : inherited?.categories.origin && inherited.categories.origin !== 'default' ? { value: inherited.categories.value, origin: 'inherited' }
        : { value: [...activityCategories], origin: 'default' },
    liquor: pendingLiquor || activeLiquor ? { value: pendingLiquor && activeLiquor ? 'all' : pendingLiquor ? 'pending' : 'active', origin: 'selected' }
      : inherited?.liquor.origin && inherited.liquor.origin !== 'default' ? { value: inherited.liquor.value, origin: 'inherited' }
        : { value: 'all', origin: 'default' },
    ...(period ? { period } : {}),
  };
}

function matchesFilters(record: ActivityRecord, filters: NeighborhoodFilters) {
  if (!filters.categories.value.includes(record.category)) return false;
  const liquor = filters.liquor.value;
  if (record.category === 'liquor' && liquor !== 'all'
    && record.id.startsWith('liquor_pending:') !== (liquor === 'pending')) return false;
  const period = filters.period;
  if (!period) return true;
  // Expiration-only rows and undated registrations cannot show activity during a past period.
  if (!record.date || !/^(?:Received|Issued|Starts)$/.test(record.dateLabel ?? '')) return false;
  const day = record.date.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= period.start && day < period.endExclusive;
}

function recordsAt(districts: ActivityDistrict[], home: ActivityDistrict, snapshotDate: string, filters: NeighborhoodFilters, point?: NonNullable<ActivityRecord['point']>) {
  const results = new Map<string, FoundActivity>();
  for (const district of point ? districts : [home]) {
    for (const record of district.records) {
      if (results.has(record.id) || !matchesFilters(record, filters)) continue;
      if (point && record.category !== 'events') {
        if (!isMapped(record)) continue;
        const meters = distanceBetween(record.point, point);
        if (meters <= neighborhoodRadiusMeters) results.set(record.id, { ...record, distanceMeters: Math.round(meters) });
      } else if (record.category !== 'events' || district.id === home.id) {
        results.set(record.id, record);
      }
    }
  }
  const counts: Partial<Record<ActivityCategory, number>> = {};
  const records = filters.categories.value.flatMap(category => {
    const group = [...results.values()].filter(record => record.category === category);
    counts[category] = group.length;
    group.sort((a, b) => {
      if (a.distanceMeters !== undefined && b.distanceMeters !== undefined) return a.distanceMeters - b.distanceMeters || a.name.localeCompare(b.name);
      if (category === 'events') {
        const aOver = !a.endDate || a.endDate.slice(0, 10) < snapshotDate;
        const bOver = !b.endDate || b.endDate.slice(0, 10) < snapshotDate;
        if (aOver !== bOver) return Number(aOver) - Number(bOver);
        return aOver ? (b.date ?? '').localeCompare(a.date ?? '') : (a.date ?? '').localeCompare(b.date ?? '');
      }
      return a.name.localeCompare(b.name);
    });
    return group.slice(0, neighborhoodResultLimit);
  });
  return { total: results.size, records, counts };
}

export function lookupNeighborhood(question: string, snapshot: NeighborhoodSnapshot | undefined,
  confirmed?: { address: MapLocation; boundaries?: BoundarySnapshot }, request?: NeighborhoodRequestFilters): NeighborhoodResult {
  const filters = resolveFilters(question, request);
  const history = filters.period ? (snapshot?.districts.some(district => district.records.some(record => matchesFilters(record, filters)))
    ? 'dated-records' as const : 'unavailable' as const) : undefined;
  const base = { snapshotDate: snapshot?.snapshotDate, categories: filters.categories.value, filters, history };
  const noMatch = (districts: ActivityDistrict[]): NeighborhoodResult => ({ ...base, kind: 'unmatched',
    title: 'No matching address or district', records: [], total: 0, choices: districts.map(districtChoice) });
  if (outsideNeighborhoodJurisdiction(question)) return { ...noMatch([]), detail: 'This lookup covers NYC. Enter a NYC street address or a covered community district.' };

  const resultFor = (activity: NeighborhoodSnapshot, home: ActivityDistrict, location?: MapLocation): NeighborhoodResult => {
    const center: ActivityRecord['point'] = location ? [location.point[1], location.point[0]] : undefined;
    return {
      ...base, kind: location ? 'address' : 'district', title: location?.label ?? home.name,
      district: { id: home.id, name: home.name, url: home.url },
      ...(location ? { radiusMeters: neighborhoodRadiusMeters, center, location } : {}),
      ...recordsAt(activity.districts, home, activity.snapshotDate.slice(0, 10), filters, center),
    };
  };
  if (confirmed) {
    const { address, boundaries } = confirmed;
    const regions = boundaries?.layers.find(layer => layer.id === 'community')?.regions ?? [];
    const matches = regions.filter(region => containsPoint(region, address.point));
    const nearDistrictLine = regions.some(region => nearBoundary(region, address.point));
    const region = matches.length === 1 && !nearDistrictLine ? matches[0] : undefined;
    const addressResult = { ...base, kind: 'address' as const, title: address.label,
      location: address, records: [], total: 0, otherDistrict: region?.name };
    if (!snapshot || !boundaries) return { ...addressResult, coverage: 'unavailable' };
    if (!regions.length || matches.length > 1 || nearDistrictLine) return { ...addressResult, coverage: 'uncertain' };
    const home = region && snapshot.districts.find(district => district.borough === region.borough
      && district.number === Number(region.id) % 100);
    if (!home) return { ...addressResult, coverage: 'outside' };
    return resultFor(snapshot, home, address);
  }

  if (!snapshot) throw new Error('Neighborhood snapshot required for a district lookup');
  const districtMatch = districtPattern.exec(question);
  const district = districtMatch ? snapshot.districts.find(item => item.borough.toLowerCase() === districtMatch[1].toLowerCase()
    && item.number === Number(districtMatch[2])) : snapshot.districts.find(item => item.id === request?.districtId);
  if ((districtMatch || request?.districtId) && !district) return noMatch(snapshot.districts);
  const addresses = addressChoices(question, district ? [district] : snapshot.districts);
  if (addresses.length > 1) {
    const labels: Record<ActivityCategory, string> = {
      business: 'business licenses', liquor: 'liquor', cannabis: 'cannabis', dining: 'outdoor dining', events: 'street events',
    };
    const categoryLabel = filters.categories.origin === 'selected' ? `${filters.categories.value.map(category => labels[category]).join(' and ')} near ` : '';
    const chosen = new Map(addresses.map(({ label, district: item, record }) => {
      const zip = record.zip ? ` ${record.zip.slice(0, 5)}` : '';
      const query = `${categoryLabel}${label}, ${item.name}${zip}${request?.year ? ' last year' : ''}`;
      return [query, { label: `${label}, ${item.name}${zip}`, query }];
    }));
    return { ...base, kind: 'ambiguous', title: 'Which address did you mean?', records: [], total: 0,
      choices: [...chosen.values()] };
  }
  const address = addresses[0];
  const home = address?.district ?? district;
  if (!home && (slamName.test(question) || streetEvents.test(question))) {
    const neighborhood = communityNeighborhoodMention(question);
    if (neighborhood) {
      const labels = neighborhood.districts.map(communityDistrictLabel);
      const covered = snapshot.districts.filter(item => labels.includes(item.name));
      if (neighborhood.districts.length === 1 && covered.length === 1) return resultFor(snapshot, covered[0]);
      if (covered.length === 0) return { ...noMatch([]), detail:
        `${neighborhood.name} is listed in ${labels.join(' and ')}. SLAM’s six-district snapshot does not cover this neighborhood.` };
      return { ...base, kind: 'ambiguous', title: 'Which district did you mean?', total: 0, records: [],
        detail: 'This neighborhood is listed in multiple community districts. Choose a covered district or enter a street address to check its SLAM coverage.',
        choices: covered.map(districtChoice) };
    }
  }
  if (!home || (!address && streetPattern.test(question))) return noMatch(home ? [home] : snapshot.districts);
  return resultFor(snapshot, home, address && { label: `${address.label}, ${home.borough}`, point: [address.record.point[1], address.record.point[0]] });
}
