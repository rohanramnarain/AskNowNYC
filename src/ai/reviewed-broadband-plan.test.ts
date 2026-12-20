import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { assessVerifiedEvidence } from '../search/evidence';
import { passageCitationSubdivision } from '../search/passage-citation';
import { LegalSearch } from '../search/retrieval';
import type { CorpusManifest, Passage } from '../search/types';
import { planVerifiedAnswer } from './answer-plan';
import { reviewedBroadbandPlan } from './reviewed-broadband-plan';

const question = 'If my building gets Neighborhood Internet, what does NYC’s broadband plan have to tell us about our provider’s data policies?';
const surveillanceQuestion = 'Does NYC’s broadband plan law ban all City surveillance?';
const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const corpus: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const section = corpus.filter(({ corpusId, citation }) => corpusId === 'admin_code' && citation === '§ 23-314');

it.each([question, 'What usage policies must the City’s internet master plan publish?',
  'Does NYC’s broadband plan have to include internet providers’ privacy policies?',
  'What ISP policies must LL 153 of 2025 disclose?',
  'What does NYC’s broadband plan say about my ISP’s policies?',
  'What must the OTI Internet Affordability and Adoption Plan reveal about ISP usage policies?'])(
  'routes and grounds a plan-disclosure question in both controlling clauses: %s', (query) => {
    expect(resolveCapability(query, { area: 'neighborhood-data' })).toMatchObject({ invocation: { id: 'law.rule_summary' } });
    const assessment = assessVerifiedEvidence(query, [], corpus);
    expect(assessment.canAnswer).toBe(true);
    if (assessment.plan?.kind !== 'direct' || assessment.plan.answer.status !== 'answered') throw new Error('Expected a grounded answer');
    const [preliminary, master] = assessment.plan.answer.claims;
    expect(assessment.plan.answer.claims).toHaveLength(2);
    expect(preliminary.text).toContain('preliminary broadband plan must include information about each internet provider’s usage policies');
    expect(master.text).toBe('The final internet master plan must also describe each provider’s usage policies.');
    expect(assessment.plan.answer.scopeNote).toBe('Neither provision tells you what your provider actually logs, keeps, or shares.');
    expect(assessment.plan.answer.claims.map(({ sourceId, quote }) => {
      const passage = assessment.related.find(({ id }) => id === sourceId)!;
      expect(passage.text).toContain(quote);
      return passageCitationSubdivision(passage, quote);
    })).toEqual(['(b)(9)', '(e)']);
  },
);

it.each(['(b)(9)', '(e)'])('withholds the disclosure summary when %s is missing', (subdivision) => {
  expect(reviewedBroadbandPlan(question, section.filter(passage => passage.subdivision !== subdivision)))
    .toEqual({ status: 'insufficient' });
});

it.each([
  surveillanceQuestion,
  'Can the City’s broadband plan promote police video surveillance?',
  'May the City’s broadband plan promote collection of browsing history by an agency outside home internet delivery?',
  'What counts as a secondary purpose under the City’s internet master plan?',
  'What do § 23-314(a) and (h) actually limit?',
  'Can NYC’s Liberty Link broadband plan promote surveillance?',
  'Liberty Link surveillance',
])('explains the plan restriction and its definition for %s', (query) => {
  expect(resolveCapability(query, { area: 'neighborhood-data' })).toMatchObject({ invocation: { id: 'law.rule_summary' } });
  const assessment = assessVerifiedEvidence(query, [], corpus);
  expect(assessment.canAnswer).toBe(true);
  if (assessment.plan?.kind !== 'direct' || assessment.plan.answer.status !== 'answered') throw new Error('Expected a grounded answer');
  const [restriction, definition] = assessment.plan.answer.claims;
  expect(assessment.plan.answer.claims).toHaveLength(2);
  expect(assessment.plan.answer.scopeNote).toBeUndefined();
  expect(restriction.text).toMatch(/preliminary, master, and updated.*consider, facilitate, or promote.*agencies uninvolved.*no blanket citywide surveillance ban/);
  expect(definition.text).toMatch(/broadband service or network infrastructure.*video and data surveillance.*user data/);
  expect(assessment.plan.answer.claims.map(({ sourceId, quote }) => {
    const passage = assessment.related.find(({ id }) => id === sourceId)!;
    expect(passage.text).toContain(quote);
    return passageCitationSubdivision(passage, quote);
  })).toEqual(['(h)', '(a)']);
});

it.each(['(a)', '(h)'])('withholds the surveillance summary when %s is missing', (subdivision) => {
  expect(reviewedBroadbandPlan(surveillanceQuestion, section.filter(passage => passage.subdivision !== subdivision)))
    .toEqual({ status: 'insufficient' });
});

it.each([
  'Does NYC’s broadband plan tell me what my provider actually keeps or shares?',
  'Does my ISP spy on me under NYC’s broadband plan?',
  'What browsing history does my ISP store under NYC’s broadband plan?',
  'Does my ISP actually keep browsing history under Local Law 153 of 2025?',
  'What must NYC’s broadband plan disclose about providers’ usage policies and what does it say about surveillance?',
])('withholds a summary on provider practices and mixed questions: %s', (query) => {
  expect(resolveCapability(query, { area: 'neighborhood-data' })).toMatchObject({ invocation: { id: 'law.rule_summary' } });
  expect(reviewedBroadbandPlan(query, section)).toEqual({ status: 'insufficient' });
});

it('preserves broadband statistics and opens the exact usage-policy paragraph by citation', () => {
  expect(resolveCapability('What percentage of NYC households had broadband access in 2024?', { area: 'laws' }))
    .toMatchObject({ invocation: { id: 'neighborhood_data.lookup' } });
  const query = 'NYC Administrative Code § 23-314(b)(9)';
  expect(resolveCapability(query, { area: 'neighborhood-data' })).toMatchObject({ invocation: { id: 'law.search' } });
  expect(new LegalSearch(section).citation(query)?.[0]?.passage.subdivision).toBe('(b)(9)');
});

it('leaves a request for the location of the law to the existing legal lookup', () => {
  expect(planVerifiedAnswer('Where is the plan for broadband internet law?', section)).toMatchObject({
    kind: 'direct', answer: { status: 'answered', claims: [{ kind: 'location' }] },
  });
});
