import MiniSearch from 'minisearch';
import { statutoryTopic } from '../ai/statutory-answers';
import type { Passage } from './types';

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
  if (topic === 'overnight-heat') return question + ' Minimum temperature to be maintained overnight in a dwelling where centrally-supplied heat is required.';
  const heating = /\b(?:heat|heating|warm|cold|freezing|radiators?)\b/i.test(question);
  const residential = /\b(?:landlords?|tenants?|apartments?|homes?|flats?|dwellings?|bedrooms?|heat(?:ing)? season)\b/i.test(question);
  const limit = /\b(?:when|how (?:warm|cold)|turn on|kick in|minimum|temperature|season|winter|night|hours?)\b/i.test(question);
  if (heating && residential && limit && !/\b(?:water|summer|cooling|inspections?|fines?|penalt(?:y|ies))\b/i.test(question)) {
    return question + ' Minimum temperature required for heat in a dwelling.';
  }
  return question;
}

export function normalizeCitation(text: string) {
  return text.normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase();
}

export function citations(text: string) {
  return [...normalizeCitation(text).matchAll(/(?<![\w.-])\d+[a-z]*(?:-(?:\d+[a-z]*|[a-z]+))+(?:\.\d+[a-z]*)*|(?:§\s*|\bsections?\s+|\bcharter\s+)(\d+[a-z]*(?:\.\d+[a-z]*)*)(?![\w.-])/g)]
    .map((match) => match[1] ?? match[0]);
}

function prioritizeSections<T extends { passage: Passage }>(ranking: T[]): T[] {
  const counts = new Map<string, number>();
  const primary: T[] = [];
  const overflow: T[] = [];
  for (const hit of ranking) {
    const key = `${hit.passage.corpus}:${hit.passage.sourceId}`;
    const count = counts.get(key) ?? 0;
    counts.set(key, count + 1);
    (count < 2 ? primary : overflow).push(hit);
  }
  return primary.concat(overflow);
}

export class LegalSearch {
  private readonly index: MiniSearch;
  private readonly byId: Map<string, Passage>;
  private readonly byCitation = new Map<string, Passage[]>();
  private vectorNorms?: Float32Array;
  private vectorIndex?: Int8Array;

  constructor(private readonly passages: Passage[]) {
    this.byId = new Map(passages.map((passage) => [passage.id, passage]));
    this.index = new MiniSearch({
      fields: ['title', 'text', 'citation'],
      tokenize: terms,
      searchOptions: { boost: { title: 3, citation: 4 }, weights: { fuzzy: 0.15, prefix: 0.35 } },
    });
    this.index.addAll(passages);

    for (const passage of passages) {
      const key = citations(passage.citation)[0] ?? normalizeCitation(passage.citation).trim();
      const bucket = this.byCitation.get(key) ?? [];
      bucket.push(passage);
      this.byCitation.set(key, bucket);
    }
  }

  citation(query: string): RankedPassage[] | undefined {
    const normalized = normalizeCitation(query).trim();
    const keys = citations(query);
    if (keys.length === 0 && /^\d+[a-z]*(?:\.\d+)?$/.test(normalized)) keys.push(normalized);
    if (keys.length === 0) return undefined;

    const corpus = /\b(?:rcny|rules of the city)\b/.test(normalized) ? /rcny|rules/i
      : /\bcharter\b/.test(normalized) ? /charter/i
      : /\b(?:administrative|admin\.?) code\b/.test(normalized) ? /admin/i : undefined;
    const rulesTitle = normalized.match(/\b(\d+)\s+rcny\b|\brcny\s+title\s+(\d+)\b/);
    const hits = [...new Set(keys.flatMap((key) => this.byCitation.get(key) ?? []))]
      .filter((passage) => (!corpus || corpus.test(passage.corpus)) && (!rulesTitle || passage.titleNumber === (rulesTitle[1] ?? rulesTitle[2])))
      .map((passage) => ({ passage, score: 1, exact: true }));
    if (hits.length > 0 || /^(?:(?:nyc )?(?:charter|(?:\d+\s+)?rcny|admin(?:istrative)? code)\s+)?(?:§+\s*|section\s+)?\d+[\w.-]*(?:\([\da-z]+\))*\.?$/.test(normalized)) return hits;
    return undefined;
  }

  private lexicalRanking(query: string): RankedPassage[] {
    const results = this.index.search(searchLanguage(query), {
      prefix: (term) => term.length >= 4,
      fuzzy: (term) => term.length >= 6 ? 0.17 : false,
    });
    return results.map(({ id, score }) => ({
      passage: this.byId.get(String(id))!, score, keywordScore: score,
    }));
  }

  keyword(query: string, limit = candidateLimit): RankedPassage[] {
    const exact = this.citation(query);
    return (exact ?? prioritizeSections(this.lexicalRanking(query))).slice(0, limit);
  }

  hybrid(query: string, vector: Float32Array, embeddings: Int8Array, limit = 10): RankedPassage[] {
    const exact = this.citation(query);
    if (exact) return exact.slice(0, limit);
    if (!terms(query).length || vector.length !== dimension || embeddings.length !== this.passages.length * dimension) {
      return this.keyword(query, limit);
    }

    if (this.vectorIndex !== embeddings) {
      this.vectorIndex = embeddings;
      this.vectorNorms = Float32Array.from(this.passages, (_, index) => {
        let squares = 0;
        const offset = index * dimension;
        for (let i = 0; i < dimension; i++) squares += embeddings[offset + i] ** 2;
        return Math.sqrt(squares) || 1;
      });
    }

    const fused = new Map<string, RankedPassage>();
    this.lexicalRanking(query).slice(0, candidateLimit).forEach((entry, rank) => {
      fused.set(entry.passage.id, { ...entry, score: 1 / (rrfConstant + rank + 1) });
    });
    const semantic = this.passages.map((passage, index) => {
      let dot = 0;
      const offset = index * dimension;
      for (let i = 0; i < dimension; i++) dot += vector[i] * embeddings[offset + i];
      return { passage, similarity: dot / this.vectorNorms![index] };
    }).filter((entry) => entry.similarity >= minimumSimilarity)
      .sort((a, b) => b.similarity - a.similarity);

    semantic.slice(0, candidateLimit).forEach(({ passage, similarity }, rank) => {
      const keyword = fused.get(passage.id);
      fused.set(passage.id, {
        passage, keywordScore: keyword?.keywordScore, semanticScore: similarity,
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
