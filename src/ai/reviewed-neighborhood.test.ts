import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { passageCitationSubdivision } from '../search/passage-citation';
import { reviewedNeighborhood } from './reviewed-neighborhood';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const corpus: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));

it('checks the room surface before applying the mold threshold and excludes the common-area rule', () => {
  const passages = corpus.filter(passage => passage.citation === '§ 27-2017.3');
  const question = 'Is 18 square feet of visible mold in my NYC apartment in a multiple dwelling a hazardous violation?';
  const initial = reviewedNeighborhood(question, passages);
  expect(initial).toMatchObject({ status: 'clarify', condition: { question: 'What surface is the visible mold on?' } });
  expect(reviewedNeighborhood(question + '\nAll of the mold is on tile.', passages)).toMatchObject({
    status: 'answered', claims: [{ text: expect.stringContaining('does not apply when all of the mold is on tile or grout') }],
  });
  expect(reviewedNeighborhood(question + '\nMaybe tile, plus some walls.', passages)).toEqual({ status: 'insufficient' });
  expect(reviewedNeighborhood(question, passages.filter(passage => passage.subdivision === '(b)'))).toEqual({ status: 'insufficient' });
  const immediate = reviewedNeighborhood('The visible mold is all on a painted wall inside my NYC apartment in a multiple dwelling. Is 30 square feet in one room a violation?', passages);
  if (immediate?.status !== 'answered') throw new Error('Expected the immediately hazardous classification');
  const claim = immediate.claims[0];
  expect(claim.text).toMatch(/30 square feet or more.*immediately hazardous/);
  expect(passageCitationSubdivision(passages.find(passage => passage.id === claim.sourceId)!, claim.quote)).toBe('(a)(4)');
});

it('keeps the strict lawn-care distance and inclusive animal-noise duration distinct', () => {
  const question = 'Can the Parks Department use lawn equipment at 7:30 a.m. on a weekday?';
  const lawn = corpus.filter(passage => passage.citation === '§ 24-242');
  const noise = corpus.filter(passage => passage.citation === '§ 24-235');
  expect(reviewedNeighborhood(question + '\nThe site is 300 feet in a straight line from the nearest lawfully occupied residential building.', lawn))
    .toMatchObject({ status: 'answered', claims: [{ text: expect.stringMatching(/^That distance does not qualify/) }] });
  expect(reviewedNeighborhood(question + '\nThe site is 301 feet in a straight line from the nearest lawfully occupied residential building.', lawn))
    .toMatchObject({ status: 'answered', claims: [{ text: expect.stringMatching(/^That distance meets/) }] });
  expect(reviewedNeighborhood('Can the animal-noise threshold apply if I plainly hear my neighbor’s dog inside my apartment at 11 p.m.?\nFive continuous minutes.', noise))
    .toMatchObject({ status: 'answered', claims: [{ text: expect.stringMatching(/^That duration meets/) }] });
  expect(reviewedNeighborhood('My dog barked for six continuous minutes starting at 9:15 p.m. last night. I could plainly hear it inside my apartment. Does this reach the animal-noise threshold?', noise))
    .toMatchObject({ status: 'answered', claims: [{ text: expect.stringMatching(/^That duration falls below.*at least 10 continuous minutes/) }] });
  expect(reviewedNeighborhood('My dog barked for six continuous minutes starting at 9:58 p.m. last night. I could plainly hear it inside my apartment. Does this reach the animal-noise threshold?', noise))
    .toEqual({ status: 'insufficient' });
});
