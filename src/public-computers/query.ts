import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { publicComputerAliases } from '../civic-dictionary/service-aliases';

export const computerAssetPath = (import.meta.env?.BASE_URL ?? '/') + 'public-computers/';
export const computerProvenance = computerAssetPath + 'PROVENANCE.json';
export const computerDataset = 'https://data.cityofnewyork.us/d/sejx-2gn3';
export const computerAddressPrompt = 'Which NYC street address should I check for public computers?';
export const computerRadius = 1;
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type ComputerDay = (typeof weekdays)[number];
export type ComputerQuery = { location: MapLocation; wheelchair: boolean; day?: ComputerDay };

const publicComputer = /\b(?:public computers?|computer (?:labs?|access|centers?|workstations?))\b/i;
const facility = /\b(?:librar(?:y|ies)|community centers?)\b/i;
const computer = /\b(?:computers?|desktops?|pcs?)\b/i;
const lookup = /\b(?:find|where|closest|near(?:by|est)?|around|looking for|use)\b/i;
const legal = /\b(?:laws?|regulations?|legal|illegal|mandate[ds]?)\b|§/i;
const wheelchair = /\b(?:wheel\s?chair|accessible|accessibility|ada)\b/i;
const liveAvailability = /\b(?:open (?:right )?now|currently open|today|tomorrow|tonight)\b|\b\d{1,2}(?::\d{2})?\s*[ap]\.?m\b/i;
const calendarDate = /\b(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i;

export function computerQuestion(address: string, accessible = false, day?: ComputerDay) {
  return `Where can I use a public computer near ${address}${accessible ? ' at a wheelchair-accessible site' : ''}${day ? ` on ${day}` : ''}?`;
}

export const computerExample = computerQuestion('360 Adams St, Brooklyn', false, 'Saturday');
export const computerDraft = computerQuestion('[NYC address]');

export function isPublicComputerQuestion(question: string) {
  return !legal.test(question) && (publicComputer.test(question) || publicComputerAliases.test(question)
    || computer.test(question) && lookup.test(question) && (facility.test(question) || /\buse (?:a |the )?computers?\b/i.test(question)));
}

export function parseComputerQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  if (!location) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : computerAddressPrompt } as const;

  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const days = weekdays.filter(day => new RegExp(`\\b${day}s?\\b`, 'i').test(wording));
  if (liveAvailability.test(wording) || calendarDate.test(wording) || days.length > 1) {
    return { kind: 'unsupported', message: 'Ask for published weekly hours or one day of the week. Check with the site for current hours and computer availability.' } as const;
  }
  const parameters: ComputerQuery = { location, wheelchair: wheelchair.test(wording), day: days[0] };
  return { kind: 'ready', parameters } as const;
}
