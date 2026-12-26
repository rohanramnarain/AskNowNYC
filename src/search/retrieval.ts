import MiniSearch from 'minisearch';
import { statutoryTopic } from '../ai/statutory-answers';
import { citationQualifier, citations, normalizeCitation, parseCitationLookup } from './citations';
import type { Passage } from './types';

export { citations, normalizeCitation } from './citations';

export interface RankedPassage {
  passage: Passage;
  score: number;
  keywordScore?: number;
  semanticScore?: number;
  exact?: boolean;
}

const dimension = 384;
const candidateLimit = 40;
const rrfConstant = 60;
const minimumSimilarity = 0.22;
const stopWords = new Set('a an am and are as at be by can could do does for from had has have how i if in is it me my of on or our s shall should that the their them there this to up us was we were what when where which who why will with would you your nyc city new york'.split(' '));

export function terms(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((term) => !stopWords.has(term)) ?? [];
}

// Add the language used by the codes to everyday questions.
export function searchLanguage(question: string) {
  const topic = statutoryTopic(question);
  if (topic === 'park-dogs') return question + ' Designated park hours for unleashed dogs from park opening until closing. License and rabies vaccination.';
  if (topic === 'overnight-heat' || topic === 'daytime-heat') {
    return `${question} Minimum temperature to be maintained ${topic === 'daytime-heat' ? 'during the day' : 'overnight'} in a dwelling where centrally-supplied heat is required.`;
  }
  const heating = /\b(?:heat|heating|warm|cold|freezing|radiators?)\b/i.test(question);
  const residential = /\b(?:landlords?|tenants?|apartments?|homes?|flats?|dwellings?|bedrooms?|heat(?:ing)? season)\b/i.test(question);
  const limit = /\b(?:when|how (?:warm|cold)|turn on|kick in|minimum|temperature|season|winter|night|hours?)\b/i.test(question);
  if (heating && residential && limit && !/\b(?:water|summer|cooling|inspections?|fines?|penalt(?:y|ies))\b/i.test(question)) {
    return question + ' Minimum temperature required for heat in a dwelling.';
  }
  return question;
}

function prioritizeSections<T extends { passage: Passage }>(ranking: T[], perSection = 2): T[] {
  const counts = new Map<string, number>();
  const primary: T[] = [];
  const overflow: T[] = [];
  for (const hit of ranking) {
    const key = `${hit.passage.corpus}:${hit.passage.sourceId}`;
    const count = counts.get(key) ?? 0;
    counts.set(key, count + 1);
    (count < perSection ? primary : overflow).push(hit);
  }
  return primary.concat(overflow);
}

export class LegalSearch {
  private index?: MiniSearch;
  private byId?: Map<string, Passage>;
  private readonly byCitation = new Map<string, Passage[]>();
  private vectorNorms?: Float32Array;
  private vectorIndex?: Int8Array;

  constructor(private readonly passages: Passage[]) {
    for (const passage of passages) {
      const key = citations(passage.citation)[0] ?? normalizeCitation(passage.citation).trim();
      const bucket = this.byCitation.get(key) ?? [];
      bucket.push(passage);
      this.byCitation.set(key, bucket);
    }
  }

  citation(query: string): RankedPassage[] | undefined {
    const lookup = parseCitationLookup(query);
    const keys = lookup ? [lookup.section] : citations(query);
    if (keys.length === 0) return undefined;

    const { book, title } = citationQualifier(normalizeCitation(query));
    const hits = [...new Set(keys.flatMap((key) => this.byCitation.get(key) ?? []))]
      .filter((passage) => (!book || (passage.corpusId ?? citationQualifier(normalizeCitation(passage.corpus)).book) === book)
        && (!title || passage.titleNumber === title))
      .map((passage) => ({ passage, score: 1, exact: true }));
    const requested = lookup?.subdivision;
    if (requested) {
      const order = ({ passage }: RankedPassage) => {
        const subdivision = passage.subdivision?.toLowerCase();
        return subdivision?.startsWith(requested) ? 0 : subdivision && requested.startsWith(subdivision) ? 1 : 2;
      };
      hits.sort((a, b) => order(a) - order(b));
    }
    return hits.length || lookup ? prioritizeSections(hits, 1) : undefined;
  }

  private lexicalRanking(query: string): RankedPassage[] {
    const byId = this.byId ??= new Map(this.passages.map(passage => [passage.id, passage]));
    if (!this.index) {
      const index = new MiniSearch({
        fields: ['title', 'text', 'citation'],
        tokenize: terms,
        searchOptions: { boost: { title: 3, citation: 4 }, weights: { fuzzy: 0.15, prefix: 0.35 } },
      });
      index.addAll(this.passages);
      this.index = index;
    }
    const results = this.index.search(searchLanguage(query), {
      prefix: (term) => term.length >= 4,
      fuzzy: (term) => term.length >= 6 ? 0.17 : false,
    });
    return results.map(({ id, score }) => ({
      passage: byId.get(String(id))!, score, keywordScore: score,
    }));
  }

  keyword(query: string, limit = candidateLimit): RankedPassage[] {
    const exact = this.citation(query);
    return (exact ?? prioritizeSections(this.lexicalRanking(query))).slice(0, limit);
  }

  private semanticRanking(vector: Float32Array, embeddings: Int8Array, candidates?: ReadonlySet<string>): RankedPassage[] {
    if (this.vectorIndex !== embeddings) {
      this.vectorIndex = embeddings;
      this.vectorNorms = Float32Array.from(this.passages, (_, index) => {
        let squares = 0;
        const offset = index * dimension;
        for (let i = 0; i < dimension; i++) squares += embeddings[offset + i] ** 2;
        return Math.sqrt(squares) || 1;
      });
    }

    const matches: RankedPassage[] = [];
    for (const [index, passage] of this.passages.entries()) {
      if (candidates && !candidates.has(passage.id)) continue;
      let dot = 0;
      const offset = index * dimension;
      for (let i = 0; i < dimension; i++) dot += vector[i] * embeddings[offset + i];
      const similarity = dot / this.vectorNorms![index];
      if (similarity >= minimumSimilarity) matches.push({ passage, score: similarity, semanticScore: similarity });
    }
    return matches.sort((a, b) => b.score - a.score);
  }

  semantic(vector: Float32Array, embeddings: Int8Array, limit = 10): RankedPassage[] {
    if (vector.length !== dimension || embeddings.length !== this.passages.length * dimension) return [];
    return prioritizeSections(this.semanticRanking(vector, embeddings)).slice(0, limit);
  }

  hybrid(query: string, vector: Float32Array, embeddings: Int8Array, limit = 10, semanticScope: 'full' | 'lexical' = 'full'): RankedPassage[] {
    const exact = this.citation(query);
    if (exact) return exact.slice(0, limit);
    if (!terms(query).length || vector.length !== dimension || embeddings.length !== this.passages.length * dimension) {
      return this.keyword(query, limit);
    }

    const fused = new Map<string, RankedPassage>();
    this.lexicalRanking(query).slice(0, candidateLimit).forEach((entry, rank) => {
      fused.set(entry.passage.id, { ...entry, score: 1 / (rrfConstant + rank + 1) });
    });
    const candidates = semanticScope === 'lexical' ? new Set(fused.keys()) : undefined;
    const semantic = this.semanticRanking(vector, embeddings, candidates);

    semantic.slice(0, candidateLimit).forEach(({ passage, semanticScore }, rank) => {
      const keyword = fused.get(passage.id);
      fused.set(passage.id, {
        passage, keywordScore: keyword?.keywordScore, semanticScore,
        score: (keyword?.score ?? 0) + 1 / (rrfConstant + rank + 1),
      });
    });
    return prioritizeSections(Array.from(fused.values()).sort((a, b) => b.score - a.score)).slice(0, limit);
  }
}

export function hasEvidence(hits: readonly RankedPassage[], query: string) {
  const queryTerms = new Set(terms(query));
  return hits.some((hit) => hit.exact || (hit.semanticScore ?? 0) >= 0.38
    || ((hit.semanticScore ?? 0) >= 0.3 && (hit.keywordScore ?? 0) >= 3)
    || (hit.semanticScore === undefined && (hit.keywordScore ?? 0) >= 10
      && new Set(terms(`${hit.passage.title} ${hit.passage.text}`).filter((term) => queryTerms.has(term))).size >= 2));
}
