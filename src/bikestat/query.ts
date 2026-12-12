import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { parseCommunityDistrictDetail, parseCommunityDistricts } from '../locations/community-districts';

export const bikeVehicles = ['BIKE', 'EBIKE', 'ESCOOTER', 'DBIKE', 'MOPED'] as const;
export type BikeVehicle = typeof bikeVehicles[number];
export type BikeFilter = BikeVehicle | 'all';

const bikeCategory = /\b(?:e[ -]?bikes?|electric (?:bikes?|bicycles?|scooters?)|e[ -]?scooters?|dirt[ -]?bikes?|mopeds?|bikes?|bicycles?|cycling)\b/i;
const enforcement = /\b(?:moving violations?|summons(?:es)?|tickets?|ticketing|enforcement)\b/i;
const lookup = /\b(?:how many|where (?:did|were|are|have|do)|show|map|list|pull up|count|number of|total|how often|compare|data|statistics|recorded|reported|issued)\b/i;
const legalQuestion = /\b(?:can (?:i|you|we) (?:get|be|ride|use)|do i (?:need|have to)|how (?:much|long)|is it (?:legal|illegal)|fine|fines|penalt(?:y|ies)|laws?|rules?|pay|fight|contest|appeal|(?:my|our) (?:own )?(?:(?:e[ -]?|dirt[ -]?)?bike |bicycle |e[ -]?scooter |moped )?(?:tickets?|summons(?:es)?)|points on (?:my|a) license)\b/i;
const unsupportedMetric = /\b(?:crashes?|collisions?|injur(?:y|ies)|saf(?:e|est|er|ety)|dangerous|risks?|route planning|best route|within (?:\d+|a mile|half|one|two|three|four|five)|radius|compare|between|trends?|versus|vs\.?|since|through|per (?:day|week|month|mile)|how often|average|percent(?:age)?|median|rate|citywide|boroughwide|all (?:boroughs|districts)|precincts?|(?:city )?council districts?|school districts?|by (?:street|precinct|borough|district)|mayor(?:al)?|offen[cs]es?|red lights?|speeding|wrong way|for (?:riding|running|blocking|ignoring|using|breaking|failing|going)|sidewalk riding|delivery (?:workers|riders)|paid|dismissed|convictions?|motorcycles?|quarter|q[1-4]|weekends?|weekdays?|summer|winter|spring|fall|autumn)\b/i;
const monthNames = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'jun(?:e)?',
  'jul(?:y)?', 'aug(?:ust)?', 'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const monthOrder = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const monthAndYear = new RegExp(`\\b(${monthNames.join('|')})\\.?,?\\s+(?:of\\s+)?((?:19|20)\\d{2})\\b`, 'gi');
const monthWithoutYear = new RegExp(`\\b(?:in|during|for|this|last)\\s+(?:${monthNames.join('|')})\\b`, 'i');
const dayOfMonth = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthNames.join('|')})\\b|(?:${monthNames.join('|')})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b)`, 'i');
const dateRange = /\b(?:19|20)\d{2}\s*(?:to|[-–—]|and|or)\s*(?:19|20)\d{2}\b|\b(?:\d{1,2}\/\d{1,2}\/\d{2,4}|(?:19|20)\d{2}-\d\d?-\d\d?)\b/;
const districtRequest = /\b(?:community (?:district|board)|district|c[db])\b/i;
const addressReference = /\b(?:(?:my|our|this|the same|same|that) (?:address|block|location|place)|nearby|where I live|(?:near|around) me)\b/i;
const sameDistrictReference = /\b(?:same|my|this|that)\s+(?:community\s+)?(?:district|board)\b/i;
const nycMonth = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', timeZone: 'America/New_York' });

export const bikeDistrictPrompt = 'Which NYC community district? Enter the borough and district number, for example Brooklyn CD 4.';
export const bikePeriodPrompt = 'Which calendar month and year, or which year? For example, March 2025 or 2025.';
const unsupported = { kind: 'unsupported' as const, message: 'BikeStat can show reported moving-violation summonses for one NYC community district and one calendar month or year.' };
export type BikeStatContext = {
  address?: MapLocation;
  districtId?: string;
  acceptDistrict?: boolean;
  detail?: { district?: string; period?: string };
};
export type BikePeriod = { year: number; month?: number };
export type BikeParameters = { districtId?: string; period: BikePeriod; vehicle: BikeFilter };
export type BikeStatQuery = typeof unsupported
  | { kind: 'clarify'; missing: 'district' | 'period'; prompt: string }
  | { kind: 'ready'; parameters: BikeParameters; useAddress: boolean; confirmDistrict: boolean };

export function isBikeStatQuestion(text: string, selected = false) {
  text = text.replace(/[‐‑‒–]/g, '-');
  return !legalQuestion.test(text) && (selected || /\bbike\s*stat\b/i.test(text)
    || [bikeCategory, enforcement, lookup].every(pattern => pattern.test(text)));
}

export function wantsBikeSavedPlace(text: string) {
  return isBikeStatQuestion(text) && (addressReference.test(text) || sameDistrictReference.test(text));
}

function requestedVehicle(text: string): BikeFilter | undefined {
  const categories = new Set<BikeVehicle>();
  const rest = text.replace(/\b(?:electric (?:bikes?|bicycles?)|e[ -]?bikes?|electric scooters?|e[ -]?scooters?|dirt[ -]?bikes?|mopeds?)\b/gi, match => {
    const lower = match.toLowerCase();
    categories.add(lower.includes('scooter') ? 'ESCOOTER' : lower.startsWith('dirt') ? 'DBIKE' : lower.startsWith('moped') ? 'MOPED' : 'EBIKE');
    return ' ';
  });
  if (/\b(?:(?:pedal|regular|traditional) (?:bike|bicycle)s?|bicycles?|cycling)\b/i.test(rest)
    || (!categories.size && !/\ball\b/i.test(rest) && /\bbikes?\s+(?:moving[- ]violation\s+)?(?:tickets?|summons(?:es)?)\b/i.test(rest))) {
    categories.add('BIKE');
  }
  if (categories.size > 1) return;
  return categories.values().next().value ?? 'all';
}

function extractPeriods(text: string, now: Date) {
  const values: BikePeriod[] = [];
  let invalid = false;
  const local = nycMonth.formatToParts(now);
  const localYear = Number(local.find(part => part.type === 'year')?.value);
  const localMonth = Number(local.find(part => part.type === 'month')?.value);
  const rest = text
    .replace(monthAndYear, (_, name: string, year: string) => {
      values.push({ year: Number(year), month: monthOrder.indexOf(name.slice(0, 3).toLowerCase()) + 1 });
      return ' ';
    })
    .replace(/\b((?:19|20)\d{2})-(\d{1,2})\b/g, (_, year: string, month: string) => {
      if (Number(month) < 1 || Number(month) > 12) invalid = true;
      else values.push({ year: Number(year), month: Number(month) });
      return ' ';
    })
    .replace(/\b(last|this|previous)\s+(?:calendar\s+)?(year|month)\b/gi, (_, when: string, unit: string) => {
      const current = when.toLowerCase() === 'this';
      if (unit.toLowerCase() === 'year') values.push({ year: localYear - Number(!current) });
      else if (!current && localMonth === 1) values.push({ year: localYear - 1, month: 12 });
      else values.push({ year: localYear, month: localMonth - Number(!current) });
      return ' ';
    })
    .replace(/\b(?:19|20)\d{2}\b/g, year => { values.push({ year: Number(year) }); return ' '; });
  return { values, rest, invalid };
}

function clarify(missing: 'district' | 'period'): BikeStatQuery {
  return { kind: 'clarify', missing, prompt: missing === 'district' ? bikeDistrictPrompt : bikePeriodPrompt };
}

export function parseBikeStatQuestion(question: string, context: BikeStatContext = {}, now = new Date()): BikeStatQuery {
  if (!isBikeStatQuestion(question, true)) return unsupported;
  const address = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const text = (address ? `${question.slice(0, address.start)} ${question.slice(address.end)}` : question).replace(/[‐‑‒–]/g, '-');
  const vehicle = requestedVehicle(text);
  const district = parseCommunityDistricts(text, context.districtId, true);
  if (unsupportedMetric.test(text) || dateRange.test(district.rest) || dayOfMonth.test(district.rest)) return unsupported;
  const requested = extractPeriods(district.rest, now);
  if (!isBikeStatQuestion(question)) {
    const hasPlaceOrDate = address || district.values.size || district.incomplete || requested.values.length;
    const remaining = requested.rest.replace(/\b(?:in|near|at|for|around|during|the)\b/gi, '');
    if (!hasPlaceOrDate || !/^[\s.,?!]*$/.test(remaining)) return unsupported;
  }
  if (!vehicle || district.values.size > 1 || requested.values.length > 1) return unsupported;

  const districtId = context.detail?.district !== undefined ? parseCommunityDistrictDetail(context.detail.district, context.districtId, true)
    : district.incomplete ? undefined : district.values.values().next().value;
  const useAddress = context.detail?.district === undefined && !district.values.size && Boolean(context.address)
    && !hasOutsideNYCAddress(question);
  if (!districtId && !useAddress) return clarify('district');
  if (address && !context.address && context.detail?.district === undefined && district.values.size === 0) return clarify('district');

  const detail = context.detail?.period !== undefined ? extractPeriods(context.detail.period, now) : undefined;
  const period = detail ? !detail.invalid && detail.values.length === 1 && /^[\s.,?!]*$/.test(detail.rest) ? detail.values[0] : undefined
    : !requested.invalid && !monthWithoutYear.test(requested.rest) ? requested.values[0] : undefined;
  if (!period) return clarify('period');
  return { kind: 'ready', parameters: { districtId, period, vehicle }, useAddress,
    confirmDistrict: useAddress && !context.acceptDistrict && !districtRequest.test(text) };
}
