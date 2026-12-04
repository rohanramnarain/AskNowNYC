import type { Passage } from '../src/search/types';

export type PilotIntent = 'answer' | 'citation' | 'clarify' | 'abstain';
export type PilotTarget = { section: string; excerpt?: string };
export type PilotCase = {
  id: string;
  family: string;
  topic: string;
  q: string;
  intent: PilotIntent;
  targets: PilotTarget[];
  facts: string[];
  exceptions: string[];
  tags: string[];
  known?: true;
};

export function sectionKey({ corpusId, sourceId }: Pick<Passage, 'corpusId' | 'sourceId'>) {
  return `${corpusId}:${sourceId}`;
}

export function rankEvidence(hits: readonly Passage[], targets: readonly PilotTarget[]) {
  const find = (matches: (passage: Passage) => boolean) => hits.findIndex(matches) + 1 || null;
  const sections = [...new Set(targets.map(target => target.section))];
  return {
    sectionRanks: sections.map(section => find(passage => sectionKey(passage) === section)),
    excerptRanks: targets.filter(target => target.excerpt).map(target =>
      find(passage => sectionKey(passage) === target.section && passage.text.includes(target.excerpt!))),
  };
}

function fraction(hits: number, total: number) {
  return { hits, total, rate: total ? hits / total : null };
}

type EvidenceRanks = ReturnType<typeof rankEvidence>;

export function retrievalMetrics(rows: readonly EvidenceRanks[]) {
  const meanReciprocalRank = (rows: readonly number[][]) => rows.length
    ? rows.reduce((sum, ranks) => sum + (ranks.length ? 1 / Math.min(...ranks) : 0), 0) / rows.length
    : null;
  const covered = rows.filter(row => row.sectionRanks.length);
  const excerpts = covered.filter(row => row.excerptRanks.length);
  const multiSection = covered.filter(row => row.sectionRanks.length > 1);
  const byCutoff = (k: number) => {
    const atK = (rank: number | null) => rank !== null && rank <= k;
    const sectionRanks = covered.flatMap(row => row.sectionRanks);
    const excerptRanks = excerpts.flatMap(row => row.excerptRanks);
    return {
      anySection: fraction(covered.filter(row => row.sectionRanks.some(atK)).length, covered.length),
      sectionRecall: fraction(sectionRanks.filter(atK).length, sectionRanks.length),
      allSections: fraction(covered.filter(row => row.sectionRanks.every(atK)).length, covered.length),
      allRequiredMultiSection: fraction(multiSection.filter(row => row.sectionRanks.every(atK)).length, multiSection.length),
      excerptRecall: fraction(excerptRanks.filter(atK).length, excerptRanks.length),
    };
  };
  const validRanks = (ranks: (number | null)[]) => ranks.filter(rank => rank !== null);
  return {
    cases: covered.length,
    mrr10: meanReciprocalRank(covered.map(row => validRanks(row.sectionRanks))),
    at5: byCutoff(5),
    at10: byCutoff(10),
  };
}

export function latency(samples: readonly number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  if (!sorted.length) return { count: 0, medianMs: null, p95Ms: null };
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { count: sorted.length, medianMs: median, p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1] };
}

export type AnswerReview = {
  id: string;
  replySha256: string;
  reviewer: string;
  reviewedAt: string;
  dispositionCorrect: boolean;
  facts: boolean[];
  exceptions: boolean[];
  supportedClaims: boolean[];
};

export function answerMetrics(reviews: readonly AnswerReview[]) {
  const grades = (key: 'facts' | 'exceptions' | 'supportedClaims') => reviews.flatMap(review => review[key]);
  const facts = grades('facts');
  const exceptions = grades('exceptions');
  const support = grades('supportedClaims');
  return {
    reviewed: reviews.length,
    correctDisposition: fraction(reviews.filter(review => review.dispositionCorrect).length, reviews.length),
    factCompleteness: fraction(facts.filter(Boolean).length, facts.length),
    exceptionCompleteness: fraction(exceptions.filter(Boolean).length, exceptions.length),
    unsupportedClaims: fraction(support.filter(grade => !grade).length, support.length),
    fullyCorrect: fraction(reviews.filter(review => review.dispositionCorrect
      && [...review.facts, ...review.exceptions, ...review.supportedClaims].every(Boolean)).length, reviews.length),
  };
}
