import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { canonicalizeCivicServices } from '../civic-dictionary/services';

const topic = /\b(?:ahvs?|after[-\s\p{Pd}]+hours?\s+(?:construction|variances?|permits?|work)|(?:construction|work|permits?|variances?)\s+after[-\s\p{Pd}]+hours?|(?:dob\s+(?:construction\s+)?|construction\s+)variances?)\b/iu;
const nightWorkSubject = String.raw`(?:(?:building|site)\s+work|construction|work)`;
const nightWork = new RegExp(String.raw`\b(?:(?:overnight|night(?:[-\s\p{Pd}]*time)?|late[-\s\p{Pd}]+night)\s+${nightWorkSubject}|${nightWorkSubject}\s+(?:overnight|at night|after midnight))\b`, 'iu');
const constructionSubject = /\b(?:construction|dob|permits?|variances?)\b/i;
const ruleQuestion = /\b(?:allowed|legal|illegal|do (?:i|we|they) need|are (?:permits|variances) required|rules?|regulations?|requirements?|how (?:do|can) (?:i|we|they|you) (?:get|apply|report)|complaints?|zoning)\b|§/i;
const recordedAuthorization = /^(?:(?:which|what)\s+(?:of the\s+)?|(?:show|find|list)\s+(?:me\s+)?(?:the\s+)?)(?:(?:dob|after[- ]hours|construction|building|overnight|nighttime)\s+)*(?:permits|variances)\s+(?:that\s+)?allowed\b/i;
const months = 'january february march april may june july august september october november december'.split(' ');
const monthSyntax = months.map(name => name.length > 3 ? `(?:${name}|${name.slice(0, 3)}${name === 'september' ? 't?' : ''})` : name).join('|');
const namedDate = new RegExp(`\\b(${monthSyntax})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+((?:19|20)\\d{2}))?\\b`, 'gi');
const nycDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

export type AfterHoursContext = { address?: MapLocation; date?: string; time?: string };
export type AfterHoursRequest = { location: MapLocation; date: string; time?: string; overnight?: true };
export type AfterHoursFact = 'address' | 'date' | 'time';
export const afterHoursAddressPrompt = 'Which NYC street address should I check for permits?';
export const afterHoursDatePrompt = 'Which date should I check? Enter one calendar date.';
const afterHoursTimePrompt = 'What time should I check? Use a specific time, such as 7 AM or midnight.';

export function isAfterHoursConstructionQuestion(question: string) {
  const text = canonicalizeCivicServices(question, 'DOB');
  const ruleTerms = text.replace(recordedAuthorization, 'permits');
  return !ruleQuestion.test(ruleTerms) && (topic.test(text) || nightWork.test(text) && constructionSubject.test(text));
}

export function isPermitDate(value: string) {
  if (!/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function nextPermitDate(value: string, offset = 1) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function isPermitTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function readNycCalendarDate(text: string, now = new Date()) {
  const today = nycDate.format(now);
  const dates = new Set([...text.matchAll(/\b(?:19|20)\d{2}-\d\d-\d\d\b/g)].map(match => match[0]));
  for (const [, month, day, year = today.slice(0, 4)] of text.matchAll(namedDate)) {
    const number = months.findIndex(name => name.startsWith(month.toLowerCase().slice(0, 3))) + 1;
    dates.add(`${year}-${String(number).padStart(2, '0')}-${day.padStart(2, '0')}`);
  }
  if (/\btoday\b/i.test(text)) dates.add(today);
  if (/\byesterday\b/i.test(text)) dates.add(nextPermitDate(today, -1));
  const [date] = dates;
  return dates.size === 1 && isPermitDate(date) ? date : undefined;
}

function timeIn(text: string) {
  const matches = [...text.matchAll(/\b(?:at|around)\s+(midnight|noon|(?:1[0-2]|[1-9])(?::[0-5]\d)?\s*[ap]\.?m\.?|(?:[01]?\d|2[0-3]):[0-5]\d)\b/gi)];
  if (matches.length > 1 || /\b(?:before|after|between)\s+(?:\d{1,2}\b|midnight|noon)/i.test(text)) return { invalid: true };
  const raw = matches[0]?.[1].toLowerCase();
  if (!raw) return { invalid: /\b(?:at|around)\s+\d{1,2}(?=[:\s?.!,]|$)/i.test(text) };
  if (raw === 'midnight' || raw === 'noon') return { time: raw === 'midnight' ? '00:00' : '12:00' };
  const [hour, minute = '00'] = raw.replace(/\s*[ap]\.?m\.?$/, '').split(':');
  const value = /[ap]\.?m\.?$/.test(raw) ? Number(hour) % 12 + (/p\.?m\.?$/.test(raw) ? 12 : 0) : Number(hour);
  return { time: `${String(value).padStart(2, '0')}:${minute}` };
}

export function parseAfterHoursQuestion(question: string, context: AfterHoursContext, now = new Date()) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'The DOB snapshot covers addresses in New York City.' } as const;
  if (!context.address) return { kind: 'clarify', missing: 'address', prompt: afterHoursAddressPrompt } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const text = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const date = context.date && isPermitDate(context.date) ? context.date : readNycCalendarDate(text, now);
  if (!date) return { kind: 'clarify', missing: 'date', prompt: afterHoursDatePrompt } as const;
  const time = context.time && isPermitTime(context.time) ? { time: context.time } : timeIn(text);
  if (time.invalid) return { kind: 'clarify', missing: 'time', prompt: afterHoursTimePrompt } as const;
  const parameters: AfterHoursRequest = { location: context.address, date, time: time.time };
  if (!time.time && nightWork.test(text)) parameters.overnight = true;
  return { kind: 'ready', parameters } as const;
}
