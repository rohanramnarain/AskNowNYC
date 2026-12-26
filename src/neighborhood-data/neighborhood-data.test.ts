import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { lookupNeighborhoodData } from './data';
import { parseNeighborhoodDataQuestion, rateExample, thresholdExample, workforceExample, type DataQuery } from './query';

function parameters(question: string): DataQuery {
  const input = parseNeighborhoodDataQuestion(question);
  if (input.kind !== 'ready') throw new Error(input.kind === 'clarify' ? input.prompt : input.message);
  return input.parameters;
}

describe('neighborhood data and Workforce1', () => {
  it.each([rateExample, thresholdExample, workforceExample])('routes %s from the main chat', question => {
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'neighborhood_data.lookup' },
    });
  });

  it('suggests the available questions from the default composer', () => {
    expect(suggestQuestions('poverty threshold', 'neighborhood').map(item => item.question)).toContain(thresholdExample);
    expect(suggestQuestions('job train', 'neighborhood').map(item => item.question)).toContain(workforceExample);
  });

  it('uses comparable citywide and borough estimates and round-trips the share text', async () => {
    const result = await lookupNeighborhoodData(parameters(rateExample));
    expect(result).toMatchObject({ kind: 'rates', year: 2024, rows: [
      { area: 'NYC overall', rate: 24.3 }, { area: 'Bronx', rate: 33.4, difference: 9.1 },
    ] });
    if (result.kind !== 'rates') throw new Error('Expected rates');
    expect(await lookupNeighborhoodData(parameters(result.replay))).toEqual(result);
    expect(new URL(result.url).searchParams.get('borough')).toBe('1');
  });

  it('distinguishes the threshold from the share of residents below it', async () => {
    expect(await lookupNeighborhoodData(parameters('What percentage of Bronx residents are living below the poverty line in 2024?')))
      .toMatchObject({ kind: 'rates', rows: [{ rate: 24.3 }, { area: 'Bronx', rate: 33.4 }] });
  });

  it('returns all five boroughs for the same year', async () => {
    const result = await lookupNeighborhoodData(parameters('What was the 2024 NYC poverty rate in all five boroughs?'));
    expect(result).toMatchObject({ kind: 'rates', rows: [
      { rate: 24.3 }, { rate: 33.4 }, { rate: 25.4 }, { rate: 17.2 }, { rate: 23.7 }, { rate: 19.4 },
    ] });
    if (result.kind !== 'rates') throw new Error('Expected rates');
    expect(await lookupNeighborhoodData(parameters(result.replay))).toEqual(result);
  });

  it('keeps the published household and reporting year on the threshold', async () => {
    expect(await lookupNeighborhoodData(parameters(thresholdExample))).toMatchObject({ kind: 'threshold', year: 2024, dollars: 51978 });
    expect(await lookupNeighborhoodData(parameters(thresholdExample.replace('2024', '2023')))).toMatchObject({ kind: 'unavailable' });
    expect(parseNeighborhoodDataQuestion('What is the NYC poverty threshold?')).toMatchObject({ kind: 'clarify' });
    expect(parseNeighborhoodDataQuestion(thresholdExample.replace('two children', 'one child'))).toMatchObject({ kind: 'unsupported' });
    expect(parseNeighborhoodDataQuestion(thresholdExample + ' for SNAP eligibility')).toMatchObject({ kind: 'unsupported' });
  });

  it('reads two parents and two kids as the published four-person household', async () => {
    const question = 'What was the poverty threshold for two parents and two kids in 2024?';
    expect(await lookupNeighborhoodData(parameters(question))).toMatchObject({ kind: 'threshold', dollars: 51978, year: 2024 });
    expect(parseNeighborhoodDataQuestion('What was the poverty threshold for two children and two adult parents?'))
      .toMatchObject({ kind: 'ready', parameters: { kind: 'threshold' } });
    expect(parseNeighborhoodDataQuestion('What was the poverty threshold for two parents and two kids plus one grandparent?'))
      .toMatchObject({ kind: 'unsupported' });
  });

  it('compares two rates when a question asks which borough was higher', async () => {
    const request = 'Was the 2024 poverty rate higher in Manhattan or Queens?';
    expect(parameters(request)).toMatchObject({ kind: 'rates', year: 2024, boroughs: ['Manhattan', 'Queens'] });
    expect(await lookupNeighborhoodData(parameters(request))).toMatchObject({ kind: 'rates', rows: [
      { area: 'NYC overall', rate: 24.3 }, { area: 'Manhattan', rate: 17.2 }, { area: 'Queens', rate: 23.7 },
    ] });
    expect(parseNeighborhoodDataQuestion('Was the 2024 poverty rate higher among children in Manhattan or Queens?'))
      .toMatchObject({ kind: 'unsupported' });
  });

  it('keeps both boroughs and the year when the year comes before the comparison', async () => {
    const question = 'How did poverty rates compare in 2024 between Queens and the Bronx?';
    expect(parameters(question)).toMatchObject({ kind: 'rates', year: 2024, boroughs: ['Queens', 'Bronx'] });
    const result = await lookupNeighborhoodData(parameters(question));
    expect(result).toMatchObject({ kind: 'rates', year: 2024, rows: [
      { area: 'NYC overall', rate: 24.3 }, { area: 'Bronx', rate: 33.4 }, { area: 'Queens', rate: 23.7 },
    ] });
    if (result.kind !== 'rates') throw new Error('Expected rates');
    expect(new URL(result.url).searchParams.get('borough')).toBe('4,1');
  });

  it('reads the reporting year before the comparison verb and uses both boroughs', async () => {
    const question = 'How did the poverty rates in 2024 compare between Manhattan and Brooklyn?';
    const query = parameters(question);
    expect(query).toMatchObject({ kind: 'rates', year: 2024, boroughs: ['Manhattan', 'Brooklyn'] });
    const result = await lookupNeighborhoodData(query);
    expect(result).toMatchObject({ kind: 'rates', year: 2024, rows: [
      { area: 'NYC overall', rate: 24.3 }, { area: 'Brooklyn', rate: 25.4 }, { area: 'Manhattan', rate: 17.2 },
    ] });
    if (result.kind !== 'rates') throw new Error('Expected rates');
    expect(new URL(result.url).searchParams.get('borough')).toBe('3,2');
  });

  it('distinguishes missing data from zero or a newer estimate', async () => {
    expect(await lookupNeighborhoodData(parameters(rateExample.replace('2024', '2020')))).toMatchObject({
      kind: 'unavailable', message: expect.stringMatching(/American Community Survey data quality/),
    });
    expect(await lookupNeighborhoodData(parameters(rateExample.replace('2024', '2025')))).toMatchObject({
      kind: 'unavailable', message: expect.stringMatching(/2019 through 2024/),
    });
  });

  it.each([
    "What's the poverty rate in Oakland Gardens, Queens?",
    'What is the NYC poverty rate for children in the Bronx?',
    'What is the poverty rate in the Bronx in 2019 and 2024?',
    'What was the poverty threshold for two adults and two children after 2024?',
    'What was the poverty rate near 360 Adams St, Brooklyn?',
    'How many people found work through Workforce1?',
  ])('withholds unsupported estimates for %s', question => {
    expect(parseNeighborhoodDataQuestion(question)).toMatchObject({ kind: 'unsupported' });
  });

  it('uses a public, repeatable Workforce1 request for sharing', async () => {
    const result = await lookupNeighborhoodData(parameters('Find free job training near 360 Adams St, Brooklyn'));
    expect(result).toEqual({ kind: 'workforce', replay: workforceExample });
  });
});
