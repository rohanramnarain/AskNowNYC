import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { parksAgencyTerms } from '../civic-dictionary/service-aliases';

export const parkProjectDataset = 'https://data.cityofnewyork.us/d/4hcv-tc5r';
export const parkProjectTracker = 'https://www.nycgovparks.org/planning-and-building/capital-project-tracker';
export const parkProjectAssets = `${import.meta.env?.BASE_URL ?? '/'}park-projects/`;
export const parkProjectProvenance = parkProjectAssets + 'PROVENANCE.json';
export const parkProjectAddressPrompt = 'Which NYC street address should I check for nearby park projects?';
export const parkProjectRadius = 0.5;
export const parkProjectExample = 'What park projects are underway near 360 Adams St, Brooklyn?';

export const parkProjectFilters = {
  construction: 'Construction',
  upcoming: 'Proposed, design, or procurement',
  completed: 'Completed',
  all: 'All phases',
} as const;
export type ParkProjectFilter = keyof typeof parkProjectFilters;
export type ParkProjectQuery = { location: MapLocation; filter: ParkProjectFilter };

const park = /\b(?:parks?|playgrounds?)\b/i;
const work = /\b(?:projects?|renovat\w*|reconstruct\w*|construction|upgrad\w*|repair\w*)\b/i;
const capitalWork = /\bcapital\s+(?:projects?|work|construction)\b/i;
const legal = /\b(?:laws?|rules?|legal|illegal|regulations?|mandates?|ordinances?|permits?)\b|§/i;
const all = /\b(?:all (?:park |playground )?(?:phases|projects|statuses)|every (?:park |playground )?project)\b/i;
const completed = /\b(?:completed|finished|already built)\b/i;
const construction = /\b(?:in construction|under construction|underway|ongoing|being (?:built|fixed))\b/i;
const upcoming = /\b(?:upcoming|planned|proposed|design|procurement|future)\b/i;

export function isParkProjectQuestion(question: string) {
  return !legal.test(question) && (park.test(question) && work.test(question)
    || capitalWork.test(question) && (park.test(question) || parksAgencyTerms.test(question)));
}

export function parkProjectQuestion(address: string, filter: ParkProjectFilter = 'construction') {
  switch (filter) {
    case 'upcoming': return `Show upcoming park projects near ${address}.`;
    case 'completed': return `Show completed park projects near ${address}.`;
    case 'all': return `Show park projects in all phases near ${address}.`;
    case 'construction': return `What park projects are underway near ${address}?`;
  }
}

export const parkProjectDraft = parkProjectQuestion('[NYC address]');

export function parseParkProjectQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  if (!location) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : parkProjectAddressPrompt } as const;

  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const wantsCompleted = completed.test(wording);
  const wantsUpcoming = upcoming.test(wording);
  const wantsConstruction = construction.test(wording);
  const phaseCount = [wantsCompleted, wantsUpcoming, wantsConstruction].filter(Boolean).length;
  const broadCapitalWork = /\bcapital\s+work\b/i.test(wording);
  const filter = all.test(wording) || phaseCount > 1 ? 'all' : wantsCompleted ? 'completed'
    : wantsUpcoming ? 'upcoming' : wantsConstruction || !broadCapitalWork ? 'construction' : 'all';
  const parameters: ParkProjectQuery = { location, filter };
  return { kind: 'ready', parameters } as const;
}
