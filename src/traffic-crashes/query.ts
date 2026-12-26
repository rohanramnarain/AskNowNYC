import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { cyclistTerms, motorVehicleCollision, pedestrianShorthand, pedestrianTerms } from '../civic-dictionary/traffic-terms';

export const crashDataset = 'https://data.cityofnewyork.us/d/h9gi-nx95';
export const crashAssetPath = `${import.meta.env?.BASE_URL ?? '/'}traffic-crashes/`;
export const crashProvenance = `${crashAssetPath}PROVENANCE.json`;
export const crashRecordUrl = (id: string) => `https://data.cityofnewyork.us/resource/h9gi-nx95.json?collision_id=${encodeURIComponent(id)}`;
export const crashYear = 2025;
export const crashRadius = 0.5;
export const crashExample = 'Where were cyclists injured in reported crashes within half a mile of 360 Adams St, Brooklyn, in 2025?';
export const crashAddressPrompt = 'Which NYC street address should I check for reported traffic crashes?';
export type CrashFilter = 'cyclist' | 'pedestrian' | 'either';
export type CrashQuery = { location: MapLocation; filter: CrashFilter };

const crash = /\b(?:crash(?:es)?|collisions?|accidents?)\b/i;
const traffic = /\b(?:nypd|traffic|vehicle|car|bike|bicycle|pedestrian|motorcycle|street|road)\b/i;
const injury = /\b(?:injur\w*|hurt|struck|hit|herid[oa]s?|lesionad[oa]s?)\b/i;
const legal = /\b(?:legal|laws?|fault|liable|liability|insurance|how to report|report (?:a|an|my|the) (?:crash|collision|accident)|lawsuit|sue|filing a claim|mv[ -]?104)\b|§/i;
const filing = /\breport\s+(?:(?:a|an|my|our|the|this|that)\s+)?(?:(?:motor vehicle|car|bike|bicycle|vehicle|traffic|truck|motorcycle)\s+)*(?:crash|collision|accident)\b|\b(?:file|filing|submit|submitting|fill out|complete|make)\b[^.!?;]{0,48}\b(?:(?:crash|collision|accident) (?:report|form)\b|(?:report|form)\b[^.!?;]{0,40}\b(?:crash|collision|accident)\b)/i;
const requestingReport = /\b(?:get|find|request|obtain|download|look up|see)\b[^.!?;]{0,48}\b(?:crash|collision|accident) report\b/i;

export function crashReportingGuide(question: string) {
  if (filing.test(question)) {
    return { label: 'NYC311 guide to reporting a vehicle crash', url: 'https://portal.311.nyc.gov/article/?kanumber=KA-01220' };
  }
  if (requestingReport.test(question)) {
    return { label: 'NYC311 guide to requesting a crash report', url: 'https://portal.311.nyc.gov/article/?kanumber=KA-03073' };
  }
}
const trafficLookup = /\b(?:near|around|within|reported|injur\w*)\b/i;
const unsupportedType = /\b(?:fatal\w*|killed|deaths?|died|motorist\w*|drivers? injured|e[- ]?bike\w*|scooter\w*|property damage|unreported)\b/i;
const extraPeriod = /\b(?:today|tonight|yesterday|tomorrow|this (?:year|month|week)|(?:last|past|next) (?:\d+\s+)?(?:years?|months?|weeks?|days?)|january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b|\bin may\b|\b(?:before|after|since)\s+(?:19|20)\d{2}\b|\b\d{4}-\d{2}-\d{2}\b/i;
const explicitRadius = /\b(?:within|radius of)\s+((?:[\w./]+\s+){0,6}?)(miles?|mi|feet|foot|ft|kilometers?|km|meters?|m|blocks?)\b/ig;
const halfMileAmount = /^(?:a )?(?:(?:one )?half(?: (?:a|of a))?|1\/2|0?\.50*)$/i;

export function hasTrafficCrashContext(question: string) {
  return crash.test(question) || motorVehicleCollision.test(question) || /\b(?:traffic|nypd|(?:in|during) (?:19|20)\d{2})\b/i.test(question);
}

export function crashQuestion(address: string, filter: CrashFilter) {
  const people = filter === 'cyclist' ? 'cyclists' : filter === 'pedestrian' ? 'pedestrians' : 'cyclists or pedestrians';
  return `Where were ${people} injured in reported crashes near ${address} in 2025?`;
}

export const crashDraft = crashQuestion('[NYC address]', 'either');

export function isTrafficCrashQuestion(question: string) {
  const vulnerableUser = cyclistTerms.test(question) || pedestrianTerms.test(question);
  const collision = crash.test(question) || motorVehicleCollision.test(question);
  return !legal.test(question) && !crashReportingGuide(question) && (vulnerableUser && injury.test(question)
    || collision && (traffic.test(question) || vulnerableUser || pedestrianShorthand.test(question) || trafficLookup.test(question)));
}

export function trafficCrashFilter(wording: string): CrashFilter {
  const cyclist = cyclistTerms.test(wording);
  const pedestrian = pedestrianTerms.test(wording) || pedestrianShorthand.test(wording);
  return cyclist === pedestrian ? 'either' : cyclist ? 'cyclist' : 'pedestrian';
}

export function parseTrafficCrashQuestion(question: string, address?: MapLocation) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'The crash snapshot covers addresses in New York City.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const years = wording.match(/\b(?:19|20)\d{2}\b/g) ?? [];
  if (years.some(year => Number(year) !== crashYear) || extraPeriod.test(wording)) {
    return { kind: 'unsupported', message: 'This snapshot covers the 2025 calendar year. Ask about crashes in 2025.' } as const;
  }
  if (unsupportedType.test(wording)) {
    return { kind: 'unsupported', message: 'This lookup covers reported crashes with cyclist or pedestrian injuries.' } as const;
  }
  const distances = wording.replace(/[‐‑–-]/g, ' ').matchAll(explicitRadius);
  if ([...distances].some(([, amount, unit]) => !/^(?:mi|miles?)$/i.test(unit) || !halfMileAmount.test(amount.trim().replace(/\s+/g, ' ')))) {
    return { kind: 'unsupported', message: 'This lookup uses a half-mile straight-line radius. Try asking for crashes near an address.' } as const;
  }
  if (!address) return { kind: 'clarify', missing: 'address', prompt: crashAddressPrompt } as const;
  return { kind: 'ready', parameters: { location: address, filter: trafficCrashFilter(wording) } } as const;
}
