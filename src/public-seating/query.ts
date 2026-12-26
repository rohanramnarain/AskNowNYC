import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { civicPlaceTerms } from '../civic-dictionary/place-terms';

export const seatingAssets = (import.meta.env?.BASE_URL ?? '/') + 'public-seating/';
export const seatingProvenance = seatingAssets + 'PROVENANCE.json';
export const seatingDataset = 'https://data.cityofnewyork.us/d/esmy-s8q5';
export const seatingMap = 'https://nycdot.maps.arcgis.com/apps/webappviewer/index.html?id=5fab8a876655461f8cbbc6e62d63c003';
export const seatingAddressPrompt = 'Which NYC street address should I check for public seating?';
export const seatingRadius = .5;
export type SeatingQuery = { location: MapLocation; backed: boolean };

export function seatingQuestion(address: string, backed = false) {
  return backed ? `Where’s the closest bench with a back near ${address}?` : `Where can I sit near ${address}?`;
}

export const seatingDraft = seatingQuestion('[NYC address]');
export const seatingExample = seatingQuestion('360 Adams St, Brooklyn', true);

const legal = /§|\b(?:laws?|regulations?|rules?|legal|illegal|ordinances?|tickets?|fined|fines|mandates?|(?:a|the) fine)\b/i;
const otherSeating = /\b(?:reservations?|restaurants?|stadiums?|basketball|bench press|court bench|outdoor dining|seating (?:chart|capacity))\b/i;
const locationCue = /\b(?:where|find|near(?:by|est)?|closest|around|looking for|show|locate)\b/i;
const sittingRequest = /\b(?:where(?:\s+can|\s+could|\s+to)|somewhere (?:public )?to|a spot to)\b[^?.!]*\bsit(?:\s+down)?\b/i;
const seatingNoun = /\b(?:bench(?:es)?|seating)\b/i;

export function isPublicSeatingQuestion(question: string) {
  if (legal.test(question) || otherSeating.test(question)) return false;
  return civicPlaceTerms.publicSeating.test(question) || sittingRequest.test(question)
    && /\b(?:outside|outdoors?|near(?:by)?|benches?|public|around|closest)\b/i.test(question)
    || /\bseats?\b/i.test(question) && civicPlaceTerms.seatingWithBack.test(question) && locationCue.test(question)
    || (seatingNoun.test(question) && (locationCue.test(question) || civicPlaceTerms.seatingWithBack.test(question)
      || /^bench(?:es)?$/i.test(question.trim())));
}

export function parseSeatingQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  }
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  if (!location) return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : seatingAddressPrompt } as const;
  const wording = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const parameters: SeatingQuery = { location, backed: civicPlaceTerms.seatingWithBack.test(wording) };
  return { kind: 'ready', parameters } as const;
}
