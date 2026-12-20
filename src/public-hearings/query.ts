import { findAddressSpan, hasAddressText, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { isPermitDate, readNycCalendarDate } from '../after-hours/query';
import { cityRecordHearingTerms } from '../civic-dictionary/service-aliases';

export const cityRecordDataset = 'https://data.cityofnewyork.us/d/dg92-zbpx';
export const cityRecordSite = 'https://a856-cityrecord.nyc.gov/Section';
export const cityRecordNotice = (id: string) => `https://a856-cityrecord.nyc.gov/RequestDetail/${id}`;
export const isNoticeId = (value: unknown): value is string => typeof value === 'string' && /^\d{11}$/.test(value);
export const hearingsProvenance = `${import.meta.env?.BASE_URL ?? '/'}public-hearings/PROVENANCE.json`;
export const hearingsDraft = 'What public hearings were near [NYC address] on December 9, 2026?';
export const hearingsExample = hearingsDraft.replace('[NYC address]', '360 Adams St, Brooklyn');
export const hearingsPlacePrompt = 'Which NYC street address or borough should I check? You can also ask for citywide hearings.';
export const hearingsDatePrompt = 'Which date should I check for public hearings?';
export const hearingBoroughs = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'] as const;
export type HearingBorough = typeof hearingBoroughs[number];
export type HearingScope = { location: MapLocation } | { borough: HearingBorough } | { noticeId: string } | { citywide: true };
export type HearingQuery = { scope: HearingScope; date: string };

export const nearbyHearingQuestion = (address: string, date: string) => `What public hearings were near ${address} on ${date}?`;
export const areaHearingQuestion = (area: string, date: string) => `What public hearings were in ${area} on ${date}?`;

export function isPublicHearingsQuestion(text: string) {
  return (/\b(?:public hearings?|land[- ]use hearings?|ulurp hearings?)\b/i.test(text) || cityRecordHearingTerms.test(text))
    && !/\b(?:laws?|rules?|regulations?|requirements?|definition)\b|§/i.test(text)
    && !/^\s*what (?:is|are) (?:an? |the )?public hearings?[?.!\s]*$/i.test(text);
}

export function parseHearingsQuestion(question: string, address?: MapLocation, selectedDate?: string, noticeId?: string, now = new Date()) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'The City Record lookup covers New York City hearings.' } as const;
  }
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  if (/\b(?:\d+(?:\.\d+)?|one|two|three|four|five|ten) miles?\b/i.test(wording)) {
    return { kind: 'unsupported', message: 'Nearby results cover half a mile. You can also check a whole borough.' } as const;
  }
  const boroughs = hearingBoroughs.filter(borough => new RegExp(`\\b${borough}\\b`, 'i').test(wording));
  const citywide = /\b(?:citywide|across (?:nyc|new york city)|all five boroughs|in (?:nyc|new york city))\b/i.test(wording);
  let scope: HearingScope | undefined;
  if (isNoticeId(noticeId)) scope = { noticeId };
  else if (address) scope = { location: address };
  else if (!span && !hasAddressText(question)) {
    if (citywide) scope = { citywide: true };
    else if (boroughs.length === 1) scope = { borough: boroughs[0] };
  }
  if (!scope) return { kind: 'clarify', missing: 'address', prompt: hearingsPlacePrompt } as const;
  const date = selectedDate && isPermitDate(selectedDate) ? selectedDate : readNycCalendarDate(wording, now);
  if (!date) return { kind: 'clarify', missing: 'date', prompt: hearingsDatePrompt } as const;
  return { kind: 'ready', parameters: { scope, date } } as const;
}
