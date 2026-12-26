import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';

export const rainGardenData = 'https://data.cityofnewyork.us/d/df32-vzax';
export const depGardenMap = 'https://experience.arcgis.com/experience/647b00aadb7440dfa4fa561cd02b0db2';
export const rainGardenAssetPath = `${import.meta.env?.BASE_URL ?? '/'}rain-gardens/`;
export const rainGardenProvenance = rainGardenAssetPath + 'PROVENANCE.json';
export const rainGardenRadius = 0.5;
export const rainGardenAddressPrompt = 'Which NYC street address should I check for nearby rain gardens?';
export const rainGardenExample = 'Are there any rain gardens near 360 Adams St, Brooklyn?';

export const gardenStageLabels = {
  constructed: 'Constructed',
  design: 'In design',
  construction: 'In construction',
  upcoming: 'In design or construction',
  all: 'All statuses',
} as const;
export type GardenStage = keyof typeof gardenStageLabels;
export type RainGardenQuery = { location: MapLocation; stage: GardenStage };

const garden = /\b(?:rain[ -]?gardens?|bio[ -]?swales?)\b/i;
const legal = /\b(?:laws?|rules?|legal|illegal|regulations?|requirements?|mandates?|(?:need|require) (?:a )?permit)\b|§/i;
const permitRecords = /\bpermits?\b/i;
const place = /\b(?:near(?:by|est)?|close (?:to|by)|closest|around|where|at|in|by|find|locate|list|map|show)\b/i;
const topicOnly = /^(?:nyc\s+)?(?:rain[ -]?gardens?|bio[ -]?swales?)\s*[.?!]*$/i;
const design = /\b(?:planned|proposed|in (?:final )?design|final design)\b/i;
const construction = /\b(?:(?:under|in) construction|being built)\b/i;
const upcoming = /\b(?:upcoming|not built yet|not (?:yet )?constructed)\b/i;
const all = /\b(?:all statuses|all stages|(?:include|including)\s+(?:the\s+)?(?:planned|proposed|upcoming|in construction))\b/i;
const constructed = /\b(?:(?:already )?constructed|already built|installed)\b/i;

export function isRainGardenQuestion(question: string) {
  return garden.test(question) && !legal.test(question) && !permitRecords.test(question) && (place.test(question) || topicOnly.test(question));
}

export function isRainGardenLegalQuestion(question: string) {
  return garden.test(question) && legal.test(question);
}

const stageQuestions: Record<GardenStage, string> = {
  constructed: 'Find rain gardens',
  design: 'Find planned rain gardens',
  construction: 'Find rain gardens under construction',
  upcoming: 'Find upcoming rain gardens',
  all: 'Find rain gardens at all stages',
};
export function rainGardenQuestion(address: string, stage: GardenStage = 'constructed') {
  return `${stageQuestions[stage]} near ${address}.`;
}
export const rainGardenDraft = rainGardenQuestion('[NYC address]');

export function parseRainGardenQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  if (!location) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : rainGardenAddressPrompt } as const;
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const inDesign = design.test(wording);
  const inConstruction = construction.test(wording);
  const inProgress = upcoming.test(wording);
  const stage: GardenStage = all.test(wording) || !inProgress && constructed.test(wording) && (inDesign || inConstruction) ? 'all'
    : inProgress || inDesign && inConstruction ? 'upcoming' : inDesign ? 'design' : inConstruction ? 'construction' : 'constructed';
  return { kind: 'ready', parameters: { location, stage } satisfies RainGardenQuery } as const;
}
