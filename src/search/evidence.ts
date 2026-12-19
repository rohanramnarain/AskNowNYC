import { planAnswer, planVerifiedAnswer } from '../ai/answer-plan';
import { reviewedBroadbandPlan } from '../ai/reviewed-broadband-plan';
import { reviewedEverydayRule } from '../ai/reviewed-everyday';
import { reviewedPublicSpaceSourceId } from '../ai/reviewed-public-space';
import { reviewedCityRule } from '../ai/reviewed-rules';
import { reviewedTenantRights } from '../ai/reviewed-tenant-rights';
import { statutoryAnswer, statutoryTopic } from '../ai/statutory-answers';
import { hasEvidence, type RankedPassage } from './retrieval';
import { relatedSectionPassages } from './related';
import type { Passage } from './types';

function evidenceFor<T extends ReturnType<typeof planAnswer>>(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[],
  followUpSourceIds: readonly string[], makePlan: (query: string, passages: readonly Passage[]) => T) {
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
  const everyday = reviewedEverydayRule(query, corpus);
  const tenant = reviewedTenantRights(query, corpus);
  const topic = statutoryTopic(query);
  const statutory = topic === 'window-guards' || topic === 'snow' ? statutoryAnswer(query, corpus) : undefined;
  const city = reviewedCityRule(query, corpus);
  const broadband = reviewedBroadbandPlan(query, corpus);
  const citedSources = [everyday, tenant, statutory, city, broadband].flatMap(answer => {
    if (answer?.status === 'clarify') return [answer.condition.sourceId];
    return answer?.status === 'answered' ? answer.claims.map(claim => claim.sourceId) : [];
  });
  if (requestedPassage) citedSources.push(requestedPassage);
  for (const id of new Set(citedSources)) {
    if (seen.has(id)) continue;
    const passage = corpus.find(item => item.id === id);
    if (passage) related.push(passage);
  }
  const plan = makePlan(query, [...hits.map(hit => hit.passage), ...related]);
  // Clarification already verified the relevant distinction against source text.
  const evidence = plan?.kind === 'clarify' || (plan?.kind !== 'abstain' && hasEvidence(hits, query));
  const canAnswer = plan?.kind === 'direct' ? plan.answer.status === 'answered'
    : evidence && (plan?.kind === 'selection' || plan?.kind === 'excerpts' || plan?.kind === 'targeted');
  return { evidence, related, plan, canAnswer };
}

export function assessEvidence(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[], followUpSourceIds: readonly string[] = []) {
  return evidenceFor(query, hits, corpus, followUpSourceIds, planAnswer);
}

export function assessVerifiedEvidence(query: string, hits: readonly RankedPassage[], corpus: readonly Passage[], followUpSourceIds: readonly string[] = []) {
  return evidenceFor(query, hits, corpus, followUpSourceIds, planVerifiedAnswer);
}
