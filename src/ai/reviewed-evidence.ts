import type { EvidencePassage, Excerpt, GroundedAnswer } from './grounding';
import type { ConditionOption } from './conditional-evidence';

export type ReviewedReply = GroundedAnswer | { status: 'clarify'; condition: ConditionOption };

export const reviewedInsufficient = { status: 'insufficient' } as const;

export const uncertainDetail = /\b(?:maybe|possibly|probably|roughly|about|not sure|unsure|(?:don['’]t|do not) know|either)\b/i;

type ReviewedClause = { citation: string; title?: string; excerpt: RegExp; summary: string };
export type ReviewedRule = {
  topic: readonly RegExp[];
  exclude?: RegExp;
  clauses: readonly ReviewedClause[];
  /** Limits of the evidence, shown separately after all cited claims. */
  scopeNote?: string;
};

export function reviewMatchingClauses(
  question: string, passages: readonly EvidencePassage[], rules: readonly ReviewedRule[],
): GroundedAnswer | undefined {
  if (/\n|\b(?:and|or)\s+(?:can|do|how|what|when|where|who|why|is|are|does|would)\b/i.test(question)) return;
  const rule = rules.find(candidate => candidate.topic.every(pattern => pattern.test(question)) && !candidate.exclude?.test(question));
  if (!rule) return;
  const claims = [];
  for (const { citation, title, excerpt, summary } of rule.clauses) {
    const found = findReviewedExcerpt(passages, citation, excerpt, title);
    if (!found) return reviewedInsufficient;
    claims.push({ ...found, kind: 'rule' as const, text: summary });
  }
  return { status: 'answered', claims, scopeNote: rule.scopeNote };
}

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
