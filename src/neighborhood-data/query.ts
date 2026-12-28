import { findAddressSpan, hasAddressText, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { lastCalendarYear } from '../locations/place-context';
import { isBroadbandQuestion, parseBroadbandQuestion, type BroadbandRequest } from './broadband-query';
import { isInternetPrivacyQuestion } from './internet-privacy';
import { isSchoolFundingDraft, isSchoolFundingQuestion, parseSchoolFundingQuestion } from './school-funding';
import { isWorkforcePlacementQuestion, parseWorkforcePlacementQuestion } from './workforce-placements';

export const atlasFindings = 'https://povertyatlas.nyc.gov/findings/key-poverty-trends-in-new-york-city-2023-2024';
export const atlasMethodology = 'https://povertyatlas.nyc.gov/methodology';
export const atlasDataTool = 'https://povertyatlas.nyc.gov/data-tool';
export const workforceUrl = 'https://www.nyc.gov/employment/programs/workforce1';

export const thresholdExample = 'What was NYC’s poverty threshold for two adults and two children in 2024?';
export const rateExample = 'How did the Bronx poverty rate compare with NYC overall in 2024?';
export const workforceExample = 'Where can I find free job training through Workforce1?';
export const neighborhoodDataComposer = {
  label: 'Neighborhood data and job training',
  submit: 'Check neighborhood data',
  pending: 'Checking neighborhood data…',
  placeholder: rateExample,
  help: 'Look up NYC poverty, broadband, school funding, or job placement figures, or find job training through Workforce1.',
  examplesLabel: 'Suggested neighborhood data and job training questions',
};

export const boroughs = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'] as const;
export type Borough = typeof boroughs[number];

const boroughTerm = /\b(?:bronx|brooklyn|manhattan|queens|staten island)\b/gi;
const boroughChoice = new RegExp(`(${boroughTerm.source})\\s+or\\s+((?:the\\s+)?${boroughTerm.source})`, 'i');
const povertyTopic = /\b(?:poverty|below (?:the )?poverty line)\b/i;
const workforceTopic = /\b(?:workforce\s*1|job training|career training|employment training)\b/i;
const measures = /\b(?:poverty (?:thresholds?|line|cutoffs?)|income (?:thresholds?|cutoff)|(?:thresholds?|cutoffs?)\b[^.?!]{0,35}\b(?:count|measure|define) poverty)\b/i;
const rateIntent = /\b(?:rates?|how many|percent(?:age)?|share|higher|lower|living|lived|live|people (?:under|below))\b/i;
const workforceRequest = /\b(?:training|free help|find(?:ing)? (?:work|jobs?)|job search|program|contact|services?|where|locate|apply|enroll)\b/i;
const statute = /\b(?:minimum wage|labor laws?|city law|state law|federal law|legally|regulation)\b/i;
const unsupportedGeography = /\b(?:neighbou?rhoods?|community (?:district|board)s?|census tracts?|ntas?|zip(?: code)?s?|school districts?|city council districts?|precincts?|block groups?|new york state|nys|nationwide|united states|u\.?s\.?a|outside nyc)\b/i;
const eligibility = /\b(?:eligib\w*|qualify|benefit(?:s)?|medicaid|snap|food stamps|head start|section 8|eligibility|federal|fpl|what if|after tax|before tax)\b/i;
const adultPair = '(?:two|2)\\s+(?:(?:adult\\s+)?parents|adults?)';
const childPair = '(?:two|2)\\s+(?:children|kids)';
const familyJoin = '(?:,\\s*|\\s+(?:(?:with|and|plus|&)\\s+)?)';
const familyShape = new RegExp(`\\b(?:${adultPair}${familyJoin}${childPair}|${childPair}${familyJoin}${adultPair})\\b`, 'i');
const familyFacts = /\b(?:one|two|three|four|five|six|seven|eight|nine|\d+)\s+(?:adults?|children|child|kids?|people|persons?|members?|parents?|grandparents?|guardians?|dependents?)\b/i;
const otherShape = /\b(?:without children|no (?:children|kids)|single (?:adult|parent|person))\b/i;
const rateContext = /\b(?:show(?:ing)?|map|tell|find|check|look|up|can|could|would|please|let|me|you|what|which|how|much|many|was|were|did|do|does|is|are|had|has|a|an|the|that|there|it|poverty|atlas|measure|line|rates?|rate's|of|in|for|at|to|between|versus|vs|against|compared?|comparison|difference|higher|lower|than|and|with|overall|all|across|five|5|each|boroughs?|citywide|city|new york(?: city)?|nyc|people|residents?|households?|all ages|overall population|percent|percentage|share|living|lived|live|below|under|above|this|latest|last|previous|calendar|current|most recent|annual|reporting|available|year|newest|estimate|data|around|by|near)\b/gi;

export function isNeighborhoodDataQuestion(question: string) {
  const poverty = povertyTopic.test(question) && (measures.test(question) || rateIntent.test(question));
  const workforce = workforceTopic.test(question) && (workforceRequest.test(question) || /^\s*workforce\s*1[?.!]*\s*$/i.test(question));
  return isInternetPrivacyQuestion(question) || !statute.test(question) && (poverty || workforce
    || isBroadbandQuestion(question) || isSchoolFundingQuestion(question) || isWorkforcePlacementQuestion(question));
}

export type DataQuery =
  | { kind: 'internet-privacy' }
  | { kind: 'workforce' }
  | { kind: 'placements'; request: ReturnType<typeof parseWorkforcePlacementQuestion> }
  | { kind: 'threshold'; year?: number }
  | { kind: 'broadband'; request: BroadbandRequest }
  | { kind: 'school-funding'; request: ReturnType<typeof parseSchoolFundingQuestion> }
  | { kind: 'rates'; year?: number; boroughs: readonly Borough[]; location?: MapLocation };
type DataSelection = { kind: 'ready'; parameters: DataQuery }
  | { kind: 'unsupported'; message: string }
  | { kind: 'clarify'; missing: 'family'; prompt: string };
const unsupported = (message: string): DataSelection => ({ kind: 'unsupported', message });
const scopeMessage = 'This snapshot can compare all-ages poverty rates by borough or citywide. Choose a borough or enter a NYC street address to check its borough.';

export function parseNeighborhoodDataQuestion(question: string, location?: MapLocation): DataSelection {
  const text = question.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  if (isInternetPrivacyQuestion(text)) return { kind: 'ready', parameters: { kind: 'internet-privacy' } };
  if (!statute.test(text) && (isSchoolFundingQuestion(text) || !isNeighborhoodDataQuestion(text) && isSchoolFundingDraft(text, true))) {
    return { kind: 'ready', parameters: { kind: 'school-funding', request: parseSchoolFundingQuestion(text, location) } };
  }
  if (!isNeighborhoodDataQuestion(text)) {
    return unsupported('Ask for NYC poverty, broadband, school funding, or job placement figures, or job training through Workforce1.');
  }
  if (isWorkforcePlacementQuestion(text)) {
    return { kind: 'ready', parameters: { kind: 'placements', request: parseWorkforcePlacementQuestion(text) } };
  }
  if (isBroadbandQuestion(text) && !povertyTopic.test(text)) {
    return { kind: 'ready', parameters: { kind: 'broadband', request: hasOutsideNYCAddress(text)
      ? { scope: 'unavailable', message: 'This broadband snapshot covers New York City. Try a NYC address or a published survey area.' }
      : parseBroadbandQuestion(text, location) } };
  }
  if (hasOutsideNYCAddress(text)) return unsupported('This lookup covers New York City. Try a NYC address or borough.');
  if (!povertyTopic.test(text)) {
    if (/\b(?:outcomes?|placement rates?|statistics|how many|percent(?:age)?|median|average|how much|effectiveness)\b/i.test(text)) {
      return unsupported('This tool links to NYC’s Workforce1 program for training and job search help.');
    }
    return { kind: 'ready', parameters: { kind: 'workforce' } };
  }
  const span = findAddressSpan(text, text.length, true);
  const terms = span ? text.slice(0, span.start) + ' ' + text.slice(span.end) : text;
  const years = [...new Set([...terms.matchAll(/\b((?:19|20)\d{2})\b/g)].map(([, year]) => Number(year)))];
  if (years.length > 1 || /\b(?:before|after|since|through|until)\s+(?:19|20)\d{2}\b/i.test(terms)) {
    return unsupported('Choose one reporting year for a poverty comparison.');
  }
  const relativeYear = /\b(?:last|previous) (?:calendar )?year\b/i.test(terms) ? lastCalendarYear() : undefined;
  const year = years[0] ?? relativeYear;
  if (eligibility.test(terms)) {
    return unsupported('Poverty Atlas publishes statistical estimates. Check the official benefit program for its income and eligibility rules.');
  }
  if (measures.test(terms) && !rateIntent.test(terms)) {
    if (unsupportedGeography.test(terms)) return unsupported('The available threshold applies citywide.');
    const rest = terms.replace(familyShape, '');
    if (rest === terms && !familyFacts.test(terms) && !otherShape.test(terms)) {
      return { kind: 'clarify', missing: 'family', prompt: 'How many adults and children are in the household? The local snapshot covers two adults and two children. The methodology table covers other family types.' };
    }
    if (rest === terms || familyFacts.test(rest) || otherShape.test(rest)) {
      return unsupported('This snapshot has the threshold for two adults and two children. The Poverty Atlas methodology table lists other household sizes and compositions.');
    }
    return { kind: 'ready', parameters: { kind: 'threshold', year } };
  }

  if (unsupportedGeography.test(terms)) return unsupported(scopeMessage);
  if (!location && (span || hasAddressText(text))) {
    return unsupported('I couldn’t confirm that NYC address. Pick an address suggestion or enter the borough name.');
  }
  const normalized = terms.replace(/'s\b/gi, '').replace(/\b(?:peoples?|residents?)\s+of\s+all\s+ages\b/gi, 'people');
  const names = [...new Set([...normalized.matchAll(boroughTerm)]
    .map(match => boroughs.find(borough => borough.toLowerCase() === match[0].toLowerCase())!))];
  const all = /\b(?:all|across|five|5|each|by)\s+(?:all\s+)?(?:five\s+)?(?:nyc\s+)?boroughs?\b/i.test(normalized);
  const boroughAlternatives = names.length === 2 && /\b(?:higher|lower|compare[ds]?|comparison|difference|differ(?:s|ed)?)\b/i.test(normalized);
  const rateTerms = boroughAlternatives ? normalized.replace(boroughChoice, '$1 and $2') : normalized;
  const extra = rateTerms.replace(boroughTerm, ' ').replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:poverty\s+rates?|what's|how's|what was|as of|all ages|compared? (?:to|with))\b/gi, ' ')
    .replace(/\b(?:above or below|below or above|higher or lower|lower or higher|differ(?:s|ed)?)\b/gi, ' ')
    .replace(rateContext, ' ').replace(/[\s.,?!:'’–—%-]+/g, '');
  if (extra || (location && (names.length || all))) return unsupported(scopeMessage);
  return { kind: 'ready', parameters: { kind: 'rates', year, boroughs: all ? boroughs : names, location } };
}
