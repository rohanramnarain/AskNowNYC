import { findAddressSpan, hasAddressText } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { isBroadbandPlanLawQuestion } from '../ai/reviewed-broadband-plan';
import { lastCalendarYear } from '../locations/place-context';

export const broadbandExample = 'How did broadband access near 360 Adams St, Brooklyn compare with NYC overall in 2024?';
export const equityBroadband = 'https://equity.nyc.gov/domains/empowered-residents-and-neighborhoods/broadband-access-wired-or-mobile-access';
export const censusBroadband = 'https://www.census.gov/programs-surveys/acs/microdata/access.2024.html';
export const pumaBoundaries = 'https://data.cityofnewyork.us/City-Government/2020-Public-Use-Microdata-Areas-PUMAs-/pikk-p9nv';

const broadbandTopic = /\bbroadband\b|\b(?:home )?internet (?:access|adoption|subscription(?:s)?|penetration)\b/i;
const statisticalInternet = /\b(?:rates?|compare|comparison|percentage|percent|households|citywide|how many)\b|\b(?:19|20)\d{2}\b/i;
const disallowedScope = /\b(?:speeds?|outages?|providers?|plans? (?:available|cost)|prices?|affordability|fiber[- ]only|wired[- ]only|mobile[- ]only|wired (?:broadband|internet) access|mobile (?:broadband|internet) access|eligib\w*|income|age groups?|seniors?|children|residents?|people|public wi[- ]?fi|hotspots?|per (?:person|capita))\b/i;
const cityName = '(?:the )?(?:nyc overall|nyc average|nyc|new york city overall|new york city|citywide|city overall|city average|whole city)';
const cityOnly = new RegExp(`^${cityName}$`, 'i');
const comparison = /\s+(?:compar(?:e|es|ed) (?:with|to)|versus|vs\.?|against|relative to|than)\s+(.+)$/i;
const areaWords = /\b(?:in|at|near|around|for|across)\s+(.+)$/i;

export function isBroadbandQuestion(text: string) {
  const context = /\bbroadband (?:access|adoption|coverage|in|near|around|data|availability)\b/i;
  return broadbandTopic.test(text) && (context.test(text) || statisticalInternet.test(text))
    && !isBroadbandPlanLawQuestion(text) && !/\b(?:broadband|internet) rules?\b/i.test(text);
}

export type BroadbandRequest =
  | { scope: 'unavailable'; message: string }
  | { scope: 'citywide'; year?: number }
  | { scope: 'named'; year?: number; name: string }
  | { scope: 'address'; year?: number; point: MapLocation['point'] };

export function parseBroadbandQuestion(text: string, location?: MapLocation): BroadbandRequest {
  const span = findAddressSpan(text, text.length, true);
  const terms = span ? text.slice(0, span.start) + ' ' + text.slice(span.end) : text;
  if (disallowedScope.test(terms)) {
    return { scope: 'unavailable', message: 'This lookup covers the share of households with wired broadband or a cellular data plan. See EquityNYC for its other broadband measures.' };
  }
  const years = [...new Set([...terms.matchAll(/\b((?:19|20)\d{2})\b/g)].map(([, year]) => Number(year)))];
  if (years.length > 1 || /\b(?:since|before|after|until|through)\s+(?:19|20)\d{2}\b/i.test(terms)) {
    return { scope: 'unavailable', message: 'Choose one reporting year. The local broadband snapshot covers 2024.' };
  }
  const year = years[0] ?? (/\b(?:last|previous) (?:calendar )?year\b/i.test(terms) ? lastCalendarYear() : undefined);
  const scopeText = terms.replace(/\b(?:in|for|during)?\s*\b(?:19|20)\d{2}\b|\b(?:in|for|during)?\s*(?:last|previous|this) (?:calendar )?year\b/gi, ' ')
    .replace(/\s+/g, ' ').replace(/[,?.!\s]+$/, '');
  const compared = comparison.exec(scopeText);
  if (compared && !cityOnly.test(compared[1])) {
    return { scope: 'unavailable', message: 'The local broadband snapshot compares a survey area with NYC overall.' };
  }
  if (location) return { scope: 'address', point: location.point, year };
  if (span || hasAddressText(text)) {
    return { scope: 'unavailable', message: 'I couldn’t confirm that NYC address. Pick an address suggestion or use the published survey area name.' };
  }
  const localScope = compared ? scopeText.slice(0, compared.index) : scopeText;
  const name = areaWords.exec(localScope)?.[1]?.replace(/\s+(?:have|has|had|with) (?:access to )?broadband(?: access)?$/i, '').trim();
  if (name && !cityOnly.test(name)) return { scope: 'named', name, year };
  if (name || /\b(?:citywide|nyc|new york city)\b/i.test(localScope)) return { scope: 'citywide', year };
  return { scope: 'unavailable', message: 'Enter a NYC street address or a published survey area name, or ask for the citywide broadband rate.' };
}
