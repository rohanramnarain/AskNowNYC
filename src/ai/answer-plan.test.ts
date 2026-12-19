import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { passageCitationSubdivision } from '../search/passage-citation';
import { answerScope, planAnswer } from './answer-plan';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const parks = passages.filter(passage => passage.corpusId === 'rules' && passage.titleNumber === '56');

it.each([
  'When can I let my dog off leash in Austin Texas parks?',
  'When can I let my dog off leash in a Buffalo park?',
  'Do I have to shovel the sidewalk outside NYC?',
  'In California is 60°F at midnight legal in my apartment?',
])('does not apply NYC rules to %s', question => {
  expect(planAnswer(question, passages)).toEqual({ kind: 'abstain' });
});

it('keeps Long Island City, Queens in the NYC corpus', () => {
  const question = 'When can I take my dog off leash in a park in Long Island City?';
  expect(planAnswer(question, parks)).toMatchObject({ kind: 'direct', answer: { status: 'answered' } });
});

it('does not answer with a nearby section when the user asks under a specific provision', () => {
  const question = 'Under 56 RCNY § 1-05, when can I let my dog off leash in NYC parks?';
  const scope = answerScope(question, parks);
  expect(scope.kind).toBe('passages');
  if (scope.kind !== 'passages') throw new Error('Expected a populated citation scope');
  expect(scope.passages.length).toBeGreaterThan(0);
  expect(scope.passages.every(passage => passage.citation === '§ 1-05')).toBe(true);
  expect(planAnswer(question, parks)).toEqual({ kind: 'direct', answer: { status: 'insufficient' } });
});

it('keeps references with the same section number in distinct Rules titles separate', () => {
  const named = parks.filter(passage => passage.citation === '§ 1-04' && passage.subdivision === '(i)(3)');
  expect(named.length).toBeGreaterThan(0);
  const other = { ...named[0], id: 'other-title', titleNumber: '55' };
  const question = '56 RCNY § 1-04(i)(3): When can I take my dog off the leash in the park?';
  expect(answerScope(question, [other, ...parks])).toEqual({ kind: 'passages', passages: named });
  expect(planAnswer(question, [other, ...parks])).toMatchObject({ kind: 'direct', answer: { status: 'answered' } });
  expect(answerScope('Under § 1-04(i)(3), can I take my dog off the leash?', [other, ...parks])).toMatchObject({ kind: 'clarify' });
});

it.each([
  ['24 R.C.N.Y.', '56 R.C.N.Y.'],
  ['Title 24 of the Rules of the City of New York', 'Title 56 of the Rules of the City of New York'],
])('respects the explicit Rules title in %s and %s', (wrong, correct) => {
  const askUnder = (authority: string) => `Under ${authority} § 1‑04(i)(3), when can I take my dog off leash in a park?`;
  expect(planAnswer(askUnder(wrong), parks)).toEqual({ kind: 'abstain', allowCitationLink: true });
  expect(planAnswer(askUnder(correct), parks)).toMatchObject({ kind: 'direct', answer: { status: 'answered' } });
});

it('uses the common parent when a passage combines sibling subdivisions', () => {
  const merged = passages.find(passage => passage.id === 'rules-0-0-0-63770-110')!;
  expect(passageCitationSubdivision(merged)).toBe('(p)(3)');
  expect(answerScope('What idling limit does 34 RCNY § 4-08(p)(3)(i) set?', [merged])).toEqual({
    kind: 'abstain', allowCitationLink: true,
  });
  expect(answerScope('What idling limit does 34 RCNY § 4-08(p)(3) set?', [merged])).toEqual({
    kind: 'passages', passages: [merged],
  });
});

it('resolves shared section numbers without admitting unrequested or missing clauses', () => {
  const broadband = passages.filter(passage => passage.citation === '§ 23-314');
  const question = 'What do § 23-314(a) and (h) actually limit?';
  expect(answerScope(question, broadband)).toEqual({ kind: 'passages',
    passages: broadband.filter(passage => passage.subdivision === '(a)' || passage.subdivision === '(h)'),
  });
  expect(answerScope(question, broadband.filter(passage => passage.subdivision !== '(h)')))
    .toEqual({ kind: 'abstain', allowCitationLink: true });
});
