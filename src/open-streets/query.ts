import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { isPermitDate, readNycCalendarDate } from '../after-hours/query';

export const openStreetsSource = 'https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml#locations';
export const nycPublicSchoolsCalendar = 'https://www.schools.nyc.gov/calendar/2026-2027-school-year-calendar';
export const openStreetsCenterlines = 'https://data.cityofnewyork.us/d/2v4z-66xt';
export const openStreetsProvenance = `${import.meta.env?.BASE_URL ?? '/'}open-streets/PROVENANCE.json`;
export const openStreetsExample = 'Which Open Streets are near 360 Adams St, Brooklyn, on December 18, 2026?';
export const openStreetsDraft = 'Which Open Streets are near [NYC address]?';
export const openStreetsAddressPrompt = 'Which NYC street address should I check for nearby Open Streets?';
export const openStreetsDatePrompt = 'Which date should I check for published Open Streets hours?';
export const openStreetsQuestion = (address: string, date: string) => `Which Open Streets are near ${address} on ${date}?`;

export type OpenStreetsQuery = { location: MapLocation; date: string };

export function isOpenStreetsQuestion(question: string) {
  return /\b(?:open streets?|car[- ]free streets?)\b/i.test(question)
    && !/\b(?:how (?:do|can) (?:i|we|you)|apply|application|legal|rules?|required|requirements?|regulations?)\b|§/i.test(question);
}

export function parseOpenStreetsQuestion(question: string, address?: MapLocation, selectedDate?: string, now = new Date()) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'The DOT Open Streets snapshot covers addresses in New York City.' } as const;
  if (!address) return { kind: 'clarify', missing: 'address', prompt: openStreetsAddressPrompt } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const date = selectedDate && isPermitDate(selectedDate) ? selectedDate : readNycCalendarDate(wording, now);
  if (!date) return { kind: 'clarify', missing: 'date', prompt: openStreetsDatePrompt } as const;
  return { kind: 'ready', parameters: { location: address, date } } as const;
}
