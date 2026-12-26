import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { canonicalizeAccessibilityTerms, civicPlaceTerms } from '../civic-dictionary/place-terms';
import { statenIslandRailwayTerms } from '../civic-dictionary/service-aliases';

export const stationDataset = 'https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f';
export const stationDirectory = 'https://www.mta.info/accessibility/stations';
export const elevatorStatus = 'https://www.mta.info/elevator-escalator-status';
export const stationProvenance = `${import.meta.env.BASE_URL}step-free/PROVENANCE.json`;
export const stationAddressPrompt = 'Which NYC street address should I look near?';
export const stationsExample = 'Where can I catch a Manhattan-bound 4 train without stairs near 360 Adams St, Brooklyn?';
export const railwayExample = 'Find a step-free Staten Island Railway station near 10 Richmond Ter, Staten Island.';

export type StationSystem = 'subway' | 'sir';
export type StationQuery = {
  location: MapLocation; routes: string[]; direction?: string; system?: StationSystem; includeAmenities?: boolean;
};
export type CardinalDirection = 'northbound' | 'southbound';

export function stationQuestion(address: string, options: Partial<Omit<StationQuery, 'location'>> = {}) {
  const { routes, direction, system, includeAmenities } = options;
  const rail = system === 'sir' ? ' Staten Island Railway' : system === 'subway' ? ' subway' : '';
  const amenities = includeAmenities ? ', accessible restrooms, and places to sit' : '';
  const service = routes?.length ? ` for ${routes.join('/')} trains` : '';
  const way = !direction ? '' : ['both directions', 'northbound', 'southbound'].includes(direction)
    ? ` ${direction}` : ` toward ${direction}`;
  return `Find step-free${rail} stations${amenities} near ${address}${service}${way}.`;
}

export const stationsDraft = stationQuestion('[NYC address]');

const transit = /\b(?:subway|stations?|trains?)\b/i;
const accessibility = /\b(?:step[\s\p{Pd}]*free|stair[\s\p{Pd}]*free|(?:without|no) (?:stairs|steps)|wheelchair|ada|accessible|accessibility|elevators?)\b/iu;
const otherTopic = /\b(?:law|legal|landlord|building code|repair my|hpd|playgrounds?|lirr|long island rail\s?road|metro[\s-]?north|airtrain|path train)\b/i;
const currentStatus = /\b(?:right now|today|tonight|tomorrow|this weekend|currently|live status|out of service|outages?|broken|running|working|first train|last train|arrival times?|schedules?)\b/i;
const routePair = /\b[1-7A-GJLMNQRSWZ]\s*\/\s*[1-7A-GJLMNQRSWZ]\b/i;
const directionPlace = '(?:manhattan|brooklyn|(?:the )?bronx|queens|staten island|st[.]? george|ferry|south shore|tottenville|canarsie|coney island|bay ridge|astoria|jamaica|far rockaway|rockaways|flatbush|woodlawn|pelham bay|eastchester|van cortlandt)';
const destination = new RegExp(`\\b(${directionPlace})[ -]*bound\\b|\\b(?:towards?)\\s+(${directionPlace})\\b`, 'i');
const line = '[1-7A-GJLMNQRSWZ]';
const lineList = `${line}(?:(?:\\s*[/,&]\\s*|\\s+(?:and|or)\\s+)${line})*`;
const lineAfter = new RegExp(`\\b(${lineList})\\s+(?:subway\\s+)?(?:trains?|lines?|routes?|service|stops?|stations?)\\b`, 'gi');
const lineBefore = new RegExp(`\\b(?:trains?|lines?|routes?)\\s+(${lineList})\\b`, 'gi');

function asksForAmenities(text: string) {
  return civicPlaceTerms.restroom.test(text) && (civicPlaceTerms.publicSeating.test(text) || /\b(?:benches|bench|seating)\b/i.test(text));
}

export function isStepFreeQuestion(question: string) {
  return accessibility.test(question) && !otherTopic.test(question)
    && (!/\bpublic restrooms?\b/i.test(question) || asksForAmenities(question))
    && (transit.test(canonicalizeAccessibilityTerms(question)) || statenIslandRailwayTerms.test(question)
      || currentStatus.test(question) && /\belevators?\b/i.test(question) && routePair.test(question));
}

function addressFreeText(question: string) {
  const address = findAddressSpan(question, question.length, true);
  return address ? question.slice(0, address.start) + ' ' + question.slice(address.end) : question;
}

function requestedRoutes(question: string) {
  const after = [...question.matchAll(lineAfter)].filter(match => match[1] !== 'a'
    || /\bthe\s+$/i.test(question.slice(0, match.index)));
  return [...new Set([...after, ...question.matchAll(lineBefore)].flatMap(match =>
    match[1].toUpperCase().split(/\s*(?:[/,&]|\bAND\b|\bOR\b)\s*/)))];
}

function requestedDirection(question: string) {
  const north = /\b(?:north[ -]?bound|uptown)\b/i.test(question);
  const south = /\b(?:south[ -]?bound|downtown(?!\s+brooklyn))\b/i.test(question);
  if ((north && south) || /\bboth directions\b/i.test(question)) return 'both directions';
  if (north) return 'northbound';
  if (south) return 'southbound';
  const match = destination.exec(question);
  return (match?.[1] ?? match?.[2])?.toLowerCase().replace(/^the /, '').replace('.', '');
}

export function parseStepFreeQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'Find step-free stations covers NYC subway and Staten Island Railway stations near NYC addresses.' } as const;
  }
  const terms = addressFreeText(question.replace(/[–—‑]/g, '-'));
  if (currentStatus.test(terms)) {
    return { kind: 'unsupported', message: 'Use the MTA’s live status page for current elevator outages and service changes.' } as const;
  }
  if (!location) return { kind: 'clarify', missing: 'address', prompt: stationAddressPrompt } as const;
  const parameters: StationQuery = {
    location, routes: requestedRoutes(terms), direction: requestedDirection(terms),
    includeAmenities: asksForAmenities(terms),
    system: statenIslandRailwayTerms.test(terms) ? 'sir' : /\bsubway\b/i.test(terms) ? 'subway' : undefined,
  };
  return { kind: 'ready', parameters } as const;
}
