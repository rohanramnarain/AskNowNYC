import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { lookupNeighborhoodData } from './data';
import { parseNeighborhoodDataQuestion } from './query';
import { lookupSchoolFunding, parseSchoolFundingQuestion, schoolFundingExample, suggestFundingSchools } from './school-funding';

const bytes = readFileSync(new URL('./school-funding-2024-25.json.gz', import.meta.url));
const fetchSnapshot = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(bytes)));
const pacific = { label: '314 Pacific St, Brooklyn 11201', point: [-73.9886, 40.6873] as [number, number] };

beforeAll(() => vi.stubGlobal('fetch', fetchSnapshot));
afterAll(() => vi.unstubAllGlobals());

describe('NYC public school funding', () => {
  it('routes the sample through the composer and returns the workbook value', async () => {
    expect(resolveCapability(schoolFundingExample, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'neighborhood_data.lookup' },
    });
    const parsed = parseNeighborhoodDataQuestion(schoolFundingExample);
    expect(parsed.kind).toBe('ready');
    if (parsed.kind !== 'ready') throw new Error('Expected a school lookup');
    const answer = await lookupNeighborhoodData(parsed.parameters);
    expect(answer).toMatchObject({ kind: 'school-funding', school: {
      dbn: '15K261', allocationCents: 666231754, point: [-73.988667, 40.687218],
    } });
    if (answer.kind !== 'school-funding') throw new Error('Expected the P.S. 261 answer');
    expect(await lookupSchoolFunding(parseSchoolFundingQuestion(answer.replay))).toEqual(answer);
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(fetchSnapshot.mock.calls[0][0]).toMatch(/\/school-funding-2024-25\.json[^?]*\.gz|\/school-funding-2024-25\.json\.gz/);
  });

  it('suggests real schools for a partial name, school number, or code', async () => {
    for (const draft of ['School funding for Zipporiah Mil', 'P.S. 261', 'K26', '15K261']) {
      expect(await suggestFundingSchools(draft)).toContainEqual(expect.objectContaining({ dbn: '15K261' }));
    }
  });

  it('returns borough-distinct choices for a school number and honors the borough hint', async () => {
    const result = await lookupSchoolFunding(parseSchoolFundingQuestion('School funding for P.S. 007'));
    expect(result).toMatchObject({ kind: 'school-funding-choices', schools: expect.arrayContaining([
      expect.objectContaining({ dbn: '19K007' }), expect.objectContaining({ dbn: '24Q007' }),
    ]) });
    expect(await lookupSchoolFunding(parseSchoolFundingQuestion('School funding for P.S. 261 in Brooklyn')))
      .toMatchObject({ kind: 'school-funding', school: { dbn: '15K261' } });
  });

  it('finds the school near the on-device address and preserves schools that share a building', async () => {
    const query = parseSchoolFundingQuestion('Show school funding near 314 Pacific St, Brooklyn, NY 11201 in 2024–25', pacific);
    expect(await lookupSchoolFunding(query)).toMatchObject({
      kind: 'school-funding-nearby', matches: expect.arrayContaining([expect.objectContaining({ school: expect.objectContaining({ dbn: '15K261' }) })]),
    });
    const manhattan = await lookupSchoolFunding(parseSchoolFundingQuestion('School funding near my address', {
      point: [-73.984192, 40.724903], label: 'East Village',
    }));
    expect(manhattan).toMatchObject({
      kind: 'school-funding-nearby', matches: expect.arrayContaining([
        expect.objectContaining({ school: expect.objectContaining({ dbn: '01M063', building: 'M063' }) }),
        expect.objectContaining({ school: expect.objectContaining({ dbn: '01M363', building: 'M063' }) }),
      ]),
    });
  });

  it('returns distinct unavailable states for missing figures, unsupported years and unresolved addresses', async () => {
    expect(await lookupSchoolFunding(parseSchoolFundingQuestion('School funding for 97K369')))
      .toMatchObject({ kind: 'school-funding', school: { allocationCents: null, point: null } });
    for (const question of ['School funding for 15K261 in 2023–24', 'Show school funding near 314 Pacific St', 'School funding for 15K261 this year']) {
      expect(parseSchoolFundingQuestion(question)).toMatchObject({ scope: 'unavailable' });
    }
  });
});
