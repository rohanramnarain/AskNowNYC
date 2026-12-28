import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { resolveComposerCapability } from '../capabilities/composer-routing';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { snapshotMapTools } from '../capabilities/snapshot-map-tools';
import { annualId, decisionFor, groupFor, lookupAccountability, recordSuggestions, snapshotPath, type Snapshot } from './data';
import { annualExample, decemberExample, reversalExample } from './query';

const compressed = readFileSync('public' + snapshotPath);
const data: Snapshot = JSON.parse(gunzipSync(compressed).toString());
const reversalId = '2021-12-10-344fb32d73';
const ask = (question: string) => lookupAccountability(data, question);

it('pins one citywide file and keeps the archive separate from the supplemental agenda', () => {
  const sha = createHash('sha256').update(compressed).digest('hex');
  expect(snapshotPath).toContain(sha.slice(0, 16));
  expect(JSON.parse(readFileSync('public/accountability/PROVENANCE.json', 'utf8'))).toMatchObject({
    sha256: sha, revision: data.revision, bytes: compressed.length,
  });
  expect(compressed.length).toBeLessThan(12_000);
  expect(data.records).toHaveLength(141);
  expect(data.proposals).toHaveLength(22);
  expect(new Set([...data.records, ...data.proposals].map(r => r.id)).size).toBe(163);
  for (const r of data.records) for (const [name, pages] of r.refs) {
    expect(data.documents[name]).toMatch(/^https:\/\/www\.nyc\.gov\//);
    expect(pages).toMatch(/\d/);
  }
  const actions = data.records.map(r => decisionFor(data, r)).filter(Boolean);
  expect(actions).toHaveLength(20);
  expect(actions.filter(a => a?.outcome === 'disapprove')).toHaveLength(2);
  expect(actions.filter(a => a?.outcome === 'partial-approve')).toHaveLength(1);
});

it.each([...snapshotMapTools.accountability.suggestions.map(s => s.question),
  'Did NYC try to stop reporting 911 response times?', 'What happened to the 911 Operational Time Analysis Report?',
  'What did the commission vote on in December 2026?', 'RABRC § 23-309(b)', 'Which NYPD reporting requirements have been challenged?',
  'Did NYC stop reporting 911 response times?', 'Which advisory boards has the City eliminated?',
])('routes and finds evidence for %s', q => {
  expect(resolveComposerCapability(q)).toMatchObject({ kind: 'ready', invocation: { id: 'rabrc.accountability' } });
  expect(ask(q).records.length + ask(q).agenda.length).toBeGreaterThan(0);
});

it('keeps 311 totals, City Record notices and regular law searches distinct', () => {
  for (const [q, id] of [
    ['How many 311 requests were made in Brooklyn CD 4 in October 2026?', 'boardstat.monthly_requests'],
    ['Which hearings were published in the City Record?', 'dcas.public_hearings'],
    ['Administrative Code § 23-309(b)', 'law.search'],
  ]) expect(resolveComposerCapability(q)).toMatchObject({ invocation: { id } });
  expect(resolveComposerCapability('§ 23-309(b)', { selectedArea: 'accountability' })).toMatchObject({ invocation: { id: 'rabrc.accountability' } });
  expect(suggestQuestions('911 rep', 'neighborhood')[0].question).toBe(reversalExample);
  expect(suggestQuestions('RAB', 'neighborhood')[0].question).toBe(decemberExample);
});

it('answers the reporting question with 18 and the full agenda question with 22', () => {
  const { agenda, records } = ask(decemberExample);
  expect(records).toHaveLength(0);
  expect(agenda).toHaveLength(18);
  expect(agenda.filter(p => groupFor(p) === 'Report waivers')).toHaveLength(12);
  expect(agenda.filter(p => groupFor(p) === 'Less frequent reports')).toHaveLength(6);
  const all = ask('What did RABRC propose on December 18, 2026?').agenda;
  expect(all).toHaveLength(22);
  expect(all.filter(p => groupFor(p) === 'Deadline changes')).toHaveLength(3);
  expect(all.filter(p => groupFor(p) === 'Advisory committee')).toHaveLength(1);
  expect(all.filter(p => p.possible).map(p => p.printed)).toEqual(['12-163.6(g)', '4-527', '17-208']);
  expect(ask('RABRC proposals on Dec 19, 2026').agenda).toHaveLength(0);
});

it('does not conflate commission, archive or Council actions', () => {
  const decision = ask(reversalExample).records;
  expect(decision.map(r => r.id)).toEqual([reversalId]);
  expect(decisionFor(data, decision[0])).toMatchObject({ date: '2022-04-14', outcome: 'disapprove', resolution: '120-A' });
  const both = ask('Did NYC try to stop reporting 911 response times?').records;
  expect(both.map(r => r.date)).toEqual(['2021-12-10', '2021-07-28']);
  expect(decisionFor(data, both[1])).toBeUndefined();
  expect(ask('RABRC 911 waiver April 14, 2022').records).toEqual(decision);
  expect(ask('RABRC 911 waiver 2026').records).toEqual([]);
  expect(ask('RABRC NYPD').records.length).toBeGreaterThan(2);
});

it('keeps references, missing subjects and uncertain outcomes honest', () => {
  expect(ask(annualExample).agenda.map(p => p.id)).toEqual([annualId]);
  expect(ask('RABRC § 23-309(b)').agenda.map(p => p.id)).toEqual([annualId]);
  expect(ask('RABRC Charter § 2302(b)').agenda.map(p => p.item)).toEqual(['3a.xi']);
  expect(ask('RABRC § 24-527').agenda).toEqual([]);
  expect(ask('RABRC pesticides').agenda).toHaveLength(2);
  expect(ask('RABRC shelter').agenda).toHaveLength(3);
  expect(ask('RABRC unicorn monitoring')).toMatchObject({ records: [], agenda: [] });
  expect(ask('RABRC 2026-12-18').agenda).toHaveLength(22);
  expect(ask('RABRC § 14-149(b)').records.map(r => r.id)).toEqual([reversalId]);
});

it('opens each suggested title without changing it into another subject', () => {
  for (const title of [...data.proposals.map(p => p.topic), ...data.records.map(r => r.title)]) {
    const q = 'RABRC records for “' + title + '”';
    expect(resolveComposerCapability(q), q).toMatchObject({ invocation: { id: 'rabrc.accountability' } });
    const found = ask(q);
    expect(new Set([...found.agenda.map(p => p.topic), ...found.records.map(r => r.title)])).toEqual(new Set([title]));
  }
});

it.each(['Did the City Council overturn the 911 waiver?', 'Was the 911 reporting waiver reversed?',
  'Did the Council approve the waiver for the 911 report?'])('finds the verified reversal even if the reader asks %s', question => {
  expect(resolveComposerCapability(question)).toMatchObject({ invocation: { id: 'rabrc.accountability' } });
  expect(ask(question).records.map(row => row.id)).toEqual([reversalId]);
});

it('filters verified Council actions without labelling later proposals as decisions', () => {
  const result = ask('Which RABRC waivers did the Council reject?');
  expect(result.agenda).toEqual([]);
  expect(result.records.map(row => row.title).sort()).toEqual(['911 Operational Time Analysis Report', 'Annual Youth Services Report']);
  expect(ask('Which RABRC waivers did the Council approve?').records).toHaveLength(18);
  expect(ask('Did the Council reject the annual 311 report waiver?').agenda.map(p => p.id)).toEqual([annualId]);
  expect(ask('What did NYC propose to stop reporting in December 2026?').agenda).toHaveLength(12);
  expect(ask('What did the Report and Advisory Board Review Commission propose in December 2026?').agenda).toHaveLength(22);
  expect(ask('RABRC December 2026 deadlines').agenda).toHaveLength(3);
  expect(ask('RABRC December 2026 waivers').agenda).toHaveLength(13);
  expect(ask('RABRC § 4-527').agenda.map(p => p.item)).toEqual(['3b.ii']);
  expect(ask('RABRC § 7-208').agenda).toEqual([]);
});

it('preserves the selected meeting when autocomplete offers the same report twice', () => {
  const options = recordSuggestions(data, 'RABRC 911 operat');
  expect(options).toHaveLength(2);
  for (const [index, option] of options.entries()) {
    expect(resolveComposerCapability(option.question)).toMatchObject({ invocation: { id: 'rabrc.accountability' } });
    const rows = ask(option.question).records;
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(index === 0 ? '2021-12-10' : '2021-07-28');
    expect(Boolean(decisionFor(data, rows[0]))).toBe(index === 0);
  }
});
