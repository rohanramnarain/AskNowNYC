import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { computerHours, computerMapPoints, computerSources, matchingComputers, reopeningDate, searchComputerSnapshot } from './data';
import { computerExample, computerQuestion, parseComputerQuestion } from './query';

const manifest = JSON.parse(readFileSync('public/public-computers/PROVENANCE.json', 'utf8'));
const snapshot = JSON.parse(gunzipSync(readFileSync(`public/public-computers/${manifest.asset}`)).toString());
const boroughHall: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.6939] };

describe('Find a public computer', () => {
  it('discovers the tool from chat and keeps legal queries in law search', () => {
    expect(suggestQuestions('public comp', 'neighborhood')[0]?.area).toBe('public-computers');
    expect(resolveCapability(computerExample, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'oti.public_computers' } });
    expect(resolveCapability(boroughHall.label, { area: 'public-computers' })).toMatchObject({ invocation: { id: 'oti.public_computers' } });
    expect(resolveCapability('What NYC law applies to public computer access?', { area: 'public-computers' })).toMatchObject({ invocation: { id: 'law.search' } });
    expect(parseComputerQuestion(computerExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseComputerQuestion('Find a public computer near 100 Broad St, Newark, NJ?')).toMatchObject({ kind: 'unsupported' });
    expect(parseComputerQuestion('Any public computers open now near 360 Adams St?', boroughHall)).toMatchObject({ kind: 'unsupported' });
    expect(parseComputerQuestion('Any public computers near 360 Adams St on Friday, December 25?', boroughHall))
      .toMatchObject({ kind: 'unsupported' });
  });

  it('ranks Brooklyn Heights Library first and links to the hours and guest-pass policy', () => {
    const question = computerQuestion(boroughHall.label, true, 'Saturday');
    const query = parseComputerQuestion(question, boroughHall);
    expect(query).toEqual({ kind: 'ready', parameters: { location: boroughHall, wheelchair: true, day: 'Saturday' } });
    if (query.kind !== 'ready') throw new Error('Expected a parsed question');
    const result = searchComputerSnapshot(snapshot, query.parameters);
    const [first] = matchingComputers(result, true);
    expect(first.site).toMatchObject({ id: 'BPL007', name: 'Brooklyn Heights Library' });
    expect(first.distance).toBeCloseTo(.16284, 4);
    expect(computerHours(first.site, 'Saturday')).toBe('10 a.m. to 5 p.m.');
    expect(computerSources(first.site, result.sourceDate, result.surveyYear).map(({ url }) => url)).toEqual([
      'https://www.bklynlibrary.org/locations/brooklyn-heights',
      'https://www.bklynlibrary.org/use-the-library/computer-reservations',
      'https://data.cityofnewyork.us/resource/sejx-2gn3.json?oid=BPL007&calendar_year=2026',
    ]);
  });

  it('distinguishes missing, closed, and superseded survey entries and groups shared pins', () => {
    const result = searchComputerSnapshot(snapshot, { location: boroughHall, wheelchair: false });
    const reopen = result.nearby.find(({ site }) => site.id === 'BPL057')!;
    expect(reopen.site.status).toBe('Temporarily closed');
    expect(reopeningDate(reopen.site, result.sourceDate)).toBe('2026-11-18');
    expect(reopeningDate(reopen.site, '2026-12-17')).toBeUndefined();
    const unknown = { ...reopen, site: { ...reopen.site, id: 'alternate', status: 'Currently open' as const, hours: [], wheelchair: null } };
    expect(computerHours(unknown.site, 'Saturday')).toBe('Hours unknown');
    expect(computerHours(reopen.site, 'Sunday')).toBe('Closed');
    const closed = { ...reopen, site: { ...reopen.site, id: 'closed' } };
    const shared = { ...result, nearby: [closed, reopen, unknown] };
    expect(matchingComputers(shared, false)).toEqual([reopen, unknown]);
    expect(matchingComputers(shared, true)).toEqual([reopen]);
    expect(matchingComputers({ ...shared, request: { ...shared.request, day: 'Saturday' } }, false)).toEqual([reopen]);
    expect(computerMapPoints([reopen, unknown])[0].matches).toEqual([reopen, unknown]);
    expect(computerMapPoints([reopen, unknown])).toHaveLength(1);
  });

  it('applies verified library closures, Sunday hours, and partial access to results from the March inventory', () => {
    const arlington = searchComputerSnapshot(snapshot, {
      location: { label: '203 Arlington Ave', point: [-73.88723, 40.68064] }, wheelchair: false, day: 'Saturday',
    });
    expect(arlington.nearby[0].site).toMatchObject({ id: 'BPL002', status: 'Currently open' });
    expect(matchingComputers(arlington, false).map(({ site }) => site.id)).toEqual(['BPL019']);

    const ryder = searchComputerSnapshot(snapshot, {
      location: { label: '5902 23 Ave', point: [-73.97588, 40.61591] }, wheelchair: false, day: 'Sunday',
    });
    expect(matchingComputers(ryder, false).map(({ site }) => [site.id, computerHours(site, 'Sunday')]))
      .toEqual([['BPL050', '1 p.m. to 5 p.m.']]);

    const leonard = searchComputerSnapshot(snapshot, {
      location: { label: '81 Devoe St', point: [-73.94793, 40.71358] }, wheelchair: false,
    });
    expect(matchingComputers(leonard, false)[0].site).toMatchObject({ id: 'BPL036', wheelchair: 'Partially' });
    expect(matchingComputers(leonard, true).some(({ site }) => site.id === 'BPL036')).toBe(false);
  });
});
