import { citationAuthorityPattern, citationQualifier, citations, normalizeCitation } from '../search/citations';
import { passageCitationSubdivision } from '../search/passage-citation';
import { clarifyQuestion } from './clarification';
import { verifiedConditionFor } from './condition-resolution';
import { makeConditionPassagePrompt, makeConditionPrompt } from './conditional-evidence';
import { containsModelInstruction, independentEvidence, makeSelectionPrompt, structuredSourceEvidence, type EvidencePassage, type GroundedAnswer } from './grounding';
import { findLawLocation } from './law-location';
import { reviewedRule } from './reviewed-rules';
import { findSourceFollowUp, type SourceFollowUp } from './source-follow-up';
import type { ConditionOption } from './conditional-evidence';
import { findRuleEvidence } from './rule-evidence';
import { statutoryAnswer } from './statutory-answers';

const otherStates = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
const namedLocationOutsideState = new RegExp(`\\b(?:in|near|within|around|at)\\s+[\\p{L}.'’ -]{2,64},\\s*(?:${otherStates})\\b`, 'iu');
const stateInPlace = new RegExp(`\\b(?:in|near|within|around|at)\\s+(?:${otherStates})(?=\\s+(?:state|parks?|if|when|while|during|under|or|is|are|do|does|can|may|would|must)\\b|[?.!,;]|\\s*$)`, 'i');
const outOfCityPlace = /\b(?:in|near|within|around|at)\s+(?:an?\s+)?(?:city of\s+)?(?:albany|austin|boston|buffalo|hoboken|jersey city|long island(?!\s+city\b)|newark|philadelphia|rochester|syracuse|westchester(?: county)?|white plains|yonkers)(?=\s+(?:county|city|(?:public\s+)?parks?|if|when|while|during|under|where|new york)\b|\s+(?:california|massachusetts|new jersey|pennsylvania|texas)\b|[?.!,;]|\s*$)/i;
const subdivisionPath = '(?:\\s*\\([a-z\\d]+\\))+';
const citationReferences = new RegExp(`(?:(?<qualifier>\\b${citationAuthorityPattern})\\s+(?:§+\\s*|sections?\\s+)?|§+\\s*|\\bsections?\\s+(?=\\d+[a-z]*[-.]))(?<section>\\d+[a-z]*(?:[-.][a-z\\d]+)*)(?<subdivisions>${subdivisionPath}(?:\\s*(?:,\\s*(?:(?:and|or)\\s+)?|(?:and|or)\\s+)${subdivisionPath})*)?`, 'g');

function outsideCityCode(question: string) {
  if (namedLocationOutsideState.test(question) || stateInPlace.test(question) || outOfCityPlace.test(question)
    || /\b(?:outside(?: of)?|beyond)\s+(?:(?:the\s+)?(?:city|limits) of\s+)?(?:nyc|new york city)\b/i.test(question)) return true;
  if (/^\s*(?:who (?:won|scored|is winning)|(?:what(?:'s| is)|how is) the (?:weather|forecast)|how (?:do i|to) (?:bake|cook))\b/i.test(question)) return true;
  const timeSensitive = /\b(?:right now|currently|today|tomorrow|yesterday|tonight|this (?:morning|afternoon|evening)|last (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week))\b/i;
  const livePickup = /\b(?:garbage|trash|recycling|sanitation) (?:truck|pickup|collection)\b/i;
  const liveInspection = /^\s*did\b[^.?!]*\binspector\b[^.?!]*\b(?:visit|inspect|record)\b/i;
  const personalPermit = /^\s*(?:did|has|was|is)\b[^.?!]*\b(?:my|our)\b[^.?!]*\b(?:permit|licen[cs]e)\b/i;
  const permitAction = /\b(?:revok\w*|suspend\w*|approv\w*|deni\w*|still active)\b/i;
  const personalFiling = /^\s*(?:did|has|was)\b[^.?!]*\b(?:my|our)\b[^.?!]*\b(?:actually )?(?:submit\w*|fil(?:e|ed)|receiv\w*)\b[^.?!]*\b(?:report|inspection|application|record)\b/i;
  if (timeSensitive.test(question) && ((livePickup.test(question) && /\b(?:actually arrive|arrive on (?:my|our|this) block|exact time)\b/i.test(question))
    || liveInspection.test(question) || personalFiling.test(question) || (personalPermit.test(question) && permitAction.test(question)))) return true;
  const trafficOrTransit = /\b(?:parking|train|subway|bus|ferry|route|street|road|school)\b/i;
  const serviceStatus = /\b(?:suspended|cancel(?:l)?ed|closed|delayed|running|fastest|shortest|next (?:train|bus|ferry))\b/i;
  if (timeSensitive.test(question) && trafficOrTransit.test(question) && serviceStatus.test(question)) return true;
  const city = /\b(?:nyc|new york city|manhattan|brooklyn|bronx|queens|staten island)\b/i.test(question);
  return !city && /\b(?:new jersey|jersey city|hoboken|newark|connecticut|massachusetts|boston|federal (?:law|rules?|regulations?|tax|income|minimum wage))\b/i.test(question);
}

export function answerScope<Passage extends EvidencePassage>(question: string, passages: readonly Passage[]) {
  if (outsideCityCode(question) || containsModelInstruction(question)) return { kind: 'abstain' as const };
  const normalized = normalizeCitation(question);
  const references = [...normalized.matchAll(citationReferences)];
  if (!references.length) return { kind: 'passages' as const, passages };
  const allowed = new Set<Passage>();
  let ambiguous = false;
  for (const { groups } of references) {
    const { qualifier, section, subdivisions } = groups!;
    const { book, title } = citationQualifier(qualifier ?? (references.length === 1 ? normalized : ''));
    const requested = subdivisions?.match(new RegExp(subdivisionPath, 'g'))?.map(path => path.replace(/\s+/g, '')) ?? [];
    const matchingSection = passages.filter(passage => (!book || citationQualifier(normalizeCitation(passage.corpus ?? '')).book === book)
      && (!title || passage.titleNumber === title) && citations(passage.citation).includes(section));
    const bySubdivision = requested.map(path => matchingSection.filter(passage =>
      normalizeCitation(passageCitationSubdivision(passage) ?? '').replace(/\s+/g, '').startsWith(path)));
    if (bySubdivision.some(matches => !matches.length)) return { kind: 'abstain' as const, allowCitationLink: true };
    const candidates = requested.length ? bySubdivision.flat() : matchingSection;
    if (!candidates.length) return { kind: 'abstain' as const, allowCitationLink: true };
    ambiguous ||= new Set(candidates.map(passage => `${passage.corpus}:${passage.titleNumber ?? ''}`)).size > 1;
    for (const candidate of candidates) allowed.add(candidate);
  }
  if (ambiguous) return { kind: 'clarify' as const, question: 'Which book or Rules title did you mean? For example, NYC Charter or 56 RCNY.' };
  return { kind: 'passages' as const, passages: passages.filter(passage => allowed.has(passage)) };
}

export function planAnswer(question: string, passages: readonly EvidencePassage[]) {
  const scope = answerScope(question, passages);
  return scope.kind === 'passages' ? planScopedAnswer(question, scope.passages) : scope;
}

export function planVerifiedAnswer(question: string, passages: readonly EvidencePassage[]) {
  const scope = answerScope(question, passages);
  return scope.kind === 'passages' ? planVerifiedPassages(question, scope.passages) : scope;
}

export function planScopedAnswer(question: string, passages: readonly EvidencePassage[]) {
  const verified = planVerifiedPassages(question, passages);
  if (verified) return verified;
  const focused = findRuleEvidence(question, passages);
  if (focused) return focused.length ? { kind: 'excerpts' as const, excerpts: focused } : null;
  const prompt = makeSelectionPrompt(question, passages);
  if (prompt) return { kind: 'selection' as const, prompt };
  const condition = makeConditionPrompt(question, [], passages);
  const excerpts = structuredSourceEvidence(question, passages);
  return condition || excerpts.length || makeConditionPassagePrompt(question, [], passages, []) || independentEvidence(question, passages).length
    ? { kind: 'targeted' as const, condition, excerpts } : null;
}

type VerifiedPlan = { kind: 'direct'; answer: GroundedAnswer }
  | { kind: 'clarify'; question: string; condition?: ConditionOption; followUp?: SourceFollowUp };

export function planVerifiedPassages(question: string, passages: readonly EvidencePassage[]): VerifiedPlan | null {
  const reviewed = reviewedRule(question, passages);
  if (reviewed?.status === 'clarify') return { kind: 'clarify' as const, question: reviewed.condition.question, condition: reviewed.condition };
  if (reviewed) return { kind: 'direct' as const, answer: reviewed };
  const rule = statutoryAnswer(question, passages);
  if (rule?.status === 'answered') return { kind: 'direct' as const, answer: rule };
  const location = findLawLocation(question, passages);
  if (location) return { kind: 'direct' as const, answer: { status: 'answered' as const, claims: [location] } };
  const clarification = clarifyQuestion(question, passages);
  if (clarification) return { kind: 'clarify' as const, question: clarification };
  if (rule) return { kind: 'direct' as const, answer: rule };
  const followUp = findSourceFollowUp(question, passages);
  if (followUp) return { kind: 'clarify' as const, question: followUp.option.question, condition: followUp.option, followUp };
  const condition = verifiedConditionFor(question, passages);
  return condition ? { kind: 'clarify' as const, question: condition.question, condition } : null;
}
