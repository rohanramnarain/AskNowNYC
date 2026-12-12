import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { reviewedEverydayRule } from '../ai/reviewed-everyday';
import { questionCollections, resolveCapability } from '../capabilities/registry';
import { assessVerifiedEvidence } from './evidence';
import { lawResult } from './law-result';
import { LegalSearch } from './retrieval';
import type { CorpusManifest, Passage } from './types';

type Example = { id: string; question: string; alternate: string; citation: string; rulesTitle?: string; facts: string[] };
const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync('public/data/' + manifest.passages, 'utf8'));
const questions: Example[] = JSON.parse(readFileSync('evaluation/everyday-law-questions.json', 'utf8'));
const byId = new Map(passages.map(passage => [passage.id, passage]));
const index = new LegalSearch(passages);

function ask(question: string) {
  const hits = index.keyword(question, 10);
  const { related } = assessVerifiedEvidence(question, hits, passages);
  return lawResult({ id: 1, question, lookup: false, hits, related, phase: 'done', mode: 'keyword' });
}

it.each(questions.flatMap(example => [example, { ...example, question: example.alternate }]))('answers $question with $citation', ({ question, citation, rulesTitle, facts }) => {
  expect(resolveCapability(question, { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'law.rule_summary' } });
  const outcome = ask(question);
  if (outcome.kind !== 'answer') throw new Error(`Expected a cited answer but got ${outcome.kind}`);
  const text = outcome.claims.map(claim => claim.text).join(' ');
  for (const fact of facts) expect(text.toLowerCase()).toContain(fact.toLowerCase());
  const sources = outcome.claims.map(claim => {
    const source = byId.get(claim.sourceId);
    expect(claim.quote).not.toBe('');
    expect(source?.text).toContain(claim.quote);
    return source;
  });
  expect(sources.some(source => source?.citation === citation && (rulesTitle
    ? source.corpusId === 'rules' && source.titleNumber === rulesTitle : source.corpusId === 'admin_code'))).toBe(true);
});

it('withholds the full cash overview when its broken-machine exception is missing', () => {
  const withoutException = passages.filter(passage => !(passage.citation === '§ 20-840' && passage.subdivision === '(e)(4)'));
  expect(reviewedEverydayRule('Can a NYC store refuse to take cash at the counter?', withoutException)).toEqual({ status: 'insufficient' });
});

it('uses the separate traffic rule for the child exception to the sidewalk bicycle ban', () => {
  const outcome = ask('Can my 12-year-old ride a bike with 20-inch wheels on the sidewalk?');
  if (outcome.kind !== 'answer') throw new Error(`Expected the bicycle rule but got ${outcome.kind}`);
  const exception = outcome.claims.find(claim => claim.text.includes('12 or younger'));
  expect(exception && byId.get(exception.sourceId)).toMatchObject({ corpusId: 'rules', titleNumber: '34', citation: '§ 4-07' });
});

it.each(questionCollections.everyday.filter(({ invocation }) => invocation.id === 'law.rule_summary'))('answers the homepage card "$question" on Data Saver', ({ question }) => {
  expect(ask(question).kind).toBe('answer');
});

it.each([
  'Can I ride a bicycle on the sidewalk in Newark, New Jersey?',
  'Can I sweep trash from the sidewalk into a dustpan?',
  'Can you tell me if our recycling truck will actually arrive on my block today?',
  'Can I ride an electric scooter on the sidewalk?',
  'Do I need a license to sell tacos on the sidewalk?',
  'Can I put up a tent in a national park?',
  'What kind of permits do I need for construction?',
  'Under NYC Charter § 259, can a NYC store refuse to take cash?',
])('avoids applying an unrelated reviewed rule to %s', question => {
  expect(ask(question).kind).not.toBe('answer');
});
