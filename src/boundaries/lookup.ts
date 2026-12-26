import { findAddressSpan } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { councilMemberDistrictQuestion, matchCivicTerms } from '../civic-dictionary';
import { indexedAddressMatches, outsideNeighborhoodJurisdiction } from '../neighborhood/lookup';
import type { NeighborhoodSnapshot } from '../neighborhood/types';
import { containsPoint, nearBoundary } from './geometry';
import { boundaryLayerIds, type BoundaryLayerId, type BoundaryPoint, type BoundaryResult, type BoundarySnapshot } from './types';

const councilDistrict = String.raw`council(?:\s*members?['’]s?)?\s+districts?`;

const layerTerms: Record<BoundaryLayerId, RegExp> = {
  borough: /\bboroughs?\b/i,
  community: /\b(?:community\s+(?:boards?|districts?)|c\.?b\.?(?=\s*#?\d))\b/i,
  council: new RegExp(`\\b(?:(?:city\\s+)?${councilDistrict}|city\\s+council)\\b`, 'i'),
  police: /\b(?:police\s+districts?|(?:police\s+)?precincts?|nypd(?=\s+(?:#?\d|district)))\b/i,
  school: /\b(?:community\s+school\s+districts?|school\s+districts?)\b/i,
};

const boroughNames = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const boroughTerm = /\b(?:manhattan|bronx|brooklyn|queens|staten island)\b/i;
const addressTerm = /\b\d+[a-z]?(?:-\d+[a-z]?)?\s+(?:(?:[\w'’.-]+\s+){0,6})?(?:st(?:reet)?|ave(?:nue)?|rd|road|blvd|boulevard|pl(?:ace)?|dr(?:ive)?|ln|lane|ct|court|ter(?:race)?|broadway|way|sq(?:uare)?|parkway|pkwy|hwy)(?:\b|$)/i;
const coordinates = /\b(\d{2}\.\d{3,})\s*,\s*(-\d{2}\.\d{3,})\b/;
const legalIntent = /§|\b(?:law|laws|regulations?|powers?\s+of|legally|eligible|apply\s+for|statutes?|rules?\s+for|responsibilities\s+of|history\s+of)\b/i;
const recordIntent = /\b(?:licenses?|liquor|cannabis|permits?|outdoor dining|street events?|block part(?:y|ies))\b/i;
const civicIntent = /\b(?:districts?|precincts?|community\s+boards?|boroughs?|border|boundar(?:y|ies)|on the map)\b/i;
const pointAssignment = /\b(?:which|what)\b.*\b(?:cover(?:s|ed)?|contain(?:s|ed)?|include(?:s|d)?|serve(?:s|d)?|represents?|(?:am i|is .+) in)\b/i;
const mapIntent = /\b(?:map(?:s|ping)?|draw|border(?:s|line)?|boundar(?:y|ies)|district lines?)\b/i;
const districtSubject = String.raw`(?:${councilDistrict}|school\s+districts?|police\s+(?:precincts?|districts?)|precincts?|community\s+(?:boards?|districts?)|boroughs?)`;
const geographicSubject = new RegExp(`\\b${districtSubject}\\b`, 'i');
const assignmentQuestion = new RegExp(`\\b(?:which|what)\\s+(?:city\\s+)?${districtSubject}\\b`, 'i');
const districtLookup = new RegExp(`\\b(?:find|locate|identify|look up)\\s+(?:(?:me|the|my)\\s+)*(?:city\\s+)?${districtSubject}\\b`, 'i');
const locatedInDistrict = new RegExp(String.raw`\bis\s+.+?\s+in\s+(?:a\s+|the\s+)?(?:community (?:board|district)|(?:city\s+)?${councilDistrict}|(?:school|police) district|(?:police )?precinct)\b`, 'i');

export const boundaryExamples = [
  { label: 'Which Council district covers 375 Greenwich St?', query: 'Which City Council district covers 375 Greenwich St, Manhattan?' },
  { label: 'Map Brooklyn Community Board 4', query: 'Show Brooklyn Community Board 4 on the map' },
  { label: 'Show all school districts', query: 'Show all NYC school districts' },
] as const;

function layerFor(question: string): BoundaryLayerId | undefined {
  const hits = boundaryLayerIds.flatMap(id => {
    const match = layerTerms[id].exec(question);
    return match ? [{ id, at: match.index }] : [];
  });
  return hits.sort((a, b) => a.at - b.at)[0]?.id;
}

export function isBoundaryQuestion(question: string, hasAddressFragment = false, assumePlaceLookup = true) {
  const text = question.trim();
  if (legalIntent.test(text) || recordIntent.test(text)) return false;
  if (councilMemberDistrictQuestion.test(text) && matchCivicTerms(text).members.length) return true;
  if (!assumePlaceLookup) {
    return assignmentQuestion.test(text) || districtLookup.test(text) || pointAssignment.test(text) && geographicSubject.test(text)
      || mapIntent.test(text) && (Boolean(layerFor(text)) || civicIntent.test(text) || boroughTerm.test(text))
      || geographicSubject.test(text) && /\b(?:show|list)\s+(?:me\s+)?(?:the\s+)?(?:all\s+)?(?:(?:nyc|city)\s+)?(?:school|council|community|police)\b/i.test(text)
      || locatedInDistrict.test(text);
  }
  if (layerFor(text)) return civicIntent.test(text) || /\b(?:map|where|which|show|draw|cover)\b/i.test(text) || /\d/.test(text);
  return /\b(?:district|borough)\s+(?:maps?|bounds|boundaries)\b/i.test(text)
    || /\b(?:map|show|draw)\b/i.test(text) && (/\bboundar(?:y|ies)\b/i.test(text) || boroughTerm.test(text))
    || civicIntent.test(text) && (hasAddressFragment || addressTerm.test(text) || coordinates.test(text));
}

export function needsAddressIndex(question: string) {
  return addressTerm.test(question);
}

function regionNumber(question: string, layer: BoundaryLayerId) {
  const match = layerTerms[layer].exec(question);
  if (!match) return undefined;
  const before = question.slice(0, match.index);
  const after = question.slice(match.index + match[0].length);
  const number = /^\s*#?\s*(\d{1,3})(?:st|nd|rd|th)?\b/.exec(after)?.[1]
    ?? /\b(\d{1,3})(?:st|nd|rd|th)?\s*$/.exec(before)?.[1];
  return number === undefined ? undefined : String(Number(number));
}

export function lookupBoundaries(question: string, snapshot: BoundarySnapshot, addresses?: NeighborhoodSnapshot, confirmedAddress?: MapLocation): BoundaryResult {
  const borough = boroughTerm.exec(question)?.[0]?.toLowerCase();
  const members = !confirmedAddress && councilMemberDistrictQuestion.test(question) ? matchCivicTerms(question).members : [];
  const layerId = members.length ? 'council' : layerFor(question) ?? (borough && !/\bdistricts?\b/i.test(question) ? 'borough' : 'council');
  const layer = snapshot.layers.find(item => item.id === layerId);
  const base = { layerId, snapshot };
  const noMatch = (title: string, detail: string): BoundaryResult => ({ ...base, kind: 'unmatched', title, detail });
  if (outsideNeighborhoodJurisdiction(question)) return noMatch('Outside NYC coverage', 'This map covers New York City. Try a NYC borough or district.');

  const coordinateMatch = coordinates.exec(question);
  const candidates = confirmedAddress || coordinateMatch || !addresses ? [] : indexedAddressMatches(question, addresses);
  if (candidates.length > 1) {
    return { ...base, kind: 'ambiguous', title: 'Which address did you mean?', detail: 'Choose a location to see its districts.',
      choices: [...new Map(candidates.map(item => [item.query, { label: item.label, query: `${layer?.label ?? 'Districts'} for ${item.query}` }])).values()] };
  }
  const indexedAddress = candidates[0];
  const address = confirmedAddress ?? (indexedAddress && { label: indexedAddress.label, point: [indexedAddress.point[1], indexedAddress.point[0]] as BoundaryPoint });
  const point: BoundaryPoint | undefined = address?.point ?? (coordinateMatch ? [Number(coordinateMatch[2]), Number(coordinateMatch[1])] : undefined);
  if (point) {
    const close = snapshot.layers.filter(item => item.regions.some(region => nearBoundary(region, point)));
    const matches = snapshot.layers.filter(item => !close.includes(item)).flatMap(item => item.regions
      .filter(region => containsPoint(region, point)).map(region => ({ layerId: item.id, regionId: region.id })));
    if (!matches.length && !close.length) return noMatch('No mapped NYC district at that point', 'Try a point within the city or ask for a district by name.');
    const results = matches.filter(match => match.layerId === layerId);
    return { ...base, kind: 'address', title: address?.label ?? `${point[1]}, ${point[0]}`, point, matches,
      regionId: results.length === 1 ? results[0].regionId : undefined,
      detail: close.length ? `This point is near a boundary in ${close.map(item => item.label.toLowerCase()).join(', ')}. Check the publisher for exact assignments.`
        : 'Districts are matched to the mapped point. Check the source for an official address assignment.' };
  }
  const number = regionNumber(question, layerId);
  if (number === undefined) {
    if (needsAddressIndex(question)) {
      return noMatch('Address isn’t in the local index', 'Try a different mapped address, enter latitude and longitude, or search for a district by name or number.');
    }
    if (findAddressSpan(question, question.length)) {
      return noMatch('Complete the street address', 'Type a full NYC street address or choose an address suggestion.');
    }
  }

  const regions = layer?.regions ?? [];
  if (members.length > 1) return { ...base, kind: 'ambiguous', title: 'Which Council member did you mean?',
    detail: 'Choose a member to see their Council district.', choices: members.map(member => ({
      label: `${member.label} · Council District ${member.id}`, query: `Show Council District ${member.id}`,
    })) };
  if (members.length === 1) {
    const region = regions.find(item => Number(item.id) === members[0].id);
    if (region) return { ...base, kind: 'region', title: region.name, regionId: region.id };
  }
  if (layerId === 'borough' && borough) {
    const region = regions.find(item => item.name.toLowerCase().replace(/^the /, '') === borough);
    if (region) return { ...base, kind: 'region', title: region.name, regionId: region.id };
  }
  if (number !== undefined) {
    const matching = regions.filter(region => {
      const id = String(Number(region.id));
      if (layerId !== 'community') return id === number;
      const district = Number(id);
      const regionBorough = region.borough ?? boroughNames[Math.floor(district / 100) - 1];
      return (id === number || String(district % 100) === number) && (!borough || regionBorough?.toLowerCase() === borough);
    });
    if (matching.length === 1) return { ...base, kind: 'region', title: matching[0].name, regionId: matching[0].id };
    if (matching.length > 1) return { ...base, kind: 'ambiguous', title: 'Which community district?', detail: 'Several boroughs use that district number.',
      choices: matching.map(region => ({ label: region.name, query: region.name })) };
    return noMatch('District number isn’t in the snapshot', 'Choose a district from the map or try another number.');
  }
  if (pointAssignment.test(question) || !borough && /\b(?:my|this)\s+(?:address|location|block)\b/i.test(question)) {
    return noMatch('What location should I look up?', 'Enter a mapped NYC address or latitude and longitude to see the districts at that point.');
  }
  const boroughRegion = snapshot.layers.find(item => item.id === 'borough')?.regions.find(item => item.name.toLowerCase().replace(/^the /, '') === borough);
  return { ...base, kind: 'overview', title: boroughRegion && layer ? `${boroughRegion.name} · ${layer.label}` : layer?.label ?? 'NYC districts',
    ...(boroughRegion ? { focusBoroughId: boroughRegion.id } : {}) };
}
