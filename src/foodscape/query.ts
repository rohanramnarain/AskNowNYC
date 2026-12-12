import type { MapLocation } from '../addresses/types';
import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import { parseCommunityDistricts } from '../locations/community-districts';

export const foodDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type FoodService = 'pantry' | 'kitchen';
export type FoodQuery = { kind: 'address'; location: MapLocation } | { kind: 'district'; id: string };

const pantry = /\b(?:food\s+)?pantr(?:y|ies)\b|\bfree groceries\b/i;
const kitchen = /\b(?:soup|community) kitchens?\b|\bfree (?:hot )?meals?\b/i;
const foodHelp = /\b(?:foodscape|food help|food assistance|free food|find food|help (?:getting|with) food)\b/i;
const legalOrServiceEligibility = /\b(?:laws?|illegal|regulations?|rules?|permits?|licenses?|snap|wic|apply|eligib\w*|qualif\w*)\b/i;
const savedPlace = /\b(?:near me|where I live|(?:same|this|that|my) (?:address|block|place))\b/i;
const weekday = /\b(mon(?:days?)?|tue(?:sdays?|s)?|wed(?:nesdays?)?|thu(?:rsdays?|rs?|r)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?)\b/gi;
const timeOfDay = /\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?\s*m\b\.?|\b(\d|[01]\d|2[0-3]):([0-5]\d)\b|\b(noon|midnight)\b/gi;
const relativeDay = /\b(today|tomorrow|(?:right )?now)\b/gi;
const nycTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

export const foodPlacePrompt = 'Which NYC street address or community district should I check?';
export type FoodRequest = {
  area: FoodQuery;
  services: FoodService[];
  days?: number[];
  minute?: number;
  dateSensitive: boolean;
};
export type FoodQuestion = { kind: 'ready'; request: FoodRequest } | { kind: 'detail'; message: string };

export const isFoodQuestion = (text: string, selected = false) =>
  !legalOrServiceEligibility.test(text) && (selected || pantry.test(text) || kitchen.test(text) || foodHelp.test(text));
export const wantsFoodSavedPlace = (text: string, selected = false) => isFoodQuestion(text, selected) && savedPlace.test(text);

export function isFoodDistrictShorthand(text: string) {
  const { values, incomplete, rest } = parseCommunityDistricts(text, undefined, true);
  return (values.size > 0 || incomplete) && /^[\s.,?!]*$/.test(rest);
}

export function parseFoodQuestion(question: string, address?: MapLocation, districtId?: string, now = new Date()): FoodQuestion {
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const text = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const district = parseCommunityDistricts(text, districtId, true);
  if (district.values.size > 1 || district.incomplete && !address) {
    return { kind: 'detail', message: 'Which NYC community district? Include the borough and district number, such as Brooklyn CD 2.' };
  }
  if (hasOutsideNYCAddress(question)) return { kind: 'detail', message: 'This directory covers NYC. Enter a New York City address or community district.' };
  const districtMatch = district.values.values().next().value;
  if (districtMatch && (span || address)) {
    return { kind: 'detail', message: 'Choose one search area. You can look near a street address or within a community district.' };
  }
  const area = districtMatch ? { kind: 'district', id: districtMatch } as const
    : address ? { kind: 'address', location: address } as const : undefined;
  if (!area) return { kind: 'detail', message: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter a community district.'
    : foodPlacePrompt };

  const remainder = district.rest;
  if (/\b(?:next|last|previous|this)\s+(?:mon|tue|wed|thu|fri|sat|sun|week)|\b(?:radius|miles?|kilometers?|blocks)\b|\b\d{4}-\d\d-\d\d\b|\b\d{1,2}\/\d{1,2}\b/i.test(remainder)) {
    return { kind: 'detail', message: 'Try a weekday and optional time. Address searches cover about one mile, and district searches cover the named district.' };
  }
  if (/\b(?:before|after|until|between)\s+(?:\d|noon|midnight)|\b(?:morning|afternoon|evening|tonight)\b/i.test(remainder)) {
    return { kind: 'detail', message: 'What time should I check? Try a weekday and a specific time, such as Saturday at 11 AM.' };
  }

  const days = new Set([...remainder.matchAll(weekday)].map(match => foodDays.findIndex(day => day.toLowerCase().startsWith(match[1].slice(0, 3).toLowerCase()))));
  if (/\bweekends?\b/i.test(remainder)) { days.add(5); days.add(6); }
  if (/\bweekdays?\b/i.test(remainder)) for (let day = 0; day < 5; day++) days.add(day);

  const relative = [...remainder.matchAll(relativeDay)].map(match => match[1].toLowerCase());
  const parts = relative.length ? nycTime.formatToParts(now) : [];
  const value = (key: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === key)?.value;
  if (relative.length) {
    const today = foodDays.findIndex(day => day === value('weekday'));
    for (const day of relative) days.add((today + Number(day === 'tomorrow')) % 7);
  }

  const times = [...remainder.matchAll(timeOfDay)];
  const clock = times[0];
  const isNow = relative.some(day => day.endsWith('now'));
  if (times.length > 1 || clock && isNow || clock && !days.size) {
    return { kind: 'detail', message: 'Which weekday and time should I check? For example, Saturday at 11 AM.' };
  }
  if (!clock && /\bat\s+\d{1,2}\b/i.test(remainder)) {
    return { kind: 'detail', message: 'Include AM or PM for the time, such as Saturday at 11 AM.' };
  }
  const minute = clock
    ? clock[6] ? (clock[6].toLowerCase() === 'noon' ? 720 : 0)
      : clock[4] ? Number(clock[4]) * 60 + Number(clock[5])
      : (Number(clock[1]) % 12 + (clock[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(clock[2] ?? 0)
    : isNow ? Number(value('hour')) * 60 + Number(value('minute')) : undefined;
  const services: FoodService[] = [];
  if (pantry.test(text)) services.push('pantry');
  if (kitchen.test(text)) services.push('kitchen');
  return { kind: 'ready', request: { area, services: services.length ? services : ['pantry', 'kitchen'],
    days: days.size ? [...days].sort() : undefined, minute, dateSensitive: relative.length > 0 } };
}
