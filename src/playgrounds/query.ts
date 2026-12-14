import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { outsideLocationMention } from '../addresses/jurisdiction';
import { readNeighborhoodName, type NeighborhoodName } from '../locations/neighborhoods';

export const playgroundPrompt = 'Which NYC neighborhood or street address should I check for playgrounds?';
export const playgroundFilters = {
  play: 'Wheelchair-accessible play',
  restroom: 'Wheelchair-accessible restroom',
  inclusive: 'Inclusive play elements',
  publicRestroom: 'Public restroom listed',
} as const;
export type PlaygroundFilter = keyof typeof playgroundFilters;
export type PlaygroundQuery = { filters: readonly PlaygroundFilter[] } & (
  | { location: MapLocation; neighborhood?: never }
  | { neighborhood: NeighborhoodName; inside: boolean; location?: never }
);
export const playgroundFilterIds = Object.keys(playgroundFilters) as PlaygroundFilter[];

const playground = /\bplay\s?grounds?\b/i;
const legal = /\b(?:laws?|rules?|regulations?|illegal|legal|permits?|fines?|required|mandat\w+|enforc\w+|close[ds]? at|opening hours)\b|\b(?:can|may) (?:i|we) (?:smoke|drink|bike|bring|enter|use)\b/i;
const access = /\b(?:wheel\s?chair(?:[- ]accessible| access)?|accessible|ada(?:[- ]compliant)?)\b/i;
const restroom = /\b(?:restrooms?|bathrooms?|toilets?|comfort stations?)\b/i;
const play = /\b(?:play\s?grounds?|play(?: areas?| equipment)?)\b/i;
const inclusive = /\b(?:inclusive|sensory[- ]friendly)\b/i;
const placeReference = /\b(?:near me|my block|(?:same|this|that|my) (?:address|block|place))\b/i;

export function isPlaygroundQuestion(question: string, selected = false) {
  return !legal.test(question) && (selected || playground.test(question));
}

export function wantsPlaygroundSavedPlace(question: string, selected = false) {
  return isPlaygroundQuestion(question, selected) && placeReference.test(question);
}

export function parsePlaygroundQuestion(question: string, address?: MapLocation) {
  const place = /\b(near|around|by|in)\s+(.+)$/i.exec(question);
  const input = place?.[2] ?? (playground.test(question) ? '' : question);
  const placeText = input.split(/\s+(?:with|that|which|have|has)\s+/i, 1)[0];
  if (hasOutsideNYCAddress(question) || !address && outsideLocationMention.test(placeText)) {
    return { kind: 'unsupported', message: 'Enter a neighborhood or street address in one of NYC’s five boroughs.' } as const;
  }
  if (/\b(?:without|(?:no|not) (?:an? )?(?:accessible|ada|wheelchair)|swings?|splash pads?|ramps?|changing tables?)\b/i.test(question)) {
    return { kind: 'unsupported', message: 'The Parks snapshot can verify wheelchair access for play and restrooms, and whether inclusive play elements are listed. Try searching for one of those features.' } as const;
  }
  const span = !address && (findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length));
  const name = address || span ? undefined : readNeighborhoodName(placeText);
  const target = address ? { location: address } : name ? { neighborhood: name, inside: place?.[1].toLowerCase() === 'in' } : undefined;
  if (!target) return { kind: 'clarify', missing: 'location', prompt: span
    ? 'I couldn’t confirm that address. Pick a suggestion or enter the full NYC street address.' : playgroundPrompt } as const;

  const filters: PlaygroundFilter[] = [];
  // Bind the access modifier to the feature it describes, including “restrooms that are accessible.”
  const featurePattern = new RegExp(`(${access.source})|(${restroom.source})|(${play.source})`, 'gi');
  const features = [...question.matchAll(featurePattern)];
  for (const [index, match] of features.entries()) {
    if (!match[1]) continue;
    const before = features[index - 1];
    const after = features[index + 1];
    const gap = before ? question.slice(before.index + before[0].length, match.index) : '';
    const nextGap = after ? question.slice(match.index + match[0].length, after.index) : '';
    const describesNext = after && (after[2] || after[3]) && /^[- ]+$/.test(nextGap);
    const describesPrevious = before && (before[2] || before[3]) && /^\s+(?:that (?:are|is)|with)\s+$/i.test(gap);
    const target = describesNext ? after : describesPrevious ? before : undefined;
    if (target?.[2]) filters.push('restroom');
    else if (target?.[3] || !restroom.test(question)) filters.push('play');
  }
  if (restroom.test(question) && !filters.includes('restroom')) filters.push('publicRestroom');
  if (inclusive.test(question)) filters.push('inclusive');
  const parameters: PlaygroundQuery = { ...target, filters: [...new Set(filters)] };
  return { kind: 'ready', parameters } as const;
}
