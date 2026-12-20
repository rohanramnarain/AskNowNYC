import { expect, it } from 'vitest';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { lookupNeighborhoodData } from './data';
import { internetPrivacyQuestion, isInternetPrivacyQuestion } from './internet-privacy';
import { parseNeighborhoodDataQuestion } from './query';

const residentQuestion = 'Where can I read the privacy policy that applies to Neighborhood Internet in my building?';

it.each([
  residentQuestion,
  'Who do I ask for a copy of the Neighborhood Internet usage policy?',
  'Where are Liberty Link’s terms of service?',
  'Can I see the privacy notice for Neighborhood Internet?',
  'How can I get the terms for Neighborhood Internet in my apartment?',
  'Neighborhood Internet privacy',
  'Where can I find the data policies for my Neighborhood Internet provider?',
])('routes a request for the service documents from the main composer and NYC laws: %s', question => {
  for (const area of ['neighborhood', 'laws'] as const) {
    expect(resolveCapability(question, { area })).toMatchObject({ kind: 'ready', invocation: { id: 'neighborhood_data.lookup' } });
  }
  expect(parseNeighborhoodDataQuestion(question)).toEqual({ kind: 'ready', parameters: { kind: 'internet-privacy' } });
});

it.each(['Neighborhood Internet priv', 'Liberty Link privacy policy', 'Who can I ask for Neighborhood Internet terms?'])(
  'suggests the same service lookup for %s', draft => {
    const [suggestion] = suggestQuestions(draft, 'neighborhood');
    expect(suggestion).toEqual({ area: 'neighborhood-data', question: residentQuestion });
    expect(isInternetPrivacyQuestion(suggestion.question)).toBe(true);
  });

it('does not pass on a typed address, private notes or a previously selected location', async () => {
  const label = '101 Post Ave, Manhattan';
  const question = 'Where can I read the Neighborhood Internet privacy policy at ' + label + ', apartment 5B?';
  const selection = parseNeighborhoodDataQuestion(question, { label, point: [-73.92, 40.86] });
  expect(selection).toEqual({ kind: 'ready', parameters: { kind: 'internet-privacy' } });
  if (selection.kind !== 'ready') throw Error('Expected a contact lookup');
  expect(await lookupNeighborhoodData(selection.parameters)).toEqual({ kind: 'internet-privacy', replay: residentQuestion });
  expect(internetPrivacyQuestion).toBe(residentQuestion);
});

it.each([
  'If my building gets Neighborhood Internet, what does NYC’s broadband plan have to tell us about our provider’s data policies?',
  'Does NYC’s broadband plan law ban all City surveillance?',
  'Liberty Link surveillance',
  'Does § 23-314 require Neighborhood Internet to have a privacy policy?',
  'How much of NYC had broadband access in 2024?',
  'What does my Neighborhood Internet provider actually log or share?',
  'Where is the privacy policy for the NYPL website?',
  'Is my building eligible for Neighborhood Internet?',
  'Where are the LinkNYC hotspot terms of use?',
])('keeps other questions out of the policy lookup: %s', question => {
  expect(isInternetPrivacyQuestion(question)).toBe(false);
  expect(suggestQuestions(question, 'neighborhood').map(item => item.question)).not.toContain(residentQuestion);
});
