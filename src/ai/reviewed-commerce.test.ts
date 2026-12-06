import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { reviewedCommerce } from './reviewed-commerce';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const authorities = passages.filter(passage => ['§ 20-709', '§ 20-916', '§ 19-160.2', '§ 20-708.1', '§ 20-113'].includes(passage.citation));
const unitPricing = 'My grocery sold $180,000 last tax year. It is in a commonly controlled group. Can we skip unit prices on merchandise covered by the city’s rules?';
const groceryLeave = 'I’m covered by a collective bargaining agreement at a grocery store in Brooklyn. Does that make me exempt from paid sick leave?';
const cafe = 'A community board recommended approval of my sidewalk café with substantial changes. Does the department need to hold another public hearing?';
const price = 'The same bag of rice at a large covered NYC grocery store costs $9 on its package, $8 on the shelf and $7 in its current ad. Can they charge the $9 at checkout?';
const nameChange = 'Do I have to get approval to change my trade name if I already told the commissioner about my chapter two license?';

function expectAnswer(question: string, citation: string, text: RegExp) {
  const result = reviewedCommerce(question, authorities);
  if (result?.status !== 'answered') throw new Error(`Expected a supported answer to ${question}`);
  expect(result.claims).toHaveLength(1);
  const [claim] = result.claims;
  const passage = authorities.find(passage => passage.id === claim.sourceId);
  expect(claim.text).toMatch(text);
  expect(passage?.citation).toBe(citation);
  expect(passage?.text).toContain(claim.quote);
}

function expectCondition(question: string, citation: string, prompt: RegExp) {
  const result = reviewedCommerce(question, authorities);
  if (result?.status !== 'clarify') throw new Error(`Expected a supported clarification to ${question}`);
  const passage = authorities.find(passage => passage.id === result.condition.sourceId);
  expect(passage?.citation).toBe(citation);
  expect(passage?.text).toContain(result.condition.quote);
  expect(result.condition.quote).toContain(result.condition.condition);
  expect(result.condition.question).toMatch(prompt);
}

describe('reviewed local commerce answers', () => {
  it('asks for group sales and treats the unit-pricing cutoff as inclusive', () => {
    expectCondition(unitPricing, '§ 20-709', /combined gross sales of \$250,000 or more.*previous tax year/);
    expectAnswer(`${unitPricing}\nThe group’s annual gross sales last tax year were exactly $250,000.`, '§ 20-709', /^No\..*point of display/);
    expectAnswer(`${unitPricing}\n$249,999.99`, '§ 20-709', /^Yes.*below \$250,000/);
    expectAnswer(`${unitPricing}\nYes.`, '§ 20-709', /^No\./);
    expect(reviewedCommerce(`${unitPricing}\nMaybe $250,000 or $200,000`, authorities)).toEqual({ status:'insufficient' });
  });

  it('asks about express waiver for grocery workers and preserves both branches', () => {
    expectCondition(groceryLeave, '§ 20-916', /expressly waive the city’s safe and sick time/);
    expectAnswer(`${groceryLeave}\nThe agreement does not expressly waive the city’s safe and sick time provisions.`, '§ 20-916', /^No\..*exception does not exclude you/);
    expectAnswer(`${groceryLeave}\nYes.`, '§ 20-916', /^Yes\..*valid collective bargaining agreement that expressly waives/);
    expect(reviewedCommerce(`${groceryLeave}\nI’m not sure.`, authorities)).toEqual({ status:'insufficient' });
  });

  it('distinguishes a sidewalk café hearing when the applicant accepts or rejects changes', () => {
    expectCondition(cafe, '§ 19-160.2', /agree to adopt the substantial changes/);
    expectAnswer(`${cafe}\nI decline to adopt the substantial changes or conditions the board recommended.`, '§ 19-160.2', /^Yes\..*did not agree to adopt/);
    expectAnswer(`${cafe}\nYes.`, '§ 19-160.2', /^No,.*still hold a hearing if/);
    expect(reviewedCommerce(`${cafe}\nI agree to some changes but reject others.`, authorities)).toEqual({ status:'insufficient' });
  });

  it('combines a corroborated price comparison with the retail price ceiling', () => {
    expectAnswer(price, '§ 20-708.1', /^No\..*\$7 is the lowest/);
    const decimals = price.replaceAll('$7', '$7.25');
    expectAnswer(decimals, '§ 20-708.1', /\$7\.25 is the lowest/);
  });

  it('separately requires advance notice and written approval of a licensed trade-name change', () => {
    expectAnswer(nameChange, '§ 20-113', /at least ten days’ notice.*written approval/);
  });

  it('withholds if the governing text is missing or its key threshold changes', () => {
    for (const q of [unitPricing, groceryLeave, cafe, price, nameChange]) expect(reviewedCommerce(q, [])).toEqual({ status:'insufficient' });
    const changed = authorities.map(passage => ({ ...passage, text:passage.text.replaceAll('($250,000)', '($300,000)') }));
    expect(reviewedCommerce(unitPricing, changed)).toEqual({ status:'insufficient' });
  });

  it('does not repurpose these rules for unrelated consumer or labor questions', () => {
    expect(reviewedCommerce('Can I ask a gas station for a refund for a shelf price I misread?', authorities)).toBeUndefined();
    expect(reviewedCommerce('I work at a hotel covered by a collective bargaining agreement. Do I get paid sick time?', authorities)).toBeUndefined();
    expect(reviewedCommerce('How many people can sit at a sidewalk café?', authorities)).toBeUndefined();
  });
});
