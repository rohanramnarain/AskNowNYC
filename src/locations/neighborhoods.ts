import type { BoundaryRegion } from '../boundaries/types';
import { boundaryLabelPoint } from '../boundaries/boundary-map-layout';
import directory from './community-board-neighborhoods.json';
import { communityBoroughPattern, communityDistrictLabel } from './community-districts';

export type NeighborhoodName = { name: string; borough?: string };
const boroughOnly = new RegExp(`^${communityBoroughPattern}$`, 'i');
const boroughSuffix = new RegExp(`(?:,\\s*|\\s+)${communityBoroughPattern}$`, 'i');
const normalize = (name: string) => name.normalize('NFKD').toLowerCase().replace(/[\p{M}.'’]/gu, '')
  .replace(/[^\p{L}]+/gu, ' ').trim();

export function readNeighborhoodName(input: string): NeighborhoodName | undefined {
  const text = input.trim().replace(/[,?.!\s]+$/, '')
    .replace(/(?:,\s*|\s+)(?:new york(?: city)?|n\.?y\.?)$/i, '');
  const qualifier = boroughSuffix.exec(text);
  const name = qualifier ? text.slice(0, qualifier.index).trim() : text;
  if (!/^[\p{L}][\p{L}\p{M} .'’\-–]+$/u.test(name) || boroughOnly.test(name)
    || /^(?:me|here|there|nearby|nyc|new york(?: city)?|my\b.*|our\b.*|the same\b.*)$/i.test(name)) return;
  return { name, borough: qualifier?.[1].replace(/^the /i, '') };
}

const directoryBoroughs = new Map<string, Set<string>>();
for (const [district, names] of Object.entries(directory.districts)) {
  const borough = communityDistrictLabel(district)?.split(' Community District ')[0].toLowerCase();
  if (!borough) continue;
  for (const name of names) {
    const key = normalize(name);
    const boroughs = directoryBoroughs.get(key) ?? new Set();
    boroughs.add(borough);
    directoryBoroughs.set(key, boroughs);
  }
}

// A named-neighborhood question may still need a district number. Remove the place
// for intent checking only when the community board directory recognizes the name.
export function withoutCommunityNeighborhood(text: string) {
  const tail = text.trim().replace(/\b(?:in|for|on|during)\s*[,?.!]*$/i, '').trim();
  const clause = /\b(?:in|near|around|at|by|for)\s+(.+)$/i.exec(tail);
  const name = clause && readNeighborhoodName(clause[1]);
  if (!name) return text;
  const boroughs = directoryBoroughs.get(normalize(name.name));
  return boroughs && (!name.borough || boroughs.has(name.borough.toLowerCase())) ? text.slice(0, clause.index) : text;
}

export function matchNeighborhood(regions: BoundaryRegion[], { name, borough }: NeighborhoodName) {
  const key = normalize(name);
  const boroughKey = borough?.toLowerCase();
  const candidates = regions.filter(region => !region.name.startsWith('park-cemetery-etc-')
    && (!boroughKey || region.borough?.toLowerCase() === boroughKey));
  const exact = candidates.filter(region => normalize(region.name) === key);
  const matches = exact.length ? exact : candidates.filter(region => region.name.split('-').some(part => normalize(part) === key));
  const candidateBoroughs = new Set([...matches.map(region => region.borough?.toLowerCase()), ...(directoryBoroughs.get(key) ?? [])]);
  if (!boroughKey && candidateBoroughs.size > 1) return { kind: 'ambiguous-borough' } as const;
  if (matches.length > 1) return { kind: 'ambiguous-area' } as const;
  const region = matches[0];
  const point = region && boundaryLabelPoint(region);
  if (!region || !point) return { kind: 'unmatched' } as const;
  return { kind: 'matched', region, location: { label: [region.name, region.borough].filter(Boolean).join(', '), point } } as const;
}

export const neighborhoodGeographyProvenance = `${import.meta.env.BASE_URL}urban-heat/PROVENANCE.json`;
let geography: Promise<BoundaryRegion[]> | undefined;

async function downloadNeighborhoods() {
  const response = await fetch(`${import.meta.env.BASE_URL}urban-heat/neighborhoods.json`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Neighborhood map download failed');
  const snapshot = await response.json();
  if (snapshot?.schema !== 1 || !Array.isArray(snapshot.regions)) throw new Error('Invalid neighborhood map');
  return snapshot.regions as BoundaryRegion[];
}

export function loadNeighborhoods() {
  geography ??= downloadNeighborhoods().catch(error => { geography = undefined; throw error; });
  return geography;
}
