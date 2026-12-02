import { planAnswer } from '../ai/answer-plan';
import { hasEvidence, type RankedPassage } from './retrieval';
import { relatedSectionPassages } from './related';
import type { Passage } from './types';

export function assessEvidence(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[]) {
  const evidence = hasEvidence(hits, query);
  const related = relatedSectionPassages(hits, corpus);
  const plan = planAnswer(query, [...hits.map(hit => hit.passage), ...related]);
  const canAnswer = plan?.kind === 'direct' ? plan.answer.status === 'answered' : Boolean(evidence && plan);
  return { evidence, related, plan, canAnswer };
}
