import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { civicPlaceTerms } from '../civic-dictionary/place-terms';

export const restroomDataset = 'https://data.cityofnewyork.us/d/i7jb-7jku';
export const restroomLocator = 'https://portal.311.nyc.gov/article/?kanumber=KA-03643';
export const restroomAssetPath = `${import.meta.env?.BASE_URL ?? '/'}restrooms/`;
export const restroomProvenance = `${restroomAssetPath}PROVENANCE.json`;
export const restroomAddressPrompt = 'Which NYC street address should I check for public restrooms?';
export const restroomRadius = 0.5;
export const restroomExample = 'Where’s the nearest wheelchair-accessible public restroom to 360 Adams St, Brooklyn?';

export type RestroomFilters = { wheelchair: boolean; changing: boolean };
export type RestroomTime = { weekday: string; minute: number };
export type RestroomQuery = { location: MapLocation; filters: RestroomFilters; time?: RestroomTime };

const { restroom, wheelchairAccess: wheelchair } = civicPlaceTerms;
const publicLookup = /\b(?:public|near(?:by|est)?|closest|around|find|where|locator|open now|looking for|with(?: a)? changing)\b/i;
const legalQuestion = /\b(?:laws?|rules?|regulations?|legal|illegal|required|requirements?|mandate[ds]?|must|entitled|have to|permit)\b|§/i;
const playgroundLookup = /\bplay\s?grounds?\s+(?:near|around|in|with|that|have)\b/i;
const privateFacility = /\b(?:my|our|your)\s+(?:apartment|office|restaurant|building)\b/i;
const publicRestroom = new RegExp(`\\bpublic\\s+(?:${wheelchair.source}\\s+)?${restroom.source}`, 'i');
const changing = /\b(?:changing (?:tables?|stations?)|baby changing)\b/i;
const openNow = /\b(?:open (?:right )?now|(?:currently|now) open|open at the moment)\b/i;
const otherTime = /\b(?:open (?:at|on|after|before|until|past|late|today|tomorrow|tonight|this)|(?:today|tomorrow|tonight|weekends?)\b|on (?:mon|tues|wednes|thurs|fri|satur|sun)days?\b)/i;
const nycClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function restroomQuestion(address: string, filters: RestroomFilters, now = false) {
  return `Find ${filters.wheelchair ? 'wheelchair-accessible ' : ''}public restrooms near ${address}${filters.changing ? ' with a changing table' : ''}${now ? ' open now' : ''}.`;
}

export const restroomDraft = restroomQuestion('[NYC address]', { wheelchair: false, changing: false });

export function isRestroomQuestion(question: string, selected = false) {
  return !legalQuestion.test(question) && !playgroundLookup.test(question) && !privateFacility.test(question)
    && restroom.test(question) && (selected || publicLookup.test(question) || wheelchair.test(question));
}

export function specifiesPublicRestroomSearch(question: string) {
  return publicRestroom.test(question) || changing.test(question) || openNow.test(question) || otherTime.test(question);
}

export function parseRestroomQuestion(question: string, location?: MapLocation, now = new Date()) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  if (!location) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : restroomAddressPrompt } as const;
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  if (/\b(?:without (?:a |an )?(?:changing|wheelchair)|(?:non[- ]|not )accessible)\b/i.test(wording)) {
    return { kind: 'unsupported', message: 'Try asking for published wheelchair access or a changing table. You can also show all nearby listings.' } as const;
  }
  if (otherTime.test(wording)) return { kind: 'unsupported', message: 'Ask for published hours or for restrooms open now. The results link to the operator for a specific date or time.' } as const;
  const filters = { wheelchair: wheelchair.test(wording), changing: changing.test(wording) };
  let time: RestroomTime | undefined;
  if (openNow.test(wording)) {
    const parts = nycClock.formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value;
    time = { weekday: value('weekday') ?? '', minute: Number(value('hour')) * 60 + Number(value('minute')) };
  }
  const parameters: RestroomQuery = { location, filters, time };
  return { kind: 'ready', parameters } as const;
}
