import { expect, it } from 'vitest';
import { sourceExcerptAnswer, sourceExcerptMatches } from './source-answer';

it('keeps the original provision, its actor, prohibition and exception when simplifying the wording', () => {
  const quote = 'No owner shall block this exit except as permitted pursuant to § 18-102.';
  const passages = [{ id: 'p1', citation: '§ 18-103', text: quote }];
  const claim = sourceExcerptAnswer({ sourceId: 'p1', quote });
  expect(claim.text).toBe('No owner shall block this exit except as permitted under § 18-102.');
  expect(sourceExcerptMatches(claim, passages)).toBe(true);
  expect(sourceExcerptMatches({ ...claim, sourceId: 'invented' }, passages)).toBe(false);
  expect(sourceExcerptMatches({ ...claim, text: 'An owner can always block this exit.' }, passages)).toBe(false);
  expect(sourceExcerptMatches({ ...claim, quote: quote.replace('18-102', '18-999') }, passages)).toBe(false);
});
