export type Method = 'betanyc' | 'keyword' | 'hybrid';
export type QuestionScope = 'covered' | 'outside' | 'chapters' | 'version';

export interface SearchResultReference {
  corpus: string;
  sourceId: string;
  citation: string;
  passageId?: string;
}

export interface MeasuredQuestion {
  id: string;
  question: string;
  scope: QuestionScope;
  expected: string;
  targets: { corpus: string; citation: string; prefix?: boolean }[];
  sourceUrl?: string;
  ranks: Record<Method, number | null>;
  results: Record<Method, SearchResultReference[]>;
}

export interface PerformanceReport {
  measuredOn: string;
  indexVersion: string;
  snapshotDate: string;
  sectionCount: number;
  passageCount: number;
  sectionTextSha256: string;
  upstreamRevision: string;
  upstreamRankerSha256: string;
  askNowSearchSha256: string;
  questionSetSha256: string;
  questions: MeasuredQuestion[];
}

export const scopeNames: Record<QuestionScope, string> = {
  covered: 'In scope',
  outside: 'Outside the corpus',
  chapters: 'Chapter overview',
  version: 'Version check',
};

export function found(question: MeasuredQuestion, method: Method, cutoff: 5 | 10) {
  const rank = question.ranks[method];
  return rank !== null && rank <= cutoff;
}

export function hitRate(questions: MeasuredQuestion[], method: Method, cutoff: 5 | 10) {
  const hits = questions.filter(question => found(question, method, cutoff)).length;
  return { hits, total: questions.length, percent: questions.length ? `${(100 * hits / questions.length).toFixed(1)}%` : '—' };
}

export function passageQuestion(question: MeasuredQuestion) {
  return question.scope === 'covered' || question.scope === 'outside';
}
