import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { reviewedTenantRights } from '../ai/reviewed-tenant-rights';
import { tenantTopics } from '../building-records/query';
import { assessVerifiedEvidence } from './evidence';
import { lawResult, type ConditionContinuation } from './law-result';
import { LegalSearch } from './retrieval';
import type { CorpusManifest, Passage } from './types';

const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
const index = new LegalSearch(passages);
const elevator = 'Does my apartment building’s elevator need a viewing mirror?';
const alarm = 'Can my landlord charge $50 for the new battery-operated alarm in my Class A apartment?';

function ask(question: string, continuation?: ConditionContinuation) {
  const hits = index.keyword(question, 10);
  const { related } = assessVerifiedEvidence(question, hits, passages, continuation ? [continuation.option.sourceId] : []);
  return lawResult({ id: 1, question, lookup: false, hits, related, phase: 'done', mode: 'keyword', continuation });
}

it.each(tenantTopics)('grounds the $label housing link in the indexed law without a building address', ({ label, question }) => {
  const expected = { 'Winter heat': '§ 27-2029', 'Hot water': '§ 27-2031', 'Pest inspections': '§ 27-2017.2', 'Lead paint reports': '§ 27-2056.4' };
  const result = ask(question);
  if (result.kind !== 'answer') throw new Error(`No answer for ${question}`);
  for (const claim of result.claims) {
    const passage = passages.find(item => item.id === claim.sourceId);
    expect(passage?.citation).toBe(expected[label]);
    expect(passage?.text).toContain(claim.quote);
  }
});

function answerWithDetail(question: string, detail: string) {
  const reply = ask(question);
  if (reply.kind !== 'clarify' || !reply.condition) throw new Error('Expected a question with a cited condition');
  return ask(`${question}\n${detail}`, { question, detail, option: reply.condition, bound: reply.bound });
}

it.each([
  [elevator, 'It is a self-service elevator.', 'must install and maintain', '§ 27-2042'],
  [elevator, 'It has an operator.', 'does not require', '§ 27-2042'],
  [elevator, 'It is a non-self-service elevator.', 'does not require', '§ 27-2042'],
  [alarm, 'A standalone smoke alarm.', 'capped at $25', '§ 27-2045'],
  [alarm, 'It is a combined smoke and carbon monoxide alarm.', 'cap is $50', '§ 27-2045'],
])('applies an explicit detail to the same verified clause', (question, detail, expected, citation) => {
  const result = answerWithDetail(question, detail);
  expect(result.kind).toBe('answer');
  if (result.kind !== 'answer') return;
  const [claim] = result.claims;
  expect(claim.text).toContain(expected);
  expect(passages.find(passage => passage.id === claim.sourceId)?.citation).toBe(citation);
});

it.each([
  [elevator, 'Maybe self-service, I am not sure.'],
  [elevator, 'It is self-service and it has an operator.'],
  [elevator, 'It is not always self-service.'],
  [elevator, 'Yes.'],
  [alarm, 'It might be standalone or combined.'],
  [alarm, 'It is not a standalone alarm or a combined unit.'],
])('withholds when the supplied detail does not establish the condition', (question, detail) => {
  expect(answerWithDetail(question, detail)).toEqual({ kind: 'sources', reason: 'unresolved' });
});

it('requires verified text for both the standalone and combined reimbursement caps', () => {
  const changed = passages.map(passage => passage.citation === '§ 27-2045'
    ? { ...passage, text: passage.text.replace('$50 for each combined', '$65 for each combined') } : passage);
  expect(reviewedTenantRights(alarm, changed)).toEqual({ status: 'insufficient' });
});

it('withholds a source-backed rule from a request explicitly naming a different law', () => {
  expect(ask(`${elevator.slice(0, -1)} under NYC Administrative Code § 27-2043?`).kind).not.toBe('answer');
});
