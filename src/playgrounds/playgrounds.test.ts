import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { filterPlaygrounds, lookupPlaygrounds, playgroundSiteSources, playgroundSourceUrl } from './data';
import { parsePlaygroundQuestion } from './query';

const artifacts = new URL('../../public/playgrounds/', import.meta.url);
const provenance = JSON.parse(readFileSync(new URL('PROVENANCE.json', artifacts), 'utf8'));
const payload = readFileSync(new URL(provenance.file, artifacts));
const snapshot: Parameters<typeof lookupPlaygrounds>[0] = JSON.parse(payload.toString());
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

  it('asks for an address and identifies unsupported requirements', () => {
    expect(parsePlaygroundQuestion('Find a playground near me')).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parsePlaygroundQuestion('Which playgrounds with accessible swings are nearby?', adams)).toMatchObject({ kind: 'unsupported' });
    expect(parsePlaygroundQuestion('Playgrounds without a public restroom near 360 Adams St', adams)).toMatchObject({ kind: 'unsupported' });
  });
});
