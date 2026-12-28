import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { isPermitDate, nextPermitDate, readNycCalendarDate } from '../after-hours/query';
import { alternateParkingTerms } from '../civic-dictionary/parking-terms';

export const parkingAssets = `${import.meta.env?.BASE_URL ?? '/'}alternate-parking/`;
export const parkingProvenance = parkingAssets + 'PROVENANCE.json';
export const parkingCalendar = 'https://home4.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml';
export const parkingSigns = 'https://data.cityofnewyork.us/d/nfid-uabd';
export const parkingLocator = 'https://nycdotsigns.net/';
export const parkingStatus = 'https://portal.311.nyc.gov/article/?kanumber=KA-01011';
export const parkingAddressPrompt = 'Which NYC street address or block should I check for street cleaning?';
export const parkingDatePrompt = 'Which date should I check for a citywide suspension?';
export const parkingDraft = 'What are the street cleaning hours near [NYC address]?';
export const parkingBlockExample = 'What are the street cleaning hours on Pacific St between Court St and Clinton St, Brooklyn?';
export const parkingHolidayExample = 'Is alternate-side parking suspended near 360 Adams St, Brooklyn, on Christmas Day 2026?';
export const parkingDateQuestion = (date: string) => `Is alternate-side parking suspended on ${date}?`;

export const curbNames = { N: 'North', S: 'South', E: 'East', W: 'West' } as const;
export type CurbSide = keyof typeof curbNames;
type NamedBlock = { borough: string; street: string; ends: [string, string] };
export type ParkingQuery = { kind: 'calendar'; date: string }
  | { kind: 'address'; location: MapLocation; side?: CurbSide }
  | { kind: 'block'; block: NamedBlock; side?: CurbSide };

const law = /§|\b(?:regulations?|(?:what|which|the) law|legal requirements?|penalty|fines?|tickets?|report|appeal|contest)\b/i;
const liveOps = /\b(?:where(?:'s| is) (?:the |my )?(?:street )?sweeper|sweeper (?:passed|coming|location)|track (?:the )?(?:sweeper|broom)|can i park|is it legal)\b/i;
const calendarStatus = /\b(?:suspend\w*|paus(?:e[ds]?|ing)|in effect|cancel\w*|resum\w*|waiv\w*|lift(?:ed)?)\b/i;
const dateReference = /\b(?:holiday\w*|christmas|today|tomorrow|yesterday)\b/i;
const christmas = /\bchristmas(?:\s+day)?(?!\s+eve\b)(?:\s*,?\s*((?:19|20)\d{2}))?\b/i;
const namedBlock = /^(.*?)\s+between\s+([^,?]+?)\s+and\s+([^,?]+?),?\s+(?:in\s+)?(Manhattan|(?:the\s+)?Bronx|Brooklyn|Queens|Staten Island)[.?!\s]*$/i;
const sideName = /\b(north|south|east|west)\s*(?:-\s*)?(?:side|curb)\b/gi;
const boroughNames = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const boroughName = (word: string) => boroughNames.find(borough => borough.toLowerCase() === word.toLowerCase().replace(/^the\s+/, ''));

const streetAliases: Record<string, string> = { AV: 'AVE', AVENUE: 'AVE', STREET: 'ST', ROAD: 'RD', BOULEVARD: 'BLVD',
  PLACE: 'PL', DRIVE: 'DR', LANE: 'LN', COURT: 'CT', TERRACE: 'TER', CIRCLE: 'CIR', SQUARE: 'SQ', HIGHWAY: 'HWY',
  PARKWAY: 'PKWY', EXPRESSWAY: 'EXPY', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W' };

export function parkingStreetName(text: string) {
  const words = text.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(/ +/);
  return words.map((word, index) => {
    const abbreviation = index === words.length - 1 || /^(NORTH|SOUTH|EAST|WEST)$/.test(word)
      || index === 0 && /^(AV|AVENUE)$/.test(word);
    return abbreviation && streetAliases[word] || word.replace(/^(\d+)(?:ST|ND|RD|TH)$/, '$1');
  }).join(' ');
}

export function parkingAddressKey(label: string) {
  const match = /^\d+[a-z]?(?:[-–]\d+[a-z]?)?\s+([^,]+),\s*(.+?)(?:\s+\d{5})?$/i.exec(label);
  const borough = match && boroughName(match[2]);
  return match && borough ? { borough, street: parkingStreetName(match[1]) } : undefined;
}

export function isAlternateParkingQuestion(question: string) {
  return alternateParkingTerms.test(question) && !law.test(question)
    && (!/\brules?\b/i.test(question) || calendarStatus.test(question));
}

export function parseParkingQuestion(question: string, location?: MapLocation, suppliedDate?: string, now = new Date()) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'This snapshot covers New York City.' } as const;
  if (liveOps.test(question)) return { kind: 'unsupported', message: 'Use NYC311 for current street-cleaning status and check the posted signs for other parking restrictions.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const today = readNycCalendarDate('today', now)!;
  const holiday = christmas.exec(wording);
  const namedDate = readNycCalendarDate(wording, now);
  const holidayDate = holiday ? `${holiday[1] ?? today.slice(0, 4)}-12-25` : undefined;
  const dates = new Set([namedDate, holidayDate, /\btomorrow\b/i.test(wording) ? nextPermitDate(today) : undefined].filter(Boolean));
  const [date] = dates;
  const hasNamedDate = /\b(?:19|20)\d\d-\d\d-\d\d\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i.test(wording);
  if (suppliedDate || dates.size || calendarStatus.test(wording) || dateReference.test(wording) || hasNamedDate) {
    const chosen = suppliedDate ?? (dates.size === 1 && (!hasNamedDate || namedDate) ? date : undefined);
    return chosen && isPermitDate(chosen)
      ? { kind: 'ready', parameters: { kind: 'calendar', date: chosen } satisfies ParkingQuery } as const
      : { kind: 'clarify', missing: 'date', prompt: parkingDatePrompt } as const;
  }

  const sides = new Set([...wording.matchAll(sideName)].map(match => match[1][0].toUpperCase() as CurbSide));
  const side = sides.size === 1 ? [...sides][0] : undefined;
  const block = namedBlock.exec(question.trim());
  if (block) {
    const [, head, a, b, place] = block;
    const borough = boroughName(place);
    if (borough) return { kind: 'ready', parameters: { kind: 'block', side, block: { borough,
      street: parkingStreetName(head.replace(/^.*\b(?:on|along|of|for)\s+/i, '')),
      ends: [parkingStreetName(a), parkingStreetName(b)],
    } } satisfies ParkingQuery } as const;
  }
  if (location) return { kind: 'ready', parameters: { kind: 'address', location, side } satisfies ParkingQuery } as const;
  return { kind: 'clarify', missing: 'address', prompt: parkingAddressPrompt } as const;
}
