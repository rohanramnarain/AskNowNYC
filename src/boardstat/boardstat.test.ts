import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { BoundarySnapshot } from '../boundaries/types';
import { loadBoardStat, lookupBoardStat, validateBoardStatSnapshot } from './data';
import { boardStatDistrictLabel, isBoardStatQuestion, parseBoardStatQuestion } from './query';
import type { BoardStatSnapshot } from './types';

const question = 'How many 311 requests were opened in Brooklyn Community District 4 in October 2026?';
const parameters = { districtId: '304', month: '2026-10' };

describe('BoardStat supported questions', () => {
  it.each([
    question,
    'Count 311 service requests for Brooklyn CB4 in 2026-10.',
    'Show the total number of 311 complaints in CD 304 in Oct. 2026.',
    'How many service requests did 311 receive in the 4th community district in Brooklyn during October 2026?',
    'BoardStat: how many 3-1-1 requests were filed in Community Board 04, Brooklyn, for October of 2026?',
    '311 requests count for Brooklyn 4 in 2026-10',
    'How many total 311 requests were there in Brooklyn Board 4 in October, 2026?',
    'What’s the number of 311 requests in Brooklyn CD 4 in October 2026?',
    'Show monthly 311 complaints for Brooklyn Community District 4 in October 2026.',
    'Monthly 311 service requests in Brooklyn CB 4 during October 2026?',
    'Pull up the 311 complaint count for Brooklyn Community District 4 in October 2026.',
    'Show the 311 service request count in Brooklyn CD 4 for October 2026.',
    'Show the 311 service request totals filed in Brooklyn CD 4 in October 2026.',
    'Pull up 311 complaint totals logged in Brooklyn CB 4 for October 2026.',
  ])('resolves the same district and period for %s', phrasing => {
    expect(isBoardStatQuestion(phrasing)).toBe(true);
    expect(parseBoardStatQuestion(phrasing)).toEqual({ kind: 'ready', parameters });
  });

  it('keeps the district and month in a 311 service request count', () => {
    const lookup = 'Show the 311 service request count in Queens CD 2 for September 2026.';
    expect(isBoardStatQuestion(lookup)).toBe(true);
    expect(parseBoardStatQuestion(lookup)).toEqual({ kind: 'ready', parameters: { districtId: '402', month: '2026-09' } });
    expect(isBoardStatQuestion('Show my 311 service request number')).toBe(false);
  });

  it('matches all 59 authoritative IDs in the existing district snapshot', () => {
    const snapshot: BoundarySnapshot = JSON.parse(readFileSync('public/boundaries/districts.json', 'utf8'));
    const official = snapshot.layers.find(layer => layer.id === 'community')!.regions;
    const generated = Array.from({ length: 499 }, (_, index) => String(index + 101)).filter(boardStatDistrictLabel);
    expect(official).toHaveLength(59);
    expect(generated.sort()).toEqual(official.map(region => region.id).sort());
    for (const region of official) {
      expect(parseBoardStatQuestion(`How many 311 complaints in ${region.name} for October 2026?`))
        .toMatchObject({ kind: 'ready', parameters: { districtId: region.id } });
    }
  });

  it('binds each clarification to the missing fact and cannot replace facts already in the question', () => {
    const onlyMetric = 'How many 311 requests?';
    expect(parseBoardStatQuestion(onlyMetric)).toMatchObject({ kind: 'clarify', missing: 'district' });
    expect(parseBoardStatQuestion(onlyMetric, { detail: { district: 'Brooklyn Community District 4' } }))
      .toMatchObject({ kind: 'clarify', missing: 'month' });
    expect(parseBoardStatQuestion(onlyMetric, { detail: { district: 'Brooklyn Community District 4', month: 'October 2026' } }))
      .toEqual({ kind: 'ready', parameters });
    expect(parseBoardStatQuestion(onlyMetric, { detail: { district: 'Brooklyn Community District 4 in October 2026' } }))
      .toMatchObject({ kind: 'clarify', missing: 'district' });
    expect(parseBoardStatQuestion(question, { detail: { district: 'Manhattan 1', month: 'January 2020' } }))
      .toEqual({ kind: 'ready', parameters });
  });

  it.each([
    'How many 311 requests in district 4 in October 2026?',
    'How many 311 requests in Brooklyn in October 2026?',
    'How many 311 requests in Brooklyn Community District 99 in October 2026?',
    'How many 311 requests in Brooklyn CD 104 in October 2026?',
    'How many 311 requests in my community district in October 2026?',
    'How many 311 requests in our district in October 2026?',
  ])('asks for a specific district if missing or conflicting in %s', phrasing => {
    expect(parseBoardStatQuestion(phrasing, { districtId: '304' })).toMatchObject({ kind: 'clarify', missing: 'district' });
  });

  it.each(['November', '2026', '2026-13', 'this month'])('asks for a valid month instead of inferring %s', period => {
    expect(parseBoardStatQuestion(`How many 311 requests in Brooklyn CD 4 in ${period}?`)).toMatchObject({ kind: 'clarify', missing: 'month' });
  });

  it('reuses the explicit same district and resolves last month in NYC at a UTC month boundary', () => {
    const reuse = 'How many 311 requests in the same district last month?';
    expect(parseBoardStatQuestion(reuse)).toMatchObject({ kind: 'clarify', missing: 'district' });
    expect(parseBoardStatQuestion(reuse, { districtId: '304', now: new Date('2026-12-01T04:00:00Z') }))
      .toEqual({ kind: 'ready', parameters });
    expect(parseBoardStatQuestion(reuse, { districtId: '304', now: new Date('2026-12-01T05:00:00Z') }))
      .toEqual({ kind: 'ready', parameters: { districtId: '304', month: '2026-11' } });
  });

  it.each([
    'How many 311 noise complaints in Brooklyn CD 4 in October 2026?',
    'Show the 311 service request totals closed in Brooklyn CD 4 in October 2026.',
    'How many 311 calls in Brooklyn CD 4 in October 2026?',
    'How many 311 requests were closed in Brooklyn CD 4 in October 2026?',
    'How many 311 complaints in Brooklyn Council District 4 in October 2026?',
    'How many 311 requests in Brooklyn CD 4 and Manhattan CD 4 in October 2026?',
    'How many 311 requests in Brooklyn CD 4 in Oct 2026 versus Nov 2026?',
    'How many 311 requests at 375 Greenwich Street in October 2026?',
    'How many 311 requests in 2026-10-01 in Brooklyn CD 4?',
  ])('does not mistake an unsupported calculation for the count in %s', phrasing => {
    expect(isBoardStatQuestion(phrasing)).toBe(true);
    expect(parseBoardStatQuestion(phrasing, { districtId: '304' })).toMatchObject({ kind: 'unsupported' });
  });

  it.each(['Where do I file a 311 complaint?', 'What is 311?', 'How many days do I have to respond to a 311 complaint?', 'Map Brooklyn Community Board 4.'])
    ('does not intercept an unrelated question %s', phrasing => { expect(isBoardStatQuestion(phrasing)).toBe(false); });
});

const snapshot: BoardStatSnapshot = {
  schema: 1, version: 'test-version', snapshotDate: '2026-12-11', months: ['2026-09', '2026-10', '2026-11'],
  districts: { '304': { label: 'Brooklyn Community District 4', counts: [0, 5143, null] } },
  sources: { boardstatUrl: 'https://www.beta.nyc/boardstat/', dataUrl: 'https://data.cityofnewyork.us/d/erm2-nwe9',
    licenseUrl: 'https://github.com/BetaNYC/BoardStat/blob/master/LICENSE-DATA.md' },
};

describe('BoardStat local snapshot', () => {
  it('validates the shipped data and its independently checked October 2026 count', () => {
    const data = validateBoardStatSnapshot(JSON.parse(readFileSync('public/boardstat/monthly-311.json', 'utf8')));
    expect(Object.keys(data.districts)).toHaveLength(59);
    expect(data.months[0]).toBe('2020-01');
    expect(lookupBoardStat(parameters, data)).toMatchObject({ kind: 'count', count: 5143 });
  });

  it('attributes the measured count to the precise publisher district and inclusive end date', () => {
    const result = lookupBoardStat(parameters, validateBoardStatSnapshot(snapshot));
    expect(result).toMatchObject({ kind: 'count', count: 5143, districtLabel: 'Brooklyn Community District 4', citation: {
      sourceUrl: 'https://www.beta.nyc/boardstat/district.html?geo=cd&id=304&start=2026-10-01&end=2026-10-31',
      dataUrl: snapshot.sources.dataUrl, licenseUrl: snapshot.sources.licenseUrl, version: snapshot.version,
      snapshotDate: snapshot.snapshotDate, provenanceUrl: '/boardstat/PROVENANCE.json',
    } });
  });

  it('keeps explicit zero distinct from missing district, date coverage, and count', () => {
    expect(lookupBoardStat({ ...parameters, month: '2026-09' }, snapshot)).toMatchObject({ kind: 'count', count: 0 });
    expect(lookupBoardStat({ ...parameters, month: '2026-11' }, snapshot)).toMatchObject({ kind: 'unavailable', reason: 'missing' });
    expect(lookupBoardStat({ ...parameters, month: '2026-12' }, snapshot)).toMatchObject({ kind: 'unavailable', reason: 'period' });
    expect(lookupBoardStat({ ...parameters, districtId: '101' }, snapshot)).toMatchObject({ kind: 'unavailable', reason: 'district' });
  });

  it.each([
    { months: ['2026-09', '2026-11'] }, { months: ['2026-12'] }, { snapshotDate: '2026-12-99' },
    { districts: { '304': { label: 'Brooklyn CD 4', counts: [0, 2] } } },
    { districts: { '999': { label: 'Invalid', counts: [0, 0, 0] } } },
    { districts: { '304': { label: 'Brooklyn CD 4', counts: [0, -1, 2] } } },
    { sources: { ...snapshot.sources, boardstatUrl: 'javascript:alert(1)' } },
  ])('rejects an invalid asset %j instead of displaying its numbers', override => {
    expect(() => validateBoardStatSnapshot({ ...snapshot, ...override })).toThrow(/Invalid BoardStat/);
  });

  it('retries a failed request and reuses one fixed asset for all subsequent district and month queries', async () => {
    const mock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json(snapshot));
    vi.stubGlobal('fetch', mock);
    try {
      await expect(loadBoardStat()).rejects.toThrow('snapshot unavailable');
      const requests = await Promise.all([loadBoardStat(), loadBoardStat()]);
      expect(requests[0]).toBe(requests[1]);
      expect(await loadBoardStat()).toBe(requests[0]);
      expect(mock.mock.calls).toEqual([['/boardstat/monthly-311.json'], ['/boardstat/monthly-311.json']]);
    } finally { vi.unstubAllGlobals(); }
  });
});
