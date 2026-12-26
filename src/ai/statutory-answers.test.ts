import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { passageCitationSubdivision } from '../search/passage-citation';
import { planAnswer } from './answer-plan';
import { statutoryAnswer } from './statutory-answers';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const snow = passages.filter(p => p.citation === '§ 16-123' && p.corpusId === 'admin_code');
const window = passages.filter(p => p.citation === '§ 27-2043.1' && p.corpusId === 'admin_code');
const parks = passages.filter(p => p.corpusId === 'rules' && p.titleNumber === '56' && ['§ 1-04', '§ 1-05'].includes(p.citation));
const heat = passages.filter(p => p.corpusId === 'admin_code' && p.citation === '§ 27-2029');
const driveway = passages.filter(p => p.corpusId === 'admin_code' && p.citation === '§ 19-169');
const parkingFacility = passages.filter(p => p.corpusId === 'admin_code' && p.citation === '§ 19-169.1');
const snowQuestion = 'How soon after a snowstorm do I have to shovel the sidewalk outside my building?';
const windowQuestion = 'I have no children. Does my landlord have to put in window guards if I ask in writing?';
const parkQuestion = 'What are the off-leash hours for dogs in designated NYC parks?';
const heatQuestion = 'It is midnight and 57°F outside in January. Can my apartment be 60°F if the building has central heat?';
const drivewayQuestion = 'An unoccupied car is blocking the entrance to the private driveway at the two-family home I own. Can a licensed towing company remove it if I sign the authorization?';

describe('source-backed rule summaries', () => {
  it('answers the winter heat benchmark with both time windows and the outdoor trigger', () => {
    const question = 'How warm does my landlord have to keep my apartment in winter?';
    const outcome = statutoryAnswer(question, heat);
    expect(outcome?.status === 'answered' && outcome.claims[0].text).toMatch(/October 1 through May 31.*68°F from 6 a\.m\. to 10 p\.m\..*below 55°F.*62°F from 10 p\.m\. to 6 a\.m\./);
    expect(statutoryAnswer(question, [])).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer('How soon do I have to shovel my sidewalk after it snows?', snow)?.status).toBe('answered');
  });

  it.each([
    ['Must a bookstore accept a fifty-dollar bill at the cash register?', 'can refuse a $50 bill'],
    ['Can a food store refuse a $20 bill at checkout?', 'falls outside the denomination exception'],
  ])('checks the bill against the denomination exception for %s', (question, expected) => {
    const cash = passages.filter(passage => passage.citation === '§ 20-840');
    const result = statutoryAnswer(question, cash);
    if (result?.status !== 'answered') throw new Error('Expected the cash-denomination rule');
    expect(result.claims[0].text).toContain(expected);
    expect(cash.find(passage => passage.id === result.claims[0].sourceId)?.subdivision).toBe('(b)');
    expect(statutoryAnswer(question, cash.filter(passage => passage.subdivision !== '(b)'))).toEqual({ status: 'insufficient' });
  });

  it('keeps public drinking at a permitted event separate from a blanket permission', () => {
    const drinking = passages.filter(passage => passage.citation === '§ 10-125');
    const known = 'Can I drink beer at a permitted block party on a public street?';
    const uncertain = 'Can I drink beer at this block party if the organizers got a permit for it?';
    const direct = statutoryAnswer(known, drinking);
    const conditional = statutoryAnswer(uncertain, drinking);
    expect(direct?.status === 'answered' && direct.claims[0].text).toMatch(/prohibition does not apply.*with a permit.*conditions of the permit/);
    expect(conditional?.status === 'answered' && conditional.claims[0].text).toMatch(/generally prohibits.*exception.*if a permit was obtained/);
    expect(statutoryAnswer('Can I sell beer at a permitted block party?', drinking)).toBeUndefined();
    expect(statutoryAnswer(known, drinking.filter(passage => passage.subdivision !== '(b)'))).toEqual({ status: 'insufficient' });
  });

  it('takes the detector replacement deadline from the notice clause and cites the precise paragraph', () => {
    const detectors = passages.filter(passage => passage.citation === '§ 27-2045');
    const question = 'How soon must my landlord replace a defective carbon monoxide alarm in my Class A apartment?';
    const result = statutoryAnswer(question, detectors);
    if (result?.status !== 'answered') throw new Error('Expected the defective detector rule');
    const [claim] = result.claims;
    expect(claim.text).toMatch(/30 calendar days from receiving written notice.*manufacturing defect.*within one year.*occupant wasn’t at fault/);
    const source = detectors.find(passage => passage.id === claim.sourceId)!;
    expect(passageCitationSubdivision(source)).toBe('(b)');
    expect(passageCitationSubdivision(source, claim.quote)).toBe('(b)(4)');
    expect(passageCitationSubdivision(source, source.text)).toBe('(b)');
    expect(statutoryAnswer(question.replace('Class A', 'Class B'), detectors)).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer(question, [source])).toEqual({ status: 'insufficient' });
  });

  it('gives the private-driveway notice requirement before the separate signed authorization rule', () => {
    const result = statutoryAnswer(drivewayQuestion, [...parkingFacility, ...driveway]);
    if (result?.status !== 'answered') throw new Error('Expected a covered driveway rule');
    expect(result.claims.map(claim => driveway.find(p => p.id === claim.sourceId)?.subdivision)).toEqual(['(a)', '(c)']);
    expect(result.claims[0].text).toMatch(/authorized to issue parking violations must issue and attach a notice.*parked in front of a private driveway.*blocks entry or exit.*owner or lessee.*two or fewer dwelling units.*licensed tow operator/);
    expect(result.claims[1].text).toMatch(/signed written authorization.*vehicle must be unoccupied/i);
    for (const { sourceId, quote } of result.claims) expect(driveway.find(p => p.id === sourceId)?.text).toContain(quote);
  });

  it.each([
    'No person authorized to issue parking violations has issued or attached a notice.',
    'No parking ticket was issued.',
    'The parking violation notice was not attached.',
  ])('gives a scoped no when the notice condition failed, as in %s', detail => {
    const ruling = planAnswer(`${detail} ${drivewayQuestion}`, driveway.filter(p => p.subdivision === '(a)'));
    expect(ruling).toMatchObject({
      kind: 'direct',
      answer: {
        status: 'answered',
        claims: [{
          sourceId: driveway.find(p => p.subdivision === '(a)')!.id,
          text: expect.stringMatching(/^No under NYC’s private-driveway towing rule if no authorized person issued and attached a parking violation notice/),
        }],
      },
    });
  });

  it('withholds the driveway rule when the governing clause is unavailable or the location is different', () => {
    expect(statutoryAnswer(drivewayQuestion, [...parkingFacility, ...driveway.filter(p => p.subdivision !== '(a)')]))
      .toEqual({ status: 'insufficient' });
    const notAffixed = driveway.map(p => ({ ...p, text: p.text.replace('and affixed it', 'or affixed it') }));
    expect(statutoryAnswer(drivewayQuestion, notAffixed)).toEqual({ status: 'insufficient' });
    expect(statutoryAnswer('Can I tow an unattended car blocking the private driveway to a paid parking garage?', driveway)).toBeUndefined();
    expect(statutoryAnswer('Can I tow a car at my building’s parking facility before a notice is attached?', driveway)).toBeUndefined();
    expect(statutoryAnswer('Can I tow a car parked outside my private driveway if it isn’t blocking the exit?', driveway)).toBeUndefined();
  });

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
    const [claim, exclusions] = result.answer.claims;
    expect(claim.text).toMatch(/^In designated NYC park areas, dogs may go off leash from opening until 9 a\.m\. and from 9 p\.m\. until closing/);
    expect(claim.text).toMatch(/unless.*licensed.*tag.*rabies.*owner’s control/);
    const source = parks.find(passage => passage.id === claim.sourceId);
    expect(source).toMatchObject({ citation: '§ 1-04', titleNumber: '56', subdivision: '(i)(3)' });
    expect(source?.text).toContain(claim.quote);
    expect(exclusions.text).toMatch(/playgrounds.*Parks Commissioner’s permission/);
    expect(source?.text).toContain(exclusions.quote);
  });

  it('applies the dog-specific rule and leads with any named park exclusion', () => {
    const cat = statutoryAnswer('What hours can I let my cat off leash in NYC parks?', parks);
    expect(cat).toEqual({ status: 'insufficient' });
    const playground = statutoryAnswer('Can I let my dog off leash in the playground at a NYC park at 8 a.m.?', parks);
    expect(playground?.status).toBe('answered');
    if (playground?.status !== 'answered') return;
    expect(playground.claims).toHaveLength(1);
    const [claim] = playground.claims;
    expect(claim.text).toContain('do not let dogs enter playgrounds');
    expect(claim.quote).toContain('shall not at any time enter any playground');
    expect(parks.find(({ id }) => id === claim.sourceId)).toMatchObject({ citation: '§ 1-04', titleNumber: '56', subdivision: '(i)(3)' });
  });

  it.each([
    [heatQuestion, '60°F indoors is below the 62°F overnight minimum'],
    ['My NYC apartment is 60 degrees at 2 am in January. Is that allowed?', '60°F indoors is below the 62°F overnight minimum'],
    ['It’s 60°F inside my apartment at midnight and 58°F outdoors. Is that legal?', 'If it’s during heat season and central heat is required, 60°F indoors is below the 62°F overnight minimum'],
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

  it.each([
    'My apartment is 60°F at midnight in July. Does the winter rule apply?',
    'The apartment is 60°F at midnight on July 5. Is that lawful?',
    'July 5 at midnight, my apartment was 60°F. Was that enough?',
  ])('keeps summer readings outside the heat-season rule in "%s"', question => {
    const result = statutoryAnswer(question, heat);
    expect(result?.status === 'answered' && result.claims[0].text).toMatch(/^July falls outside NYC’s heat season/);
  });

  it('uses the legal time window over colloquial nighttime in a temperature question', () => {
    const result = statutoryAnswer('My apartment was 60°F last night at 9 p.m. in January. It was 50°F outside. Was that warm enough?', heat);
    expect(result?.status === 'answered' && result.claims[0].text).toMatch(/At 50°F outside, 60°F indoors is below the 68°F daytime minimum/);
  });

  it.each([
    'Do I have to put window guards on my one-family home?',
    'Can I require a window guard in writing for a two-unit building?',
  ])('does not apply a multiple-dwelling window-guard rule to "%s"', question => {
    expect(statutoryAnswer(question, window)).toEqual({ status: 'insufficient' });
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

  it.each([
    ["It's 52 outside. What temperature does the landlord have to maintain inside my apartment at noon?", /At 52°F outside.*at least 68°F indoors/],
    ['At noon, it’s 55 outside. What is the apartment heating minimum?', /At 55°F outside.*does not trigger/],
    ['At noon in February my apartment number is 52. What heat is required?', /The daytime minimum is 68°F indoors when/],
    ['In August at noon, it was 52 outside. How warm does my apartment have to be?', /August falls outside heat season/],
    ['It is 18°C outside. At noon, what is the apartment heating rule?', /The daytime minimum is 68°F indoors when/],
    ["Is my landlord required to keep the apartment at 68°F this afternoon if it's 47°F outside in February?",
      /^At 47°F outside, this daytime rule calls for at least 68°F indoors/],
    ['At 2 p.m. in January my apartment is 65°F indoors and it is 45°F outside. Is that warm enough?',
      /^At 45°F outside, 65°F indoors is below the 68°F daytime minimum if central heat is required/],
    ['This afternoon in February it is 47°F outside and 68°F inside my apartment. Does this meet the heating rule?',
      /^At 47°F outside, 68°F indoors meets the 68°F daytime minimum if central heat is required/],
    ['At 2 p.m. in January my apartment is 65°F indoors and it is 55°F outside. Is that warm enough?',
      /^At 55°F outside, this daytime rule does not trigger the 68°F indoor minimum/],
  ])('preserves the threshold and conditions in "%s"', (question, expected) => {
    const result = statutoryAnswer(question, heat);
    expect(result?.status === 'answered' && result.claims[0].text).toMatch(expected);
  });

  it('compares both November measurements and cites the actual heating clause', () => {
    const question = 'At 1 p.m. in November, my apartment is 66°F and it is 50°F outside. Does that meet the heating rule?';
    const result = statutoryAnswer(question, heat);
    if (result?.status !== 'answered') throw new Error('Expected a supported heating rule');
    const [claim] = result.claims;
    expect(claim.text).toMatch(/^At 50°F outside, 66°F indoors is below the 68°F daytime minimum if central heat is required/);
    const passage = heat.find(({ id }) => id === claim.sourceId)!;
    expect(passage.text).toContain(claim.quote);
    expect(passageCitationSubdivision(passage, claim.quote)).toBe('(a)');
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
