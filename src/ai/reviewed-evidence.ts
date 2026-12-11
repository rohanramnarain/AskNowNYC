import type { EvidencePassage, Excerpt, GroundedAnswer } from './grounding';
import type { ConditionOption } from './conditional-evidence';

export type ReviewedReply = GroundedAnswer | { status: 'clarify'; condition: ConditionOption };

export const reviewedInsufficient = { status: 'insufficient' } as const;

export function findReviewedExcerpt(
  passages: readonly EvidencePassage[], citation: string, pattern: RegExp, rulesTitle?: string,
): Excerpt | undefined {
  for (const passage of passages) {
    if (passage.citation !== citation) continue;
    if (rulesTitle ? passage.corpus !== 'Rules of the City of New York' || passage.titleNumber !== rulesTitle
      : passage.corpus !== 'NYC Administrative Code') continue;
    const quote = pattern.exec(passage.text)?.[0];
    if (quote) return { sourceId: passage.id, quote };
  }
}

export function reviewedAnswer(excerpt: Excerpt, text: string): ReviewedReply {
  return { status: 'answered', claims: [{ ...excerpt, kind: 'rule', text }] };
}

export function reviewedClarification(excerpt: Excerpt, condition: string, question: string): ReviewedReply {
  if (!condition || !excerpt.quote.includes(condition)) return reviewedInsufficient;
  return { status: 'clarify', condition: { ...excerpt, condition, question } };
}
