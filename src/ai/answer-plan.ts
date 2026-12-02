import { scopedSelectionPrompt, type EvidencePassage } from './grounding';
import { findLawLocation } from './law-location';
import { findRuleEvidence } from './rule-evidence';
import { statutoryAnswer } from './statutory-answers';

export function planAnswer(question: string, passages: readonly EvidencePassage[]) {
  const rule = statutoryAnswer(question, passages);
  if (rule) return { kind: 'direct' as const, answer: rule };
  const location = findLawLocation(question, passages);
  if (location) return { kind: 'direct' as const, answer: { status: 'answered' as const, claims: [location] } };
  const focused = findRuleEvidence(question, passages);
  if (focused) return focused.length ? { kind: 'excerpts' as const, excerpts: focused } : null;
  const prompt = scopedSelectionPrompt(question, passages);
  return prompt ? { kind: 'selection' as const, prompt } : null;
}
