import { planAnswer } from '../ai/answer-plan';
import { reviewedPublicSpaceSourceId } from '../ai/reviewed-public-space';
import { hasEvidence, type RankedPassage } from './retrieval';
import { relatedSectionPassages } from './related';
import type { Passage } from './types';

export function assessEvidence(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[], followUpSourceIds: readonly string[] = []) {
  const related = relatedSectionPassages(hits, corpus, query);
  const seen = new Set([...hits.map(hit => hit.passage.id), ...related.map(passage => passage.id)]);
  for (const id of followUpSourceIds.slice(0, 2)) {
    if (seen.has(id)) continue;
    const passage = corpus.find(item => item.id === id);
    if (passage) {
      related.push(passage);
      seen.add(id);
    }
  }
  const requestedPassage = reviewedPublicSpaceSourceId(query);
  if (requestedPassage && !hits.some(({ passage }) => passage.id === requestedPassage)
    && !related.some(passage => passage.id === requestedPassage)) {
    const passage = corpus.find(item => item.id === requestedPassage);
    if (passage) related.push(passage);
  }
  const plan = planAnswer(query, [...hits.map(hit => hit.passage), ...related]);
  // Clarification already verified the relevant distinction against source text.
  const evidence = plan?.kind === 'clarify' || (plan?.kind !== 'abstain' && hasEvidence(hits, query));
  const canAnswer = plan?.kind === 'direct' ? plan.answer.status === 'answered'
    : evidence && (plan?.kind === 'selection' || plan?.kind === 'excerpts' || plan?.kind === 'targeted');
  return { evidence, related, plan, canAnswer };
}
