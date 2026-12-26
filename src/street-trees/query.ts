import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';

export const streetTreePrompt = 'Which NYC street address should I check for nearby street trees?';
const legalOrAction = /\b(?:law|laws|rules?|regulations?|illegal|legal|permits?|fine|fines|liab\w+|responsible|report|complaint|request a tree|can i (?:trim|cut|prune|plant|remove))\b/i;
const streetTree = /\bstreet[-\s]+trees?\b/i;
const nearbyTrees = /\btrees?\b(?:\s+(?:species|inventory|census))?\s+(?:(?:are (?:there |planted )?|grow |stand )?)(?:near(?:by)?|around|at|along|on|outside|by|within)\b/i;
const placeReference = /\b(?:near me|my block|(?:same|this|that|my) (?:address|block|place))\b/i;

export function isStreetTreeQuestion(question: string, selected = false) {
  return !legalOrAction.test(question) && (selected || streetTree.test(question) || nearbyTrees.test(question));
}

export function wantsStreetTreeSavedPlace(question: string, selected = false) {
  return isStreetTreeQuestion(question, selected) && placeReference.test(question);
}

export function parseStreetTreeQuestion(question: string, address?: MapLocation) {
  if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Enter a street address in one of NYC’s five boroughs.' } as const;
  if (address) return { kind: 'ready', parameters: address } as const;
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  return { kind: 'clarify', missing: 'address', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : streetTreePrompt } as const;
}
