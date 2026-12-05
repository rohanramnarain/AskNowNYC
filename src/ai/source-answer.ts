import { containsModelInstruction, type EvidencePassage, type Excerpt, type GroundedClaim } from './grounding';

export function sourceExcerptAnswer(excerpt: Excerpt): GroundedClaim {
  // Keep every legal subject, time limit, exception, and qualifier from the selected clause.
  // These substitutions remove common legalese without adding a conclusion or new fact.
  const text = excerpt.quote.replace(/“[^”]*”|"[^"]*"|(\bpursuant to\b)|(\bprior to\b)/gi, (match, pursuant, prior) => {
    if (pursuant) return match[0] === 'P' ? 'Under' : 'under';
    if (prior) return match[0] === 'P' ? 'Before' : 'before';
    return match;
  });
  return { sourceId: excerpt.sourceId, quote: excerpt.quote, text, kind: 'excerpt' };
}

export function sourceExcerptMatches(claim: GroundedClaim, passages: readonly EvidencePassage[]) {
  return claim.kind === 'excerpt' && typeof claim.quote === 'string' && Boolean(claim.quote.trim()) && !containsModelInstruction(claim.quote)
    && sourceExcerptAnswer(claim).text === claim.text
    && passages.some(passage => passage.id === claim.sourceId && passage.text.includes(claim.quote));
}
