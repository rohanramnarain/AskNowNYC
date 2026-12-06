import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { reviewedPublicSpace, reviewedPublicSpaceSourceId } from './reviewed-public-space';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const busStop = passages.find(({ id }) => id === 'rules-0-0-0-63770-15')!;
const hydrant = passages.find(({ id }) => id === 'rules-0-0-0-63770-23')!;
const glass = passages.find(({ id }) => id === 'rules-0-0-0-87750-7')!;

it('asks whether a quick pickup would block a bus, then resolves the cited condition', () => {
  const question = 'Can I pick up my sister in my car at an officially posted bus stop? She will be ready.';
  expect(reviewedPublicSpaceSourceId(question)).toBe(busStop.id);
  expect(reviewedPublicSpace(question, [])).toEqual({ status: 'insufficient' });
  const first = reviewedPublicSpace(question, [busStop]);
  expect(first).toMatchObject({ status: 'clarify', condition: {
    sourceId: busStop.id, question: 'Would pulling into the stop interfere with a bus about to enter or leave?',
  } });
  if (first?.status !== 'clarify') throw new Error('Expected the bus obstruction clarification');
  expect(busStop.text).toContain(first.condition.quote);
  expect(first.condition.quote).toContain(first.condition.condition);

  for (const detail of ['Yes.', 'An MTA bus is approaching and would not be able to pull in if I stopped there.']) {
    expect(reviewedPublicSpace(`${question}\n${detail}`, [busStop])).toMatchObject({ status: 'answered', claims: [{
      text: expect.stringMatching(/^No\..*about to enter or leave/), sourceId: busStop.id, quote: first.condition.quote,
    }] });
  }
  expect(reviewedPublicSpace(`${question}\nNo.`, [busStop])).toMatchObject({ status: 'answered', claims: [{
    text: expect.stringMatching(/temporarily.*only if/), sourceId: busStop.id, quote: first.condition.quote,
  }] });
  expect(reviewedPublicSpace(`${question}\nThere might be a bus approaching.`, [busStop])).toEqual({ status: 'insufficient' });
});

it('uses a stated clear stop for an immediate drop-off without permitting waiting or accepting conflicts', () => {
  const question = 'Can I pull my car into a posted city bus stop to drop off my passenger right away?';
  const clear = 'No bus is about to enter or leave.';
  expect(reviewedPublicSpace(`${question} ${clear}`, [busStop])).toMatchObject({ status: 'answered', claims: [{
    sourceId: busStop.id, text: expect.stringMatching(/^Yes,.*only if.*does not allow parking or waiting/),
  }] });
  expect(reviewedPublicSpace(`${question} ${clear} A bus is about to enter the stop.`, [busStop])).toMatchObject({ status: 'clarify' });
  expect(reviewedPublicSpace(`${question}\n${clear} A city bus would not be able to pull in.`, [busStop])).toEqual({ status: 'insufficient' });
  const waiting = 'Can I pull my car into a posted city bus stop to pick up someone and wait there until they arrive?';
  expect(reviewedPublicSpace(`${waiting} ${clear}`, [busStop])).toMatchObject({ status: 'answered', claims: [{
    sourceId: busStop.id, text: expect.stringMatching(/^At an officially posted bus stop.*does not allow parking or waiting/),
  }] });
});

it('keeps the hydrant restriction scoped to the daylight exception and verified facts', () => {
  const question = 'Can I stop my car nine feet from a fire hydrant if I stay in my driver’s seat? There is no sign or meter allowing it.';
  const first = reviewedPublicSpace(question, [hydrant]);
  expect(first).toMatchObject({ status: 'clarify', condition: {
    sourceId: hydrant.id, question: 'Would you stop between sunrise and sunset?',
  } });
  if (first?.status !== 'clarify') throw new Error('Expected the daylight clarification');
  expect(hydrant.text).toContain(first.condition.quote);
  expect(reviewedPublicSpace(`${question}\nIt’s after sunset. I’ll stay in the car.`, [hydrant])).toMatchObject({
    status: 'answered', claims: [{ text: expect.stringMatching(/^No\..*within 15 feet.*unless a sign or parking meter/),
      sourceId: hydrant.id, quote: first.condition.quote }],
  });
  expect(reviewedPublicSpace(`${question}\nIt is between sunrise and sunset.`, [hydrant])).toMatchObject({
    status: 'answered', claims: [{ text: expect.stringMatching(/if standing is otherwise permitted.*start the car when fire apparatus approaches.*move at once/),
      sourceId: hydrant.id }],
  });
  expect(reviewedPublicSpace(`${question}\nIt is not after sunset.`, [hydrant])).toEqual({ status: 'insufficient' });
  expect(reviewedPublicSpace(question, [{ ...hydrant, titleNumber: '56' }])).toEqual({ status: 'insufficient' });
  expect(reviewedPublicSpace(question, [{ ...hydrant, text: hydrant.text.split('and starts the motor')[0] }])).toEqual({ status: 'insufficient' });
  expect(reviewedPublicSpace('Can I stop my car 25 feet from a fire hydrant? It is after sunset.', [hydrant])).toMatchObject({
    status: 'answered', claims: [{ text: expect.stringMatching(/^After sunset and before sunrise/) }],
  });
});

it('cites the park glass exception for infant care, without extending it to other uses', () => {
  const question = 'Can I bring my infant’s glass formula bottle to the park for a feeding?';
  const result = reviewedPublicSpace(question, [glass]);
  expect(result).toMatchObject({ status: 'answered', claims: [{
    sourceId: glass.id, text: expect.stringMatching(/^Yes, if.*infant care and feeding/),
  }] });
  if (result?.status !== 'answered') throw new Error('Expected the infant-care exception');
  expect(glass.text).toContain(result.claims[0].quote);
  expect(reviewedPublicSpace('Can I bring a glass bottle of wine to the park?', [glass])).toBeUndefined();
  expect(reviewedPublicSpace(question, [])).toEqual({ status: 'insufficient' });
});
