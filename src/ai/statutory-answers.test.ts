import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { planAnswer } from './answer-plan';
import { statutoryAnswer } from './statutory-answers';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const snow = passages.filter(p => p.citation === '§ 16-123' && p.corpusId === 'admin_code');
const window = passages.filter(p => p.citation === '§ 27-2043.1' && p.corpusId === 'admin_code');
const parks = passages.filter(p => p.corpusId === 'rules' && p.titleNumber === '56' && ['§ 1-04', '§ 1-05'].includes(p.citation));
const heat = passages.filter(p => p.corpusId === 'admin_code' && p.citation === '§ 27-2029');
const snowQuestion = 'How soon after a snowstorm do I have to shovel the sidewalk outside my building?';
const windowQuestion = 'I have no children. Does my landlord have to put in window guards if I ask in writing?';
const parkQuestion = 'What are the off-leash hours for dogs in designated NYC parks?';
const heatQuestion = 'It is midnight and 57°F outside in January. Can my apartment be 60°F if the building has central heat?';

describe('source-backed rule summaries', () => {
  it('cites the snow deadline, overnight pause, and statutory exceptions', () => {
    const result = statutoryAnswer(snowQuestion, snow);
    expect(result?.status).toBe('answered');
    if (result?.status !== 'answered') return;
    expect(result.claims.map(c => snow.find(p => p.id === c.sourceId)?.subdivision)).toEqual(['(a)', '(a)', '(b)']);
    expect(result.claims[0].text).toContain('4 hours');
    expect(result.claims[0].text).toContain('9 p.m. to 7 a.m.');
    expect(result.claims[1].text).toContain('500 feet');
    expect(result.claims[2].text).toContain('damage the pavement');
    for (const { sourceId, quote } of result.claims) expect(snow.find(p => p.id === sourceId)?.text).toContain(quote);
  });

  it('recognizes the duty to honor a written request and cites the escape and exit exceptions', () => {
    const result = statutoryAnswer(windowQuestion, window);
    expect(result?.status).toBe('answered');
    if (result?.status !== 'answered') return;
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0].text).toMatch(/must install.*writing.*no children.*fire escape.*required exit/);
    expect(window.find(p => p.id === result.claims[0].sourceId)?.subdivision).toBe('(d)');
  });

  it('abstains when the controlling rule, exception, or jurisdiction is outside the evidence', () => {
    expect(statutoryAnswer(snowQuestion, passages.filter(p => p.citation === '§ 28-105.8.1'))).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer(snowQuestion, snow.filter(p => p.subdivision !== '(b)'))).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer(windowQuestion, window.filter(p => p.subdivision !== '(d)'))).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer('When do I have to clear snow off the sidewalk in Newark?', snow)).toEqual({ status: 'insufficient' });
    expect(planAnswer('Can I claim a federal income credit?', passages.slice(0, 10))).toEqual({ kind: 'abstain' });
    expect(planAnswer('Can I fish off a public bridge in Austin, Texas, if there is no sign?', parks)).toEqual({ kind: 'abstain' });
    expect(planAnswer('When can my dog run off leash in Brooklyn, New York parks?', parks)?.kind).toBe('direct');
    expect(planAnswer('Is alternate-side parking suspended tomorrow morning where I live?', passages.slice(0, 10))).toEqual({ kind: 'abstain' });
    expect(planAnswer('Which train gets me to the airport fastest right now?', passages.slice(0, 10))).toEqual({ kind: 'abstain' });
    expect(planAnswer('What does NYC Charter § 99999 require?', passages.slice(0, 10))).toMatchObject({ kind: 'abstain' });
    expect(planAnswer('Under 56 RCNY § 1-04(z)(9), when can I let my dog off leash in NYC parks?', parks)).toMatchObject({ kind: 'abstain' });
    expect(planAnswer('Under 56 RCNY § 1-04(i)(3), when can I let my dog off leash in NYC parks?', parks)).toMatchObject({ kind: 'direct' });
    expect(planAnswer('Do 56 RCNY § 1-04(i)(3) and NYC Charter § 1-04 both apply to my dog?', parks)).toMatchObject({ kind: 'abstain' });
  });

  it('keeps shed renewal penalties separate from permit length and preserves park idling conditions', () => {
    const renewal = statutoryAnswer('Can the owner be fined if work stops after renewing a sidewalk shed permit?', passages);
    expect(renewal?.status === 'answered' && renewal.claims[0].text).toMatch(/second renewal.*work.*inactive/);
    const term = statutoryAnswer('How long can a sidewalk shed stay up?', passages);
    expect(term?.status === 'answered' && term.claims[0].text).toMatch(/permit lasts 90 days.*renewal/);
    const idling = statutoryAnswer('How long can I idle my car inside a NYC park if I am outside a parking lot?', passages);
    expect(idling?.status === 'answered' && idling.claims[0].text).toMatch(/parked, standing or stopped.*one minute/);
    expect(idling?.status === 'answered' && idling.claims[1].text).toContain('Parking lots');
  });

  it.each([
    parkQuestion,
    'When are dogs allowed off leash in NYC parks?',
    'When can I take my dog off the leash in the park?',
    'What time can my dog go leash-free at a city park?',
    'Can I let my dog run without a leash in NYC parks?',
  ])('cites both windows and the restrictions for "%s"', question => {
    const result = planAnswer(question, parks);
    expect(result?.kind).toBe('direct');
    if (result?.kind !== 'direct' || result.answer.status !== 'answered') throw new Error('Expected a rule summary');
    const [claim] = result.answer.claims;
    expect(claim.text).toMatch(/^In designated NYC park areas, dogs may go off leash from opening until 9 a\.m\. and from 9 p\.m\. until closing/);
    expect(claim.text).toMatch(/unless.*licensed.*tag.*rabies.*owner’s control/);
    const source = parks.find(passage => passage.id === claim.sourceId);
    expect(source).toMatchObject({ citation: '§ 1-04', titleNumber: '56', subdivision: '(i)(3)' });
    expect(source?.text).toContain(claim.quote);
  });

  it.each([
    [heatQuestion, '60°F indoors is below the 62°F overnight minimum'],
    ['My NYC apartment is 60 degrees at 2 am in January. Is that allowed?', '60°F indoors is below the 62°F overnight minimum'],
    ['It’s 60°F inside my apartment at midnight and 58°F outdoors. Is that legal?', '60°F indoors is below the 62°F overnight minimum'],
    ['At 3 a.m. in December my apartment is 63°F. Does that meet the city rule?', '63°F indoors meets the 62°F overnight minimum'],
    ['In winter, what minimum temperature must my apartment have at night?', 'At least 62°F indoors overnight'],
    ['Does the landlord still have to heat my apartment overnight if it’s 57°F outside?', 'At least 62°F indoors overnight'],
    ['It’s 57°F out overnight. Does my apartment still need heat?', 'At least 62°F indoors overnight'],
  ])('answers "%s" directly from the overnight clause', (question, lead) => {
    const result = planAnswer(question, heat);
    expect(result?.kind).toBe('direct');
    if (result?.kind !== 'direct' || result.answer.status !== 'answered') throw new Error('Expected a rule summary');
    const [claim] = result.answer.claims;
    expect(claim.text.startsWith(lead)).toBe(true);
    expect(claim.text).toMatch(/10 p\.m\. to 6 a\.m\..*October 1 through May 31.*where central heat is required.*regardless of the outdoor temperature/);
    const source = heat.find(passage => passage.id === claim.sourceId);
    expect(source?.citation).toBe('§ 27-2029');
    expect(source?.text).toContain(claim.quote);
  });

  it('keeps a summer apartment reading outside the heat-season rule', () => {
    const result = statutoryAnswer('My apartment is 60°F at midnight in July. Does the winter rule apply?', heat);
    expect(result?.status === 'answered' && result.claims[0].text).toContain('July falls outside that period');
  });

  it.each([
    [54, 'this daytime rule calls for at least 68°F indoors'],
    [55, 'this daytime rule does not trigger the 68°F indoor minimum'],
    [56, 'this daytime rule does not trigger the 68°F indoor minimum'],
  ])('uses the daytime outdoor trigger at %s°F', (outside, expected) => {
    const question = `It is 2 p.m. in February and ${outside}°F outside. Does the apartment heating rule set a 68°F daytime minimum in those conditions?`;
    const result = planAnswer(question, heat);
    if (result?.kind !== 'direct' || result.answer.status !== 'answered') throw new Error('Expected a daytime rule summary');
    const [claim] = result.answer.claims;
    expect(claim.text).toContain(expected);
    expect(claim.text).toMatch(/6 a\.m\. to 10 p\.m\..*October 1 through May 31.*central heat is required.*below 55°F outside/);
    expect(heat.find(({ id }) => id === claim.sourceId)?.text).toContain(claim.quote);
  });

  it('withholds these summaries when the correct authority or qualifying conditions are missing', () => {
    const noParkClause = parks.filter(passage => passage.subdivision !== '(i)(3)');
    const wrongParkTitle = parks.map(passage => ({ ...passage, titleNumber: '24' }));
    const incompleteHeat = heat.map(passage => ({ ...passage, text: passage.text.split(' and (2)')[0] }));
    for (const pool of [noParkClause, wrongParkTitle]) expect(statutoryAnswer(parkQuestion, pool)).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer(heatQuestion, incompleteHeat)).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer('When can I let my dog off leash in a Newark park?', parks)).toEqual({ status: 'insufficient' });
    for (const question of ['Which parks allow dogs off leash?', 'What time can my dog go off leash in a dog run?', 'How cold can the hot water in my apartment get overnight?']) {
      expect(statutoryAnswer(question, [...parks, ...heat])).toBeUndefined();
    }
  });
});
