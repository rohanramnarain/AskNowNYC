import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { lookupNeighborhoodData } from './data';
import { parseNeighborhoodDataQuestion } from './query';
import { lookupWorkforcePlacement, parseWorkforcePlacementQuestion, placementComparison, placementExample } from './workforce-placements';

const rows = [
  { industry: 'Administrative and Waste Services', naics: '56', fullTime: 88, partTime: 12 },
  { industry: 'Transportation and Warehousing', naics: '48-49', fullTime: 87.3, partTime: 12.7 },
  { industry: 'Accommodation and Food Services', naics: '72', fullTime: 77.1, partTime: 22.9 },
  { industry: 'Health Care and Social Assistance', naics: '62', fullTime: 89.4, partTime: 10.6 },
  { industry: 'Retail Trade', naics: '44-45', fullTime: 63.6, partTime: 36.4 },
  { industry: 'Professional and Technical Services', naics: '54', fullTime: 90.9, partTime: 9.1 },
];

async function ask(question: string) {
  const selection = parseNeighborhoodDataQuestion(question);
  if (selection.kind !== 'ready') throw new Error('Expected a neighborhood data request');
  return lookupNeighborhoodData(selection.parameters);
}

afterEach(() => vi.unstubAllGlobals());

describe('Workforce Data Portal job placements', () => {
  it('routes retail and comparison questions through the existing composer', () => {
    for (const question of [placementExample, placementComparison]) {
      expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({
        kind: 'ready', invocation: { id: 'neighborhood_data.lookup' },
      });
    }
    expect(suggestQuestions('retail placements', 'neighborhood')).toContainEqual({
      area: 'neighborhood-data', question: placementExample,
    });
  });

  it('answers and reopens retail shares with the exact study cohort and period', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const result = await ask(placementExample);
    expect(result).toMatchObject({
      kind: 'placements', from: 'Q1 2017', through: 'Q2 2025', minimumAge: 25, fullTimeMinimumHours: 30, rows: [rows[4]],
    });
    if (result.kind !== 'placements') throw new Error('Expected a workforce placement result');
    expect(await ask(result.replay)).toEqual(result);
    expect(await ask('What share of NAICS 44–45 placements for clients age 25 and older from Q1 2017 to Q2 2025 were part-time?')).toEqual(result);
    expect(await ask('Show retail workforce placements divided into full-time and part-time for people 25 and up.')).toEqual(result);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns all six original industry splits and supports direct industry lookups', async () => {
    expect(await ask(placementComparison)).toMatchObject({ kind: 'placements', rows });
    for (const row of rows) {
      expect(await ask(`What share of workforce program placements in ${row.industry} were full time?`))
        .toMatchObject({ kind: 'placements', rows: [row] });
    }
  });

  it.each([
    'How many retail job placements were full time?',
    'What percentage of full-time job placements were in retail?',
    'What share of workforce program retail placements were full time in 2025?',
    'What share of retail placements were full time in Brooklyn?',
    'What share of retail placements were full time at 360 Adams St, Brooklyn?',
    'What share of Workforce1 retail placements were full time?',
    'What share of retail placements for clients under 25 were full time?',
    'What share of retail placements for clients age 25 to 54 were full time?',
    'What share of construction placements were full time?',
  ])('leaves unsupported figures unavailable for %s', async question => {
    const request = parseWorkforcePlacementQuestion(question);
    expect(await lookupWorkforcePlacement(request)).toMatchObject({ kind: 'placements-unavailable' });
  });

  it('keeps job training referral separate from the historical placement result', async () => {
    expect(await ask('Where can I find free retail job training through Workforce1?')).toMatchObject({ kind: 'workforce' });
  });
});
