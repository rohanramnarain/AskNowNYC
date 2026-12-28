import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import { canonicalizeCivicServices } from '../civic-dictionary/services';
import { communityBoroughPattern, parseCommunityDistrictDetail, parseCommunityDistricts } from '../locations/community-districts';
import { withoutCommunityNeighborhood } from '../locations/neighborhoods';
export { communityDistrictLabel as boardStatDistrictLabel } from '../locations/community-districts';
import type { BoardStatQuery, BoardStatQueryContext } from './types';
export type { BoardStatQueryContext } from './types';

const monthNames = [
  'jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'jun(?:e)?', 'jul(?:y)?', 'aug(?:ust)?',
  'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?',
];
const monthOrder = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const namedMonth = new RegExp(`\\b(${monthNames.join('|')})\\.?,?\\s+(?:of\\s+)?(\\d{4})\\b(?!-\\d)`, 'gi');
const bareMonth = new RegExp(`\\b(?:${monthNames.join('|')})\\b`, 'gi');
const isoMonth = /\b(\d{4})-(\d{1,2})\b(?!-\d)/g;
const previousMonth = /\b(?:last|previous)\s+(?:calendar\s+)?month\b/gi;
const currentNYCMonth = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', timeZone: 'America/New_York' });

const metric = '(?:311 (?:service )?(?:requests?|complaints?)|(?:service )?requests (?:(?:logged|filed) (?:with|via) |(?:did )?)311(?: receive)?|complaints (?:did )?311(?: receive)?)';
const countAction = "(?:show(?: me)?|pull up|give me|tell me|what (?:is|was)|what['’]s|find|check)";
const countLead = `(?:how many(?: total)?|(?:${countAction}|count) (?:the )?(?:totals?|total number|count|number)(?: of)?|(?:the )?(?:number|count|totals?|total number) of)`;
const monthlyLead = '(?:(?:show(?: me)?|give me|find|list|check|count)\\s+(?:the\\s+)?)?monthly';
const countSyntax = new RegExp(`^(?:boardstat[ :,-]+)?(?:please\\s+)?(?:(?:can|could|would) you )?(?:(?:${countLead}|count|${monthlyLead})\\s+${metric}|(?:${countAction}\\s+(?:the\\s+)?)?(?:${metric}|311)\\s+(?:totals?|count))\\b`, 'i');
const countAfterDistrict = /^(.+?)\s+(311 (?:service )?(?:requests|complaints))\s+(.+?)\s+how many[?.!]*$/i;
const otherCalculation = /\b(?:compared|comparisons?|compare|versus|vs\.?|more|fewer|change|growth|rate|average|median|percent(?:age)?|trend|breakdown|between|quarter|weekly|annual|yearly|daily|per (?:day|week|month)|since|through|by (?:agency|category|type)|top|most common)\b/i;
const otherGeography = /\b(?:(?:city )?council districts?|(?:police )?precincts?|school districts?|citywide|all boroughs|across nyc)\b/i;
const harmless = /\b(?:were|was|are|is|there|been|had|get|got|did|record(?:ed)?|open(?:ed)?|creat(?:e|ed)|fil(?:e|ed)|submit(?:ted)?|made|logged|reported|receiv(?:e|ed)|in|at|near|around|by|on|for|from|during|across|the|a|an|of|community|board|district|cd|cb|nyc|new york city|please)\b/gi;
const unsupported = { kind: 'unsupported' as const, message: 'This BoardStat preview counts all 311 service requests created in one NYC community district during one calendar month.' };

function normalize(text: string) {
  const wording = canonicalizeCivicServices(text.trim().replace(/[‐‑‒–]/g, '-'), '311').replace(/\s+/g, ' ');
  const reordered = countAfterDistrict.exec(wording);
  if (!reordered) return wording;
  const [, place, topic, period] = reordered;
  const district = parseCommunityDistricts(place);
  return district.values.size === 1 && !district.rest.trim()
    ? `How many ${topic} in ${place} ${period}?` : wording;
}

export function isBoardStatQuestion(question: string) {
  const text = normalize(question);
  return countSyntax.test(text) || /^boardstat(?:\b|$)/i.test(text)
    || /\b(?:how many|(?:total|count|number|average)(?: of)?|compare|comparison of|trend in)\s+(?:nyc\s+)?311\s+(?:[a-z -]{0,35}\s)?(?:requests?|complaints?|reports?|calls?)\b/i.test(text);
}

export function isBoardStatMonth(month: string) {
  return /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(month);
}

function monthOf(year: string | number, month: string | number) {
  const result = `${year}-${String(month).padStart(2, '0')}`;
  return isBoardStatMonth(result) ? result : undefined;
}

function lastMonth(now: Date) {
  const parts = currentNYCMonth.formatToParts(now);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const year = Number(parts.find(part => part.type === 'year')?.value);
  return monthOf(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1);
}

function monthsIn(text: string, now: Date) {
  const values = new Set<string>();
  let incomplete = false;
  function retain(month?: string) { if (month) values.add(month); else incomplete = true; }
  const rest = text
    .replace(namedMonth, (_, name: string, year: string) => {
      retain(monthOf(year, monthOrder.indexOf(name.slice(0, 3).toLowerCase()) + 1));
      return ' ';
    })
    .replace(isoMonth, (_, year: string, month: string) => { retain(monthOf(year, month)); return ' '; })
    .replace(previousMonth, () => { retain(lastMonth(now)); return ' '; });
  return { values, incomplete, rest };
}

function firstOf<T>(values: Set<T> | undefined) {
  return values?.values().next().value;
}

function detailMonth(value: string, now: Date) {
  const parsed = monthsIn(normalize(value), now);
  return parsed.values.size === 1 && !parsed.incomplete && !parsed.rest.replace(/[?.!\s]/g, '') ? firstOf(parsed.values) : undefined;
}

export function parseBoardStatQuestion(question: string, { detail, districtId: contextId, now = new Date() }: BoardStatQueryContext = {}): BoardStatQuery {
  const text = normalize(question);
  // The metric contains a number of its own. Only the rest can name a location.
  const metricEnd = countSyntax.exec(text)?.[0].length ?? 0;
  const locationText = text.slice(metricEnd);
  if (hasOutsideNYCAddress(locationText)) return { kind: 'unsupported', message: 'BoardStat covers 311 requests in NYC community districts.' };
  const address = findAddressSpan(locationText, locationText.length, true);
  if (address && /\bat\s*$/i.test(locationText.slice(0, address.start))) return unsupported;
  const withoutAddress = address ? text.slice(0, metricEnd + address.start) + ' ' + locationText.slice(address.end) : text;
  const month = monthsIn(withoutAddress, now);
  // Removing a leading reporting period can leave a separator before the request.
  const count = normalize(month.rest.replace(/^\s*[,:\u2013\u2014-]\s+/, ''));
  const match = countSyntax.exec(count);
  if (!match || text.length > 500 || otherCalculation.test(text) || otherGeography.test(text)) return unsupported;
  const district = parseCommunityDistricts(count.slice(match[0].length), contextId);
  if (district.values.size > 1 || month.values.size > 1) return unsupported;

  const scope = !district.values.size ? withoutCommunityNeighborhood(district.rest) : district.rest;
  const rest = scope.replace(harmless, '').replace(/[,.?!#()\s]/g, '');
  if (rest) {
    const withoutDate = scope.replace(bareMonth, '').replace(/\b(?:\d{4}|this month|this year|last year)\b/gi, '');
    const withoutBorough = withoutDate.replace(new RegExp(`\\b${communityBoroughPattern}\\b`, 'gi'), '');
    if (withoutBorough.replace(harmless, '').replace(/[,.?!#()\s]/g, '')
      || (month.values.size && withoutDate !== scope) || (district.values.size && withoutBorough !== withoutDate)) return unsupported;
  }
  if (address && district.values.size) return unsupported;

  const districtId = !district.incomplete && firstOf(district.values) || (detail?.district && parseCommunityDistrictDetail(normalize(detail.district), contextId));
  if (!districtId) return { kind: 'clarify', missing: 'district', prompt: 'Which NYC community district? Give the borough and district number, for example Brooklyn Community District 4.' };
  const period = !month.incomplete && firstOf(month.values) || (detail?.month && detailMonth(detail.month, now));
  if (!period) return { kind: 'clarify', missing: 'month', prompt: 'Which calendar month and year? For example, October 2026.' };
  return { kind: 'ready', parameters: { districtId, month: period } };
}
