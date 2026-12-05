import { planAnswer } from '../ai/answer-plan';
import { hasEvidence, type RankedPassage } from './retrieval';
import { relatedSectionPassages } from './related';
import type { Passage } from './types';

export function assessEvidence(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[]) {
  const related = relatedSectionPassages(hits, corpus);
  const plan = planAnswer(query, [...hits.map(hit => hit.passage), ...related]);
  // Clarification already verified the relevant distinction against source text.
  const evidence = plan?.kind === 'clarify' || (plan?.kind !== 'abstain' && hasEvidence(hits, query));
  const canAnswer = plan?.kind === 'direct' ? plan.answer.status === 'answered'
    : evidence && (plan?.kind === 'selection' || plan?.kind === 'excerpts' || plan?.kind === 'targeted');
  return { evidence, related, plan, canAnswer };
}
