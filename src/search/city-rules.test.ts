import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { reviewedParking } from '../ai/reviewed-parking';
import { assessVerifiedEvidence } from './evidence';
import { lawResult, type ConditionContinuation } from './law-result';
import { passageCitationSubdivision } from './passage-citation';
import { LegalSearch } from './retrieval';
import type { CorpusManifest, Passage } from './types';

const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
const index = new LegalSearch(passages);
const delivery = 'Can my commercial van double park to unload for ten minutes where parking is permitted?';
const note = 'Can my boss require a doctor’s note after I used NYC sick time?';

function ask(question: string, continuation?: ConditionContinuation) {
  const hits = index.keyword(question, 10);
  const { related } = assessVerifiedEvidence(question, hits, passages, continuation ? [continuation.option.sourceId] : []);
  return lawResult({ id: 1, question, lookup: false, hits, related, phase: 'done', mode: 'keyword', continuation });
}

function supply(question: string, detail: string) {
  const reply = ask(question);
  if (reply.kind !== 'clarify' || !reply.condition) throw new Error('Expected a cited follow-up');
  return ask(`${question}\n${detail}`, { question, detail, option: reply.condition, bound: reply.bound });
}

it('uses the retaliation law for firing over protected sick leave', () => {
  const result = ask('Can my employer fire me for taking sick leave?');
  if (result.kind !== 'answer') throw new Error('Expected a cited answer');
  expect(result.claims.map(claim => passages.find(passage => passage.id === claim.sourceId)?.citation)).toEqual(['§ 20-918', '§ 20-918']);
});

it('cites the taxi paragraph even though the indexed chunk includes a separate relief-stand rule', () => {
  const result = ask('May a private car wait in an officially posted taxi stand while the passenger walks over?');
  if (result.kind !== 'answer') throw new Error('Expected a cited answer');
  const [claim] = result.claims;
  const passage = passages.find(item => item.id === claim.sourceId)!;
  expect(passageCitationSubdivision(passage, claim.quote)).toBe('(c)(1)');
});

it('withholds the commercial parking exception if its required availability clause is absent', () => {
  const altered = passages.map(passage => passage.citation === '§ 4-08' && passage.titleNumber === '34'
    ? { ...passage, text: passage.text.replace('no unoccupied parking space', 'an unoccupied parking space') } : passage);
  expect(reviewedParking(delivery, altered)).toEqual({ status: 'insufficient' });
});

it.each([
  [delivery, 'There is no usable parking space or designated loading zone on the same side of the block. There is a usable loading zone on that same side of the block.'],
  [note, 'Two consecutive work days. Four consecutive work days.'],
])('withholds a conclusion when the supplied facts conflict', (question, detail) => {
  expect(supply(question, detail)).toEqual({ kind: 'sources', reason: 'unresolved' });
});

it('accepts a number in the workday follow-up while keeping the governing citation', () => {
  const result = supply(note, '3');
  if (result.kind !== 'answer') throw new Error('Expected a cited answer');
  expect(result.claims[0].text).toContain('more than three consecutive work days');
  expect(passages.find(passage => passage.id === result.claims[0].sourceId)?.citation).toBe('§ 20-914');
});
