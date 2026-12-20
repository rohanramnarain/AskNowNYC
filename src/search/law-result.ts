import { answerScope, planVerifiedPassages } from '../ai/answer-plan';
import type { MapLocation } from '../addresses/types';
import { resolveConditionDetail, resolveVerifiedFact } from '../ai/condition-resolution';
import type { ConditionOption } from '../ai/conditional-evidence';
import { containsModelInstruction, type GroundedClaim } from '../ai/grounding';
import { lawLocationMatchesSources } from '../ai/law-location';
import { applySourceFollowUp, findSourceFollowUp, followUpEvidence, matchesSourceFollowUp } from '../ai/source-follow-up';
import type { RankedPassage } from './retrieval';
import type { CatalogReference, Passage } from './types';

type BoundSources = { question: string; sourceIds: string[] };
export type LawOutcome = { kind: 'pending' | 'citation' | 'unsupported' | 'error' }
  | { kind: 'answer' | 'location'; claims: GroundedClaim[]; scopeNote?: string }
  | { kind: 'clarify'; question: string; condition?: ConditionOption; bound?: BoundSources }
  | { kind: 'sources'; reason: 'related' | 'unresolved' };

export type ConditionContinuation = { question: string; option: ConditionOption; detail: string; bound?: BoundSources };

export type SearchRun = {
  id: number;
  question: string;
  housing?: { location?: MapLocation };
  lookup: boolean;
  hits: RankedPassage[];
  related?: Passage[];
  references?: CatalogReference[];
  phase: 'searching' | 'semantic' | 'done' | 'error';
  mode?: 'hybrid' | 'keyword' | 'exact';
  notice?: string;
  continuation?: ConditionContinuation;
};

function hasQuote(item: Pick<GroundedClaim, 'sourceId' | 'quote'>, passages: readonly Passage[]) {
  return Boolean(item.quote.trim() && !containsModelInstruction(item.quote)
    && passages.some(passage => passage.id === item.sourceId && passage.text.includes(item.quote)));
}

function verifiedClaims(claims: GroundedClaim[] | undefined, question: string, passages: readonly Passage[]): LawOutcome | undefined {
  if (!claims?.length || !claims.every(claim => hasQuote(claim, passages)
    && (claim.kind !== 'location' || lawLocationMatchesSources(claim, question, passages)))) return;
  return { kind: claims[0].kind === 'location' ? 'location' : 'answer', claims };
}

function resolveContinuation(continuation: ConditionContinuation, passages: readonly Passage[]): LawOutcome | undefined {
  const { question, option, detail, bound } = continuation;
  const unresolved: LawOutcome = { kind: 'sources', reason: 'unresolved' };
  if (containsModelInstruction(detail) || !hasQuote(option, passages)) return unresolved;
  if (bound) {
    const sources = bound.sourceIds.flatMap(id => {
      const passage = passages.find(item => item.id === id);
      return passage ? [passage] : [];
    });
    if (sources.length !== bound.sourceIds.length) return unresolved;
    const followUp = findSourceFollowUp(question, sources);
    if (!followUp || !matchesSourceFollowUp(option, followUp.option)) return unresolved;
    return verifiedClaims(applySourceFollowUp(followUp, question, detail), question, sources) ?? unresolved;
  }

  // Re-establish that the displayed condition still applies before using the new fact.
  const original = planVerifiedPassages(question, passages);
  if (original?.kind !== 'clarify' || !original.condition || !matchesSourceFollowUp(option, original.condition)) return unresolved;
  const reviewed = resolveConditionDetail(option, detail, passages);
  const claim = reviewed === undefined ? resolveVerifiedFact(option, detail, passages) : reviewed;
  return claim === undefined ? undefined : verifiedClaims(claim ? [claim] : undefined, question, passages) ?? unresolved;
}

export function lawResult(run: SearchRun): LawOutcome {
  if (run.phase === 'error') return { kind: 'error' };
  if (run.phase !== 'done') return { kind: 'pending' };
  const hasReferences = Boolean(run.references?.length);
  if (run.lookup || (run.mode === 'exact' && hasReferences)) return { kind: 'citation' };
  const scope = answerScope(run.question, [...run.hits.map(hit => hit.passage), ...(run.related ?? [])]);
  if (scope.kind === 'abstain') return { kind: 'unsupported' };
  if (scope.kind === 'clarify') return { kind: 'clarify', question: scope.question };

  const prior = run.continuation && resolveContinuation(run.continuation, scope.passages);
  if (prior) return prior;
  const plan = planVerifiedPassages(run.question, scope.passages);
  if (plan?.kind === 'direct' && plan.answer.status === 'answered') {
    const answer = verifiedClaims(plan.answer.claims, run.question, scope.passages);
    if (answer && (!run.continuation || answer.kind === 'location'
      || plan.answer.claims.some(claim => claim.sourceId === run.continuation?.option.sourceId))) {
      return answer.kind === 'answer' && plan.answer.scopeNote ? { ...answer, scopeNote: plan.answer.scopeNote } : answer;
    }
  }
  if (plan?.kind === 'clarify' && (!plan.condition || hasQuote(plan.condition, scope.passages))) {
    const evidence = plan.followUp ? followUpEvidence(plan.followUp) : [];
    if (evidence.every(item => hasQuote(item, scope.passages))) {
      const bound = evidence.length ? { question: run.question, sourceIds: [...new Set(evidence.map(item => item.sourceId))] } : undefined;
      return { kind: 'clarify', question: plan.question, condition: plan.condition, bound };
    }
  }
  if (run.continuation) return { kind: 'sources', reason: 'unresolved' };
  return run.hits.length || hasReferences ? { kind: 'sources', reason: 'related' } : { kind: 'unsupported' };
}
