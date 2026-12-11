import type { BoardStatQuery, BoardStatQueryContext } from './types';
export type { BoardStatQueryContext } from './types';

const boroughs = [
  { label: 'Manhattan', number: 1, districts: 12 },
  { label: 'Bronx', number: 2, districts: 12 },
  { label: 'Brooklyn', number: 3, districts: 18 },
  { label: 'Queens', number: 4, districts: 14 },
  { label: 'Staten Island', number: 5, districts: 3 },
];

const boroughNames = '(manhattan|(?:the )?bronx|brooklyn|queens|staten island)';
const districtTerm = '(?:(?:community )?(?:district|board)|c\\.?[db]\\.?)';
const districtNumber = '(\\d{1,3})(?:st|nd|rd|th)?\\b';
const namedDistrict = new RegExp(`\\b${boroughNames}\\s+(?:${districtTerm}\\s*)?#?${districtNumber}(?![-./]\\d)`, 'gi');
const districtInBorough = new RegExp(`\\b${districtTerm}\\s*#?${districtNumber}(?:\\s+in\\s+|,\\s*|\\s+)${boroughNames}\\b`, 'gi');
const numberedDistrict = new RegExp(`\\b${districtTerm}\\s*#?${districtNumber}(?![-./]\\d)`, 'gi');
const sameDistrict = /\b(?:the\s+)?same\s+(?:community\s+)?district\b/gi;
const unspecifiedDistrict = /\b(?:my|our|this|that)\s+(?:community\s+)?district\b/gi;
const ordinalDistrict = new RegExp(`\\b${districtNumber}\\s+${districtTerm}\\s+(?:in\\s+)?${boroughNames}\\b`, 'gi');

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

const metric = '(?:311 (?:service )?(?:requests|complaints)|(?:service )?requests (?:did )?311(?: receive)?|complaints (?:did )?311(?: receive)?)';
const countLead = "(?:how many(?: total)?|(?:show(?: me)?|give me|what (?:is|was)|what['’]s|find|count) (?:the )?(?:total(?: number)?|count|number)(?: of)?|(?:the )?(?:number|count|total(?: number)?) of)";
const countSyntax = new RegExp(`^(?:boardstat[ :,-]+)?(?:please\\s+)?(?:(?:can|could|would) you )?(?:${countLead}\\s+(?:nyc\\s+)?${metric}|count\\s+${metric}|${metric}\\s+(?:total|count))\\b`, 'i');
const otherCalculation = /\b(?:compared|comparisons?|compare|versus|vs\.?|more|fewer|change|growth|rate|average|median|percent(?:age)?|trend|breakdown|between|quarter|weekly|annual|yearly|daily|per (?:day|week|month)|since|through|by (?:agency|category|type)|top|most common)\b/i;
const otherGeography = /\b(?:(?:city )?council districts?|(?:police )?precincts?|school districts?|citywide|all boroughs|across nyc)\b/i;
const harmless = /\b(?:were|was|are|is|there|been|had|got|did|record(?:ed)?|open(?:ed)?|creat(?:e|ed)|fil(?:e|ed)|submit(?:ted)?|made|logged|reported|receiv(?:e|ed)|in|on|for|from|during|across|the|a|an|of|community|board|district|cd|cb|nyc|new york city|please)\b/gi;
const unsupported = { kind: 'unsupported' as const, message: 'This BoardStat preview counts all 311 service requests created in one NYC community district during one calendar month.' };

function normalize(text: string) {
  return text.trim().replace(/\b3-1-1\b/g, '311').replace(/[‐‑‒–]/g, '-').replace(/\s+/g, ' ');
}

export function isBoardStatQuestion(question: string) {
  const text = normalize(question);
  return countSyntax.test(text) || /^boardstat(?:\b|$)/i.test(text)
    || /\b(?:how many|(?:total|count|number|average)(?: of)?|compare|comparison of|trend in)\s+(?:nyc\s+)?311\s+(?:[a-z -]{0,35}\s)?(?:requests?|complaints?|reports?|calls?)\b/i.test(text);
}

export function boardStatDistrictLabel(value: string) {
  if (!/^[1-5]\d{2}$/.test(value)) return;
  const code = Number(value);
  const borough = boroughs[Math.floor(code / 100) - 1];
  const district = code % 100;
  if (district > 0 && district <= borough.districts) return `${borough.label} Community District ${district}`;
}

function districtId(number: string, name?: string) {
  const value = Number(number);
  const borough = name && boroughs.find(entry => entry.label.toLowerCase() === name.toLowerCase().replace(/^the /, ''));
  const id = String(borough && value < 100 ? borough.number * 100 + value : value);
  return boardStatDistrictLabel(id) && (!borough || Number(id[0]) === borough.number) ? id : undefined;
}

function districtsIn(text: string, contextId?: string) {
  const values = new Set<string>();
  let incomplete = false;
  function retain(id?: string) { if (id) values.add(id); else incomplete = true; }
  const rest = text
    .replace(districtInBorough, (_, number: string, borough: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(ordinalDistrict, (_, number: string, borough: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(namedDistrict, (_, borough: string, number: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(numberedDistrict, (_, number: string) => { retain(districtId(number)); return ' '; })
    .replace(sameDistrict, () => { retain(contextId && districtId(contextId)); return ' '; })
    .replace(unspecifiedDistrict, () => { retain(); return ' '; });
  return { values, incomplete, rest };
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

function detailDistrict(value: string, contextId?: string) {
  const text = normalize(value);
  if (/^#?[1-5]\d{2}$/.test(text)) return districtId(text.replace('#', ''));
  const parsed = districtsIn(text, contextId);
  return parsed.values.size === 1 && !parsed.incomplete && !parsed.rest.replace(/[?.!\s]/g, '') ? firstOf(parsed.values) : undefined;
}

function detailMonth(value: string, now: Date) {
  const parsed = monthsIn(normalize(value), now);
  return parsed.values.size === 1 && !parsed.incomplete && !parsed.rest.replace(/[?.!\s]/g, '') ? firstOf(parsed.values) : undefined;
}

export function parseBoardStatQuestion(question: string, { detail, districtId: contextId, now = new Date() }: BoardStatQueryContext = {}): BoardStatQuery {
  const text = normalize(question);
  const match = countSyntax.exec(text);
  if (!match || text.length > 500 || otherCalculation.test(text) || otherGeography.test(text)) return unsupported;
  const district = districtsIn(text.slice(match[0].length), contextId);
  const month = monthsIn(district.rest, now);
  if (district.values.size > 1 || month.values.size > 1) return unsupported;

  const rest = month.rest.replace(harmless, '').replace(/[,.?!#()\s]/g, '');
  if (rest) {
    const withoutDate = month.rest.replace(bareMonth, '').replace(/\b(?:\d{4}|this month|this year|last year)\b/gi, '');
    const withoutBorough = withoutDate.replace(new RegExp(`\\b${boroughNames}\\b`, 'gi'), '');
    if (withoutBorough.replace(harmless, '').replace(/[,.?!#()\s]/g, '')
      || (month.values.size && withoutDate !== month.rest) || (district.values.size && withoutBorough !== withoutDate)) return unsupported;
  }

  const districtId = !district.incomplete && firstOf(district.values) || (detail?.district && detailDistrict(detail.district, contextId));
  if (!districtId) return { kind: 'clarify', missing: 'district', prompt: 'Which NYC community district? Give the borough and district number, for example Brooklyn Community District 4.' };
  const period = !month.incomplete && firstOf(month.values) || (detail?.month && detailMonth(detail.month, now));
  if (!period) return { kind: 'clarify', missing: 'month', prompt: 'Which calendar month and year? For example, October 2026.' };
  return { kind: 'ready', parameters: { districtId, month: period } };
}
