import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { isPermitDate, nextPermitDate, readNycCalendarDate } from '../after-hours/query';
import { organicsTerms, sanitationAgencyTerms } from '../civic-dictionary/service-aliases';

export const pickupAssets = `${import.meta.env?.BASE_URL ?? '/'}trash-pickup/`;
export const pickupProvenance = pickupAssets + 'PROVENANCE.json';
export const pickupDataset = 'https://data.cityofnewyork.us/d/rv63-53db';
export const officialPickupLookup = 'https://www.nyc.gov/assets/dsny/forms/collection-schedule';
export const officialHolidaySchedule = 'https://www.nyc.gov/site/dsny/collection/residents/holiday-schedule.page';
export const pickupAddressPrompt = 'Which NYC street address should I check for pickup?';
export const pickupExample = 'When is trash and recycling pickup at 360 Adams St, Brooklyn?';
export const christmasPickupExample = 'My regular pickup is Friday. What happens on Christmas Day 2026?';
export const pickupDraft = 'When is trash and recycling pickup at [NYC address]?';

const topic = /\b(?:trash|garbage|recycling|sanitation|refuse)\b/i;
const schedule = /\b(?:pick(?:ed|s|ing)?[ -]?up|collect\w*|schedul\w*|when|what day|which day|(?:trash|garbage|recycling|compost) days?)\b/i;
const legal = /\b(?:rules?|laws?|allowed|legal|illegal|regulations?|requires?|required|requirements?|have to|must|fines?|tickets?|violations?|set[ -]?out (?:time|rules?))\b|§/i;
const christmas = /\bchristmas(?:\s+day)?(?!\s+eve\b)(?:\s*,?\s*((?:19|20)\d{2}))?\b/i;
const friday = /\b(?:(?:usual|regular|normally|usually|scheduled)\b[^.!?]{0,60}\bfriday|friday\b[^.!?]{0,24}\b(?:pickup|pick up|collection))\b/i;
const nycYear = new Intl.DateTimeFormat('en', { timeZone: 'America/New_York', year: 'numeric' });

export type PickupQuery = {
  location?: MapLocation;
  date?: string;
  statedFriday: boolean;
  dateUnclear: boolean;
};

export function isTrashPickupQuestion(question: string) {
  return !legal.test(question) && schedule.test(question)
    && (topic.test(question) || sanitationAgencyTerms.test(question) || organicsTerms.test(question) || christmas.test(question));
}

export function pickupQuestion(address: string, date?: string) {
  return date ? `Will DSNY pick up trash and recycling at ${address} on ${date}?`
    : `When is trash and recycling pickup at ${address}?`;
}

export function parsePickupQuestion(question: string, location?: MapLocation, now = new Date()) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'DSNY pickup schedules cover addresses in New York City.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const holiday = christmas.exec(wording);
  const holidayDate = holiday ? `${holiday[1] ?? nycYear.format(now)}-12-25` : undefined;
  const tomorrow = /\btomorrow\b/i.test(wording) ? readNycCalendarDate('today', now) : undefined;
  const date = (tomorrow ? nextPermitDate(tomorrow) : readNycCalendarDate(wording, now)) ?? holidayDate;
  const statedFriday = friday.test(wording);
  const dateUnclear = !date && /\b(?:holiday|christmas|new year|thanksgiving|memorial day|labor day|july fourth|is it (?:on|the))\b/i.test(wording);
  const organics = organicsTerms.test(wording);
  const christmasOnly = date?.endsWith('-12-25') && (!span || organics);
  if (organics && !christmasOnly) return { kind: 'unsupported', message: 'This snapshot covers trash and recycling. Check the official DSNY address lookup for compost and organics pickup.' } as const;
  if (!location && !christmasOnly) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm the address. Pick a suggestion or enter the full NYC street address.' : pickupAddressPrompt } as const;
  return { kind: 'ready', parameters: { location: organics ? undefined : location, date: date && isPermitDate(date) ? date : undefined, statedFriday, dateUnclear } satisfies PickupQuery } as const;
}
