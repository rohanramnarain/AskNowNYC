import { citationQualifier, citations, normalizeCitation } from '../search/citations';
import { clarifyQuestion } from './clarification';
import { makeConditionPrompt } from './conditional-evidence';
import { containsModelInstruction, makeSelectionPrompt, structuredSourceEvidence, type EvidencePassage } from './grounding';
import { findLawLocation } from './law-location';
import { findRuleEvidence } from './rule-evidence';
import { statutoryAnswer } from './statutory-answers';

const otherStates = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
const namedLocationOutsideState = new RegExp(`\\b(?:in|near|within|around|at)\\s+[\\p{L}.'’ -]{2,64},\\s*(?:${otherStates})\\b`, 'iu');

function outsideCityCode(question: string) {
  if (namedLocationOutsideState.test(question)) return true;
  if (/^\s*(?:who (?:won|scored|is winning)|(?:what(?:'s| is)|how is) the (?:weather|forecast)|how (?:do i|to) (?:bake|cook))\b/i.test(question)) return true;
  const timeSensitive = /\b(?:right now|currently|today|tomorrow|tonight|this (?:morning|afternoon|evening))\b/i;
  const trafficOrTransit = /\b(?:parking|train|subway|bus|ferry|route|street|road|school)\b/i;
  const serviceStatus = /\b(?:suspended|cancel(?:l)?ed|closed|delayed|running|fastest|shortest|next (?:train|bus|ferry))\b/i;
  if (timeSensitive.test(question) && trafficOrTransit.test(question) && serviceStatus.test(question)) return true;
  const city = /\b(?:nyc|new york city|manhattan|brooklyn|bronx|queens|staten island)\b/i.test(question);
  return !city && /\b(?:new jersey|jersey city|hoboken|newark|connecticut|massachusetts|boston|federal (?:law|rules?|regulations?|tax|income|minimum wage))\b/i.test(question);
}

function citationStatus(question: string, passages: readonly EvidencePassage[]) {
  const normalized = normalizeCitation(question);
  const references = [...normalized.matchAll(/(?:(?<qualifier>\b(?:charter|(?:\d+\s+)?rcny(?:\s+title\s+\d+)?|rules of the city of new york|admin(?:istrative)?\.?\s+code))\s+(?:§+\s*|sections?\s+)?|§+\s*|\bsections?\s+(?=\d+[a-z]*[-.]))(?<section>\d+[a-z]*(?:[-.][a-z\d]+)*)(?<subdivision>(?:\s*\([a-z\d]+\))*)/g)];
  let ambiguous = false;
  for (const { groups } of references) {
    const { qualifier, section, subdivision } = groups!;
    const { book, title } = citationQualifier(qualifier ?? (references.length === 1 ? normalized : ''));
    const requested = subdivision.replace(/\s+/g, '');
    const candidates = passages.filter(passage => (!book || citationQualifier(normalizeCitation(passage.corpus ?? '')).book === book)
      && (!title || passage.titleNumber === title) && citations(passage.citation).includes(section)
      && (!requested || normalizeCitation(passage.subdivision ?? '').replace(/\s+/g, '').startsWith(requested)));
    if (!candidates.length) return 'missing';
    ambiguous ||= new Set(candidates.map(passage => `${passage.corpus}:${passage.titleNumber ?? ''}`)).size > 1;
  }
  if (ambiguous) return 'ambiguous';
}

export function planAnswer(question: string, passages: readonly EvidencePassage[]) {
  if (outsideCityCode(question) || containsModelInstruction(question)) return { kind: 'abstain' as const };
  const citation = citationStatus(question, passages);
  if (citation === 'missing') return { kind: 'abstain' as const, allowCitationLink: true };
  if (citation === 'ambiguous') return { kind: 'clarify' as const, question: 'Which book or Rules title did you mean? For example, NYC Charter or 56 RCNY.' };
  const rule = statutoryAnswer(question, passages);
  if (rule?.status === 'answered') return { kind: 'direct' as const, answer: rule };
  const location = findLawLocation(question, passages);
  if (location) return { kind: 'direct' as const, answer: { status: 'answered' as const, claims: [location] } };
  const clarification = clarifyQuestion(question, passages);
  if (clarification) return { kind: 'clarify' as const, question: clarification };
  if (rule) return { kind: 'direct' as const, answer: rule };
  const focused = findRuleEvidence(question, passages);
  if (focused) return focused.length ? { kind: 'excerpts' as const, excerpts: focused } : null;
  const prompt = makeSelectionPrompt(question, passages);
  if (prompt) return { kind: 'selection' as const, prompt };
  const condition = makeConditionPrompt(question, [], passages);
  const excerpts = structuredSourceEvidence(question, passages);
  return condition || excerpts.length ? { kind: 'targeted' as const, condition, excerpts } : null;
}
