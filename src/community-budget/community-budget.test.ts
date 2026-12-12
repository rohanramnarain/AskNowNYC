import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { loadCommunityBudget, lookupCommunityBudget, validateCommunityBudgetSnapshot } from './data';
import { isCommunityBudgetQuestion, parseCommunityBudgetQuestion } from './query';
import type { CommunityBudgetSnapshot } from './types';

const question = 'What was Brooklyn Community Board 4’s adopted budget for FY2027?';
const ready = { kind: 'ready', parameters: { boardId: '304', fiscalYear: 2027 } };
const units = [
  { code: '001', label: 'Personal Services', amount: 256628 },
  { code: '002', label: 'Other Than Personal Services', amount: 31407 },
  { code: '003', label: 'Rent', amount: 60968 },
];
const fixture: CommunityBudgetSnapshot = {
  schema: 1, version: 'test-snapshot', snapshotDate: '2026-11-19', fiscalYears: [2025, 2026, 2027],
  releases: { '2025': '2024-06-30', '2026': '2025-06-30', '2027': '2026-06-30' },
  boards: { '304': { label: 'Brooklyn Community Board 4', agencyCode: '474', budgets: {
    '2025': { total: 0, units: [{ ...units[0], amount: 0 }] }, '2027': { total: 349003, units },
  } } },
  sources: { explorerUrl: 'https://betanyc.github.io/New-York-City-Budget/agencies/boards.html',
    dataUrl: 'https://data.cityofnewyork.us/d/mwzb-yiwb', licenseUrl: 'https://github.com/BetaNYC/New-York-City-Budget/blob/main/LICENSE' },
};

describe('community board budget intent', () => {
  it.each([
    question,
    'Show the adopted budget for Brooklyn CB4 in fiscal year 2027.',
    'FY 2027 budget for Community Board 4 in Brooklyn',
    'What was Brooklyn CD 4’s budget in 2027?',
    'Check CB304’s adopted budget for FY2027.',
  ])('parses supported question %s', phrasing => {
    expect(isCommunityBudgetQuestion(phrasing)).toBe(true);
    expect(parseCommunityBudgetQuestion(phrasing)).toEqual(ready);
  });

  it('asks for one missing fact at a time and preserves known facts', () => {
    const incomplete = 'What was the adopted community board budget?';
    expect(parseCommunityBudgetQuestion(incomplete)).toMatchObject({ kind: 'clarify', missing: 'board' });
    const detail = { board: 'Brooklyn Community Board 4' };
    expect(parseCommunityBudgetQuestion(incomplete, { detail })).toMatchObject({ kind: 'clarify', missing: 'year' });
    expect(parseCommunityBudgetQuestion(incomplete, { detail: { ...detail, year: 'Fiscal year 2027' } })).toEqual(ready);
    expect(parseCommunityBudgetQuestion(incomplete, { detail: { board: `${detail.board} in FY2027` } })).toMatchObject({ kind: 'clarify', missing: 'board' });
    expect(parseCommunityBudgetQuestion(question, { detail: { board: 'Queens CB 1', year: '2025' } })).toEqual(ready);
    expect(parseCommunityBudgetQuestion('Community Board 4 budget in FY2027')).toMatchObject({ kind: 'clarify', missing: 'board' });
    expect(parseCommunityBudgetQuestion('Brooklyn CB4’s adopted budget last year')).toMatchObject({ kind: 'clarify', missing: 'year' });
  });

  it.each(['same board', 'same district', 'same community board', 'same community district'])('uses a verified place only for %s', place => {
    const followup = `What was the adopted budget for the ${place} in FY2027?`;
    expect(parseCommunityBudgetQuestion(followup)).toMatchObject({ kind: 'clarify', missing: 'board' });
    expect(parseCommunityBudgetQuestion(followup, { districtId: '304' })).toEqual(ready);
    expect(parseCommunityBudgetQuestion(followup, { districtId: '300' })).toMatchObject({ kind: 'clarify', missing: 'board' });
    expect(parseCommunityBudgetQuestion('What was my community board budget for FY2027?', { districtId: '304' })).toMatchObject({ kind: 'clarify', missing: 'board' });
  });

  it.each([
    'What was Brooklyn CB4’s modified budget in FY2027?',
    'How much did Brooklyn CB4 spend on rent in FY2027?',
    'Brooklyn CB4 budget in calendar year 2026',
    'Compare Brooklyn CB4’s budget in FY2026 and FY2027',
    'What was Brooklyn CB4’s budget over FY2026-27?',
    'Was Brooklyn CB4’s budget $2027?',
    'Brooklyn CB4 and Manhattan CB1 adopted budget FY2027',
  ])('keeps unsupported budget requests out of the adopted totals path for %s', phrasing => {
    expect(isCommunityBudgetQuestion(phrasing)).toBe(true);
    expect(parseCommunityBudgetQuestion(phrasing)).toMatchObject({ kind: 'unsupported' });
  });

  it.each([
    'What does the NYC Charter say about community board budgets?',
    'Can a community board adjust its budget under city law?',
    'How does a community board approve its budget?',
    'What are community board duties in the budget process?',
    'What is a community board budget?',
    'How many 311 requests were made in Brooklyn CD4 in October 2026?',
    'What is the City Council’s budget?',
  ])('does not intercept %s', phrasing => expect(isCommunityBudgetQuestion(phrasing)).toBe(false));
});

describe('adopted budget snapshot', () => {
  const parameters = { boardId: '304', fiscalYear: 2027 };

  it('keeps exact unit amounts and cites the verified board and published budget release', () => {
    const result = lookupCommunityBudget(parameters, validateCommunityBudgetSnapshot(fixture));
    expect(result).toMatchObject({ kind: 'budget', adoptedTotal: 349003, units, citation: {
      sourceUrl: 'https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474',
      dataUrl: 'https://data.cityofnewyork.us/d/mwzb-yiwb', releaseName: '2026-06-30',
    } });
    const source = new URL(result.citation.releaseUrl!);
    expect(source.pathname).toBe('/resource/mwzb-yiwb.json');
    expect(source.searchParams.get('$where')).toBe("publication_date='20260630' AND fiscal_year=2027 AND agency_number='474'");
    expect(source.searchParams.get('$select')).toContain('sum(financial_plan_amount) AS amount');
  });

  it('distinguishes a verified zero from missing data, unavailable years and unknown boards', () => {
    expect(lookupCommunityBudget({ ...parameters, fiscalYear: 2025 }, fixture)).toMatchObject({ kind: 'budget', adoptedTotal: 0 });
    expect(lookupCommunityBudget({ ...parameters, fiscalYear: 2026 }, fixture)).toMatchObject({ kind: 'unavailable', reason: 'missing' });
    expect(lookupCommunityBudget({ ...parameters, fiscalYear: 2028 }, fixture)).toMatchObject({ kind: 'unavailable', reason: 'year' });
    expect(lookupCommunityBudget({ ...parameters, boardId: '101' }, fixture)).toMatchObject({ kind: 'unavailable', reason: 'board' });
  });

  it('rejects unsafe citation links and disagreeing totals', () => {
    expect(() => validateCommunityBudgetSnapshot({ ...fixture, sources: { ...fixture.sources, dataUrl: 'javascript:alert(1)' } })).toThrow(/Invalid community budget/);
    const invalid = structuredClone(fixture);
    invalid.boards['304'].budgets['2027'].total = 1;
    expect(() => validateCommunityBudgetSnapshot(invalid)).toThrow(/Invalid community budget units/);
  });

  it('uses a fixed local asset for concurrent and retried lookups', async () => {
    const fetchSnapshot = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json(fixture));
    vi.stubGlobal('fetch', fetchSnapshot);
    try {
      await expect(loadCommunityBudget()).rejects.toThrow('snapshot unavailable');
      const first = loadCommunityBudget();
      expect(loadCommunityBudget()).toBe(first);
      expect(await loadCommunityBudget()).toBe(await first);
      expect(fetchSnapshot.mock.calls).toEqual([['/community-budget/adopted.json'], ['/community-budget/adopted.json']]);
    } finally { vi.unstubAllGlobals(); }
  });

  it('matches all 59 published districts and the independently checked Brooklyn FY2027 figure', () => {
    const snapshot = validateCommunityBudgetSnapshot(JSON.parse(readFileSync(new URL('../../public/community-budget/adopted.json', import.meta.url), 'utf8')));
    const boundaries = JSON.parse(readFileSync(new URL('../../public/boundaries/districts.json', import.meta.url), 'utf8'));
    const boardIds = boundaries.layers.find((layer: { id: string }) => layer.id === 'community').regions.map((region: { id: string }) => region.id);
    expect(Object.keys(snapshot.boards)).toHaveLength(59);
    expect(Object.keys(snapshot.boards).sort()).toEqual(boardIds.sort());
    expect(lookupCommunityBudget(parameters, snapshot)).toMatchObject({ kind: 'budget', adoptedTotal: 349003, units: units.map(({ label, amount }) => ({ label, amount })) });
  });
});
