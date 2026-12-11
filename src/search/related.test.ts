import { expect, it } from 'vitest';
import { relatedSectionPassages } from './related';
import type { Passage } from './types';

function passage(id: string, text: string, sourceId = 'center-access'): Passage {
  return {
    id, sourceId, text, corpus: 'Rules of the City of New York', corpusId: 'rules',
    title: 'Access to centers', citation: '§ 100-1', titleNumber: '100',
    sourceUrl: 'https://codelibrary.amlegal.com/', versionDate: '2026-01-01',
  };
}

const lead = passage('lead', 'Access to facilities managed by the department.');
const definitions = passage('definitions', '(i) Public Access. The term “Public Access” means a patient may bring a mobility device. (ii) Restricted Access. The term “Restricted Access” means only approved visitors may enter.');
const filler = Array.from({ length: 12 }, (_, i) => passage(`filler-${i}`, 'The director shall notify the board.'));
const lexical = Array.from({ length: 4 }, (_, i) => passage(`lexical-${i}`,
  'A patient asking to bring a mobility device inside the center shall notify the director.'));
const strict = passage('strict', 'Unless staff authorize it, no person shall bring any device to a site categorized as restricted access.');
const categoryMention = passage('category-mention', 'A register notes whether a site is categorized as restricted access.');
const otherSection = passage('other-section',
  'A patient must never bring a mobility device inside a center categorized as restricted access.', 'unrelated-section');
const query = 'May this patient bring a mobility device inside the center?';

it('keeps the operative sibling branch beyond the lexical cap for a matching defined category', () => {
  const sections = [lead, definitions, ...filler, ...lexical, strict, categoryMention, otherSection];
  const hits = [{ passage: lead, score: 1 }];
  expect(relatedSectionPassages(hits, sections, query).map(p => p.id)).toMatchObject([
    strict.id, definitions.id, ...filler.slice(0, 11).map(p => p.id), ...lexical.slice(0, 3).map(p => p.id),
  ]);
  expect(relatedSectionPassages(hits, sections, '').map(p => p.id)).not.toContain(strict.id);
});

it('recognizes sibling definitions already in ranked results and avoids adding duplicates', () => {
  const sections = [definitions, ...filler, ...lexical, strict];
  const related = relatedSectionPassages([{ passage: definitions, score: 1 }], sections, query);
  expect(related.filter(p => p.id === strict.id)).toEqual([strict]);
  expect(related).not.toContain(definitions);
});
