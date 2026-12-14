import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { containsPoint } from '../boundaries/geometry';
import type { BoundaryRegion } from '../boundaries/types';
import { matchNeighborhood, readNeighborhoodName } from '../locations/neighborhoods';
import { filterPlaygrounds, lookupPlaygrounds, playgroundSiteSources, playgroundSourceUrl } from './data';
import { parsePlaygroundQuestion } from './query';

const artifacts = new URL('../../public/playgrounds/', import.meta.url);
const provenance = JSON.parse(readFileSync(new URL('PROVENANCE.json', artifacts), 'utf8'));
const payload = readFileSync(new URL(provenance.file, artifacts));
const snapshot: Parameters<typeof lookupPlaygrounds>[0] = JSON.parse(payload.toString());
const { regions }: { regions: BoundaryRegion[] } = JSON.parse(readFileSync(new URL('../../public/urban-heat/neighborhoods.json', import.meta.url), 'utf8'));
const adams: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };
const both = ['play', 'restroom'] as const;

describe('citywide Parks playground snapshot', () => {
  it('preserves the source join, borough coverage, and known data corrections', () => {
    expect(createHash('sha256').update(payload).digest('hex')).toBe(provenance.sha256);
    expect(snapshot.sites.length).toBe(1013);
    const counts: Record<string, number> = {};
    for (const { borough } of snapshot.sites) counts[borough] = (counts[borough] ?? 0) + 1;
    expect(counts)
      .toEqual({ Bronx: 203, Brooklyn: 288, Manhattan: 204, Queens: 257, 'Staten Island': 61 });
    const sources = snapshot.sites.flatMap(site => site.sources);
    expect(sources).toHaveLength(1014);
    expect(new Set(sources.map(source => source.detail)).size).toBe(1014);
    expect(snapshot.sites.find(site => site.id === 'B275')?.point).toEqual([-73.9645, 40.5824]);
    expect(snapshot.sites.find(site => site.id === 'Q020-01')?.borough).toBe('Queens');
    expect(snapshot.sites.find(site => site.id === 'M071-02')).toMatchObject({
      restroom: 'unknown', sources: [{ id: 'M071-02', detail: 356 }, { id: 'M353-01', detail: 490 }],
    });
  });

  it('returns the five verified matches within one mile of 360 Adams St', () => {
    const result = lookupPlaygrounds(snapshot, { location: adams, filters: both });
    const matches = filterPlaygrounds(result.nearby, both, 1);
    expect(filterPlaygrounds(result.nearby, [], 1)).toHaveLength(20);
    expect(matches.map(({ site }) => site.id)).toEqual(['B050', 'B021-01', 'B137', 'B032-01', 'B032-02']);
    expect(matches[0].site.name).toBe('Van Voorhees Playground');
    expect(matches[0].distance).toBeCloseTo(.60, 2);
    expect(matches.map(({ site }) => playgroundSourceUrl(site.sources[0].detail))).toEqual([23, 11, 85, 18, 19]
      .map(detail => `https://www.nycgovparks.org/facilities/playgrounds/${detail}`));
    expect(result.nearby[0].site).toMatchObject({ id: 'B061', play: 'accessible', restroom: 'limited' });
    expect(matches.every(({ site }) => site.play === 'accessible' && site.restroom === 'accessible')).toBe(true);
  });

  it('links each Parks site ID to its own NYC Open Data record', () => {
    const site = snapshot.sites.find(item => item.id === 'M071-02')!;
    const links = playgroundSiteSources(site);
    expect(links.filter(link => link.label.startsWith('NYC Parks'))).toHaveLength(2);
    const fallback = links.filter(link => link.label.startsWith('NYC Open Data')).map(link => new URL(link.url));
    expect(fallback.map(link => link.origin + link.pathname)).toEqual(Array(2).fill('https://data.cityofnewyork.us/resource/buk3-3qpr.json'));
    expect(fallback.map(link => link.searchParams.get('prop_id'))).toEqual(['M071-02', 'M353-01']);
  });

  it('keeps unknown, limited, and yes distinct and combines inclusive play with other filters', () => {
    const { nearby } = lookupPlaygrounds(snapshot, { location: adams, filters: [] });
    const unknown = nearby.find(({ site }) => site.id === 'B243')!;
    expect(unknown.site).toMatchObject({ play: 'limited', restroom: 'unknown' });
    expect(filterPlaygrounds([unknown], ['publicRestroom'], 2)).toEqual([]);
    expect(filterPlaygrounds([unknown], ['play'], 2)).toEqual([]);
    expect(filterPlaygrounds(nearby, ['play', 'restroom', 'inclusive'], 1).every(({ site }) => site.inclusive)).toBe(true);
    expect(filterPlaygrounds(nearby, both, 2).length).toBeGreaterThan(5);
  });
});

describe('playground questions', () => {
  it.each([
    ['Which wheelchair-accessible playgrounds with accessible restrooms are near 360 Adams St?', ['play', 'restroom']],
    ['Playgrounds with accessible bathrooms near 360 Adams St', ['restroom']],
    ['Find an accessible playground with a public restroom near 360 Adams St', ['play', 'publicRestroom']],
    ['Show sensory-friendly playgrounds with restrooms that are ADA-compliant near 360 Adams St', ['restroom', 'inclusive']],
    ['Playgrounds with wheelchair access and ADA bathrooms near 360 Adams St', ['play', 'restroom']],
    ['360 Adams St, Brooklyn', []],
  ])('understands %s', (question, filters) => {
    expect(parsePlaygroundQuestion(question, adams)).toMatchObject({ kind: 'ready', parameters: { location: adams, filters } });
  });

  it('asks for a location and identifies unsupported requirements', () => {
    expect(parsePlaygroundQuestion('Find a playground near me')).toMatchObject({ kind: 'clarify', missing: 'location' });
    expect(parsePlaygroundQuestion('Which playgrounds with accessible swings are nearby?', adams)).toMatchObject({ kind: 'unsupported' });
    expect(parsePlaygroundQuestion('Playgrounds without a public restroom near 360 Adams St', adams)).toMatchObject({ kind: 'unsupported' });
    expect(parsePlaygroundQuestion('Playgrounds near Oakland Gardens, NJ')).toMatchObject({ kind: 'unsupported' });
  });

  it('answers the reported Oakland Gardens phrasing using the published neighborhood geometry', () => {
    const parsed = parsePlaygroundQuestion('where are free playgrounds near oakland gardens, ny');
    expect(parsed).toEqual({ kind: 'ready', parameters: { neighborhood: { name: 'oakland gardens', borough: undefined }, inside: false, filters: [] } });
    const place = matchNeighborhood(regions, { name: 'Oakland Gardens' });
    expect(place.kind).toBe('matched');
    if (place.kind !== 'matched') return;
    expect(place.region.id).toBe('QN42');
    expect(containsPoint(place.region, place.location.point)).toBe(true);
    const nearby = lookupPlaygrounds(snapshot, { location: place.location, filters: [], area: { region: place.region, inside: false } }).nearby;
    expect(filterPlaygrounds(nearby, [], 1).map(({ site }) => site.sources[0].detail)).toEqual([641, 673, 497, 712, 668, 529, 527, 495, 496]);
  });

  it('combines a named area with accessibility filters and uses the mapped boundary for “in”', () => {
    const parsed = parsePlaygroundQuestion('Which playgrounds in Belmont, Bronx, have accessible restrooms?');
    expect(parsed).toMatchObject({ kind: 'ready', parameters: { neighborhood: { name: 'Belmont', borough: 'Bronx' }, inside: true, filters: ['restroom'] } });
    const place = matchNeighborhood(regions, { name: 'Belmont', borough: 'Bronx' });
    expect(place.kind).toBe('matched');
    if (place.kind !== 'matched') return;
    const nearby = lookupPlaygrounds(snapshot, { location: place.location, filters: [], area: { region: place.region, inside: true } }).nearby;
    expect(nearby.map(({ site }) => site.name)).toEqual(['Ciccarone Park Playground']);
  });

  it('does not guess at broad, conflicting, ambiguous, or unknown places', () => {
    expect(readNeighborhoodName('Queens')).toBeUndefined();
    expect(matchNeighborhood(regions, { name: 'Oakland Gardens', borough: 'Manhattan' }).kind).toBe('unmatched');
    expect(matchNeighborhood(regions, { name: 'Chelsea' }).kind).toBe('ambiguous-borough');
    expect(matchNeighborhood(regions, { name: 'New Brighton', borough: 'Staten Island' }).kind).toBe('ambiguous-area');
    expect(matchNeighborhood(regions, { name: 'Imaginary Gardens' }).kind).toBe('unmatched');
    expect(matchNeighborhood(regions, { name: 'Chelsea', borough: 'Manhattan' })).toMatchObject({ kind: 'matched', region: { id: 'MN13' } });
    expect(matchNeighborhood(regions, { name: 'Park Slope', borough: 'Brooklyn' })).toMatchObject({ kind: 'matched', region: { id: 'BK37' } });
  });
});
