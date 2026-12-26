import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';

export const stormwaterAddressPrompt = 'Which NYC street address should I check on the stormwater map?';
export const stormwaterQuestion = 'Does the City’s stormwater map show flooding around 360 Adams St, Brooklyn?';
export const stormwaterDraft = 'Does the City’s stormwater map show flooding around [NYC address]?';
export const cityStormwaterMap = 'https://experience.arcgis.com/experience/6f5482ced986448a8ba86a0e9bb8ad88/';
export const stormwaterDataset = 'https://data.cityofnewyork.us/d/9i7c-xyvv';
export const stormwaterProvenance = `${import.meta.env.BASE_URL}stormwater/PROVENANCE.json`;
export const notifyNyc = 'https://a858-nycnotify.nyc.gov/notifynyc/Home';
export const stormwaterMapRadius = .55;

const flood = /\b(?:flood\w*|ponding|storm[ -]?water)\b/i;
const modeled = /\b(?:maps?|modeled|scenario|heavy rain|risk|depth bands?|storm[ -]?water flood(?:s|ing)?)\b/i;
const live = /\b(?:now|today|tonight|tomorrow|currently|live|this (?:morning|afternoon|evening|weekend)|forecast|flood(?:ing)? (?:alerts?|watch|warnings?)|(?:will|going to).{0,30}\bflood)\b/i;
const otherScope = /\b(?:fema|flood insurance|coastal|storm surge|evacuation zones?|sea[ -]level rise|extreme (?:flood\w*|rain\w*)|century|\d+[ -]year|(?:19|20)\d{2}|yesterday|last (?:night|week|month|year)|during (?:ida|sandy|ophelia)|report(?:ing)? (?:a |the )?flood)\b/i;
const rainfallRate = /\b(\d+(?:\.\d+)?)\s*(?:inches|in\.?)\s*(?:per|\/)\s*(?:hour|hr)\b/gi;
const placeCue = /\b(?:where|near|around|at|address|my (?:block|building|street|home)|this (?:block|building|street|address))\b/i;
const law = /\b(?:law|legal|lawsuit|landlord|insurance|disclosure|requirements?|permits?)\b/i;

export function isStormwaterQuestion(question: string) {
  return flood.test(question) && (modeled.test(question) || live.test(question) || placeCue.test(question)) && !law.test(question);
}

export function parseStormwaterQuestion(question: string, { address }: { address?: MapLocation }) {
  const span = findAddressSpan(question, question.length, true);
  const topic = span ? question.slice(0, span.start) + ' ' + question.slice(span.end) : question;
  if (live.test(topic)) {
    return { kind: 'unsupported', live: true, message: 'For current flooding and weather alerts, check Notify NYC. This map shows a modeled rainfall scenario.' } as const;
  }
  if (otherScope.test(topic) || [...topic.matchAll(rainfallRate)].some(rate => Number(rate[1]) !== 2.13)) {
    return { kind: 'unsupported', message: 'This lookup covers the City’s 2.13-inches-per-hour rainfall scenario at current sea levels.' } as const;
  }
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'The stormwater snapshot covers street addresses in New York City.' } as const;
  }
  if (!address) return { kind: 'clarify', missing: 'address', prompt: stormwaterAddressPrompt } as const;
  return { kind: 'ready', parameters: address } as const;
}
