import { expect, it } from 'vitest';
import type { EvidencePassage } from './grounding';
import { applySourceFollowUp, findSourceFollowUp, followUpEvidence, matchesSourceFollowUp } from './source-follow-up';
import { passageCitationSubdivision } from '../search/passage-citation';

const chapter = { citation: '§ 99-201', title: 'Access to municipal garages', corpus: 'Rules of the City of New York', titleNumber: '52' };
const definitions = {
  ...chapter, id: 'definitions', subdivision: '(a)',
  text: 'The term “managed access” means barriers to vehicle access except the following: vehicles making deliveries to occupants. The term “restricted access” means temporary closure to vehicles.',
};
const restriction = {
  ...chapter, id: 'restriction', subdivision: '(b)(8)(ii)',
  text: '(ii) Keep the lane clear. (9) No person shall remove the notice. (10) Unless explicitly permitted by the Department, no operator of a vehicle shall enter any municipal garage categorized as restricted access.',
};
const question = 'During municipal garage hours, can a delivery driver enter the garage with a vehicle? The department gave the driver no permission.';

it('asks for an indexed classification and resolves only a clear detail under its operative clause', () => {
  const sources = [definitions, restriction];
  const followUp = findSourceFollowUp(question, sources);
  if (!followUp) throw new Error('Expected a pair of legal categories');
  expect(followUp.option.question).toBe('Which classification applies at the time you’re asking about: Managed Access or Restricted Access?');
  expect(followUpEvidence(followUp).map(option => option.sourceId)).toEqual(['restriction', 'definitions']);
  const answer = applySourceFollowUp(followUp, question, 'The garage is categorized as Restricted Access during those hours.');
  expect(answer?.[0].text).toMatch(/^No under the restricted access rule/);
  expect(passageCitationSubdivision(restriction, answer?.[0].quote)).toBe('(b)(10)');
  expect(applySourceFollowUp(followUp, question, 'Restricted Access, but the driver actually has permission.')).toBeUndefined();
  expect(applySourceFollowUp(followUp, question, 'Either Managed Access or Restricted Access.')).toBeUndefined();
  expect(applySourceFollowUp(followUp, question, 'Maybe Restricted Access.')).toBeUndefined();
});

it('requires the complementary passage from the same authority and rejects changed evidence', () => {
  expect(findSourceFollowUp(question, [definitions])).toBeUndefined();
  const unrelated: EvidencePassage = { ...restriction, titleNumber: '53' };
  expect(findSourceFollowUp(question, [definitions, unrelated])).toBeUndefined();
  expect(findSourceFollowUp(question, [definitions, restriction])?.option).toBeDefined();
  const original = findSourceFollowUp(question, [definitions, restriction])!.option;
  expect(matchesSourceFollowUp(original, { ...original, quote: original.quote.replace('explicitly ', '') })).toBe(false);
});

it('uses the operative sibling rather than the chunk’s first label', () => {
  const chunk = { subdivision: '(a)', text: 'a. The department shall create a program. b. 1. An operator shall provide notice.' };
  expect(passageCitationSubdivision(chunk, 'An operator shall provide notice.')).toBe('(b)');
  expect(passageCitationSubdivision(chunk, chunk.text)).toBeUndefined();
});
