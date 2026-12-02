import { describe, expect, it } from 'vitest';
import { hasEvidence, LegalSearch, searchLanguage } from './retrieval';
import type { Passage } from './types';

function fixture(id: string, corpus: string, citation: string, title: string, text: string): Passage {
  return { id, sourceId: id, corpus, citation, title, text, sourceUrl: 'https://codelibrary.amlegal.com/', versionDate: '2026-01-01' };
}

const passages = [
  fixture('heat', 'Administrative Code', '§ 27-2029', 'Minimum temperature', 'Owners must provide heat in a dwelling.'),
  fixture('parks', 'Rules of the City of New York', '§ 1-04', 'Dogs in parks', 'Dogs must be leashed during certain daytime hours.'),
  fixture('land', 'NYC Charter', '§ 197-c', 'Land use review', 'Applications are reviewed under this procedure.'),
  fixture('other', 'Administrative Code', '§ 197-c', 'Unrelated provision', 'An historical provision.'),
];

describe('legal retrieval', () => {
  const search = new LegalSearch(passages);

  it('matches citation punctuation, alphabetic suffixes, and corpus qualifiers', () => {
    expect(search.keyword('§ 27–2029')[0]).toMatchObject({ exact: true, passage: { id: 'heat' } });
    expect(search.keyword('NYC Charter § 197-c').map(({ passage }) => passage.id)).toEqual(['land']);
    expect(search.keyword('§ 27-9999')).toEqual([]);
  });

  it('uses the RCNY title number to disambiguate repeated section numbers', () => {
    const rules = new LegalSearch([
      { ...passages[1], titleNumber: '56' },
      { ...passages[1], id: 'another-title', titleNumber: '15' },
    ]);
    expect(rules.keyword('56 RCNY § 1-04').map(({ passage }) => passage.id)).toEqual(['parks']);
    expect(rules.keyword('57 RCNY § 1-04')).toEqual([]);
  });

  it('fuses complementary semantic and keyword rankings', () => {
    const vector = new Float32Array(384);
    vector[0] = 1;
    const embeddings = new Int8Array(passages.length * 384);
    embeddings[384] = 100;
    embeddings[0] = 50;
    embeddings[1] = 100;
    const [first, second] = search.hybrid('heat dwelling', vector, embeddings);
    expect(first).toMatchObject({ passage: { id: 'heat' }, keywordScore: expect.any(Number), semanticScore: expect.any(Number) });
    expect(second).toMatchObject({ passage: { id: 'parks' }, semanticScore: 1 });
  });

  it('requires evidence before generation', () => {
    expect(hasEvidence([], 'Poem about Pluto')).toBe(false);
    expect(hasEvidence(search.keyword('spacecraft Pluto'), 'spacecraft Pluto')).toBe(false);
    expect(hasEvidence(search.keyword('§ 27-2029'), '§ 27-2029')).toBe(true);
  });

  it('uses the legal term for everyday questions about indoor heat and leaves other topics alone', () => {
    expect(searchLanguage('When does my landlord have to turn on the heat?')).toContain('Minimum temperature');
    expect(searchLanguage('How warm does my apartment have to be?')).toContain('Minimum temperature');
    for (const question of ['When must my landlord supply hot water?', 'When does a street vendor renew a permit?', 'What are the fines for heat inspections?']) {
      expect(searchLanguage(question)).toBe(question);
    }
  });
});
