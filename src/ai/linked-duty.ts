import type { ConditionOption } from './conditional-evidence';
import { containsModelInstruction, type EvidencePassage, type Excerpt, type GroundedClaim } from './grounding';

export interface LinkedDuty {
  option: ConditionOption;
  duty: Excerpt;
}

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const role = '[a-z]+(?:[-/][a-z]+)*(?: [a-z]+(?:[-/][a-z]+)*){0,4}';
const reference = String.raw`(?:\([a-z]\)|[a-z])`;
const overrideRule = new RegExp(String.raw`\b(?:the (?:provisions|requirements|duties) of )?subdivisions? (?<references>${reference}(?:(?:,\s*(?:and\s+)?|\s+and\s+)${reference}){0,4}) of this section (?:shall|must) apply to (?:the |an? )?(?<actor>${role}) (?:when|if|where) (?<predicate>there (?<verb>is|are) (?<determiner>no|a|an) (?<primary>${role}))\.`, 'gi');
const words = /[a-z]{3,}/gi;
const commonWords = new Set('the and but each for from near into with within without also was were shall must can could will would are not there this that whom whose you your our they their them requirement requirements provisions subdivision section applicable city law code event activities activity'.split(' '));
const nounGroups: Record<string, string> = { rubbish: 'waste', garbage: 'waste', trash: 'waste', receptacle: 'bin', container: 'bin', address: 'location', paperwork: 'document' };
const asksForDuty = /\b(?:must|need to|have to|has to|required|responsibl\w*|obligat\w*|(?:my|our|the) job|dut(?:y|ies))\b/i;
const asksToAvoidDuty = /\b(?:not|no need|needn['’]t|avoid|exempt\w*|skip|bypass|refrain|except)\b/i;
const actions = [
  /\b(?:place|places|placing|put|puts|putting|position|positions|positioning)\b/i,
  /\b(?:provide|provides|providing|supply|supplies|supplying|furnish|furnishes|furnishing|give|gives|giving)\b/i,
  /\b(?:notify|notifies|notifying|inform|informs|informing|alert|alerts|alerting)\b/i,
  /\b(?:file|files|filing|submit|submits|submitting)\b/i,
  /\b(?:post|posts|posting|display|displays|displaying)\b/i,
  /\b(?:maintain|maintains|maintaining|keep|keeps|keeping)\b/i,
  /\b(?:inspect|inspects|inspecting|examine|examines|examining)\b/i,
  /\b(?:clean|cleans|cleaning|wash|washes|washing)\b/i,
  /\b(?:remove|removes|removing|clear|clears|clearing)\b/i,
  /\b(?:pay|pays|paying|reimburse|reimburses|reimbursing)\b/i,
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const primaryRole = (text: string) => escape(text).replaceAll('/', '(?:/| or )');
const normalizedRole = (text: string) => text.replaceAll('/', ' or ');

function terms(text: string) {
  return new Set((text.toLowerCase().match(words) ?? []).map(word => word.replace(/s$/, ''))
    .filter(word => !commonWords.has(word)).map(word => nounGroups[word] ?? word));
}

function explicitActor(question: string, ask: string, actor: string) {
  const name = primaryRole(actor);
  const firstPersonRole = new RegExp(String.raw`\b(?:i am|i['’]m|we are|we['’]re) (?:(?:acting|serving|named|listed) as )?(?:(?:a|an|the) )?${name}\b`, 'i');
  const introductoryRole = new RegExp(String.raw`^as (?:(?:a|an|the) )?${name}\s*,`, 'i');
  const questionedRole = new RegExp(String.raw`\b(?:can|could|may|must|should|does|do|is|are) (?:(?:a|an|the|this) )?${name}s?\b`, 'i');
  return questionedRole.test(ask) || ((firstPersonRole.test(question) || introductoryRole.test(ask)) && /\b(?:i|we|my|our|me|us)\b/i.test(ask));
}

function sameSection(a: EvidencePassage, b: EvidencePassage) {
  return Boolean(a.corpus && a.corpus === b.corpus && a.citation === b.citation && a.titleNumber === b.titleNumber);
}

function referencedText(passage: EvidencePassage, references: ReadonlySet<string>) {
  // Some indexed chunks carry their first subdivision label while also containing a sibling.
  const boundaries = [...passage.text.matchAll(/(?:^|(?<=[.;]\s))([a-z])\.\s+(?=(?:\d+\.\s+)?[A-Z])/g)];
  const label = /^\(([a-z])\)/i.exec(passage.subdivision ?? '')?.[1].toLowerCase();
  const spans: string[] = [];
  if (label && references.has(label) && boundaries[0]?.index !== 0) spans.push(passage.text.slice(0, boundaries[0]?.index));
  for (const [i, boundary] of boundaries.entries()) {
    if (references.has(boundary[1])) spans.push(passage.text.slice(boundary.index, boundaries[i + 1]?.index));
  }
  return spans;
}

function strongestDuty(ask: string, passages: readonly EvidencePassage[], source: EvidencePassage, references: ReadonlySet<string>, primary: string) {
  const requestedActions = actions.filter(pattern => pattern.test(ask));
  if (!requestedActions.length) return;
  const query = terms(ask);
  const byRole = new RegExp(String.raw`(?:\b(?:every|each|the|any|a|an|such)\s+|^\s*(?:\d+\.\s*)?)${primaryRole(primary)}\s+(?:shall|must)\s+(?!not\b)`, 'i');
  const attach = /^(?:except|unless|provided|however|but|notwithstanding|this (?:requirement|duty|rule) (?:does not apply|applies only))\b/i;
  const candidates = [];
  for (const passage of passages) {
    if (!sameSection(passage, source) || containsModelInstruction(passage.text)) continue;
    for (const span of referencedText(passage, references)) {
      const segments = [...sentences.segment(span)];
      for (const [i, { segment, index }] of segments.entries()) {
        if (!byRole.test(segment)) continue;
        const matchedActions = requestedActions.filter(pattern => pattern.test(segment)).length;
        const shared = [...terms(segment)].filter(term => query.has(term)).length;
        if (!matchedActions || shared < 3) continue;
        const next = segments[i + 1];
        const end = next && attach.test(next.segment.trim()) ? next.index + next.segment.length : index + segment.length;
        const quote = span.slice(index, end).trim();
        if (quote.length <= 1200) candidates.push({ sourceId: passage.id, quote, score: shared + 2 * matchedActions });
      }
    }
  }
  const [best, next] = candidates.sort((a, b) => b.score - a.score);
  if (best && (!next || best.score > next.score || best.quote === next.quote)) return { sourceId: best.sourceId, quote: best.quote };
}

function matchDetail(condition: string, actor: string, detail: string): boolean | undefined {
  if (/[\r\n]/.test(detail)) return;
  const normalized = detail.trim().replace(/[.!]$/, '');
  const fact = /^there (is|are) (no|a|an) (.+)$/i.exec(condition);
  if (!fact) return;
  const [, verb, determiner, rawRole] = fact;
  const description = primaryRole(rawRole);
  const positive = new RegExp(String.raw`^there ${verb} (?:a|an) ${description}(?: for (?:the|this) [a-z-]+)?$`, 'i');
  const negative = new RegExp(String.raw`^there ${verb} no ${description}(?: for (?:the|this) [a-z-]+)?$`, 'i');
  const [first, ...extra] = normalized.split(/\.\s+/);
  if (extra.length > 1 || extra.some(part => !new RegExp(`^i am the ${primaryRole(actor)}$`, 'i').test(part))) return;
  if (negative.test(first)) return determiner.toLowerCase() === 'no';
  if (positive.test(first)) return determiner.toLowerCase() !== 'no';
}

export function findLinkedDuty(question: string, passages: readonly EvidencePassage[]): LinkedDuty | undefined {
  if (/[\r\n]/.test(question) || containsModelInstruction(question)) return;
  const segments = [...sentences.segment(question)].map(({ segment }) => segment.trim());
  const ask = segments.filter(segment => segment.endsWith('?')).at(-1);
  if (!ask || !asksForDuty.test(ask) || asksToAvoidDuty.test(ask)) return;
  const candidates = [];
  for (const passage of passages) {
    if (containsModelInstruction(passage.text)) continue;
    for (const match of passage.text.matchAll(overrideRule)) {
      const { references, actor, predicate, verb, primary } = match.groups!;
      if (!explicitActor(question, ask, actor) || segments.some(segment => !segment.endsWith('?') && matchDetail(predicate, actor, segment) !== undefined)) continue;
      const namedReferences = new Set(references.toLowerCase().match(/\b[a-z]\b/g));
      const duty = strongestDuty(ask, passages, passage, namedReferences, primary);
      if (!duty) continue;
      const auxiliary = verb.toLowerCase() === 'are' ? 'Are' : 'Is';
      const article = auxiliary === 'Are' ? 'any' : /^[aeiou]/i.test(primary) ? 'an' : 'a';
      const option = { sourceId: passage.id, quote: match[0], condition: predicate,
        question: `${auxiliary} there ${article} ${normalizedRole(primary)}?` };
      candidates.push({ option, duty });
    }
  }
  if (candidates.length === 1) return candidates[0];
}

export function resolveLinkedDutyDetail(link: LinkedDuty, detail: string): GroundedClaim[] | undefined {
  const roles = [...link.option.quote.matchAll(overrideRule)];
  const actor = roles.length === 1 ? roles[0].groups?.actor : undefined;
  if (!actor || roles[0].groups?.predicate !== link.option.condition) return;
  const bare = /^(yes|no)[.!]?$/i.exec(detail.trim())?.[1].toLowerCase();
  const negativeCondition = roles[0].groups?.determiner.toLowerCase() === 'no';
  const applies = bare ? (bare === 'yes') !== negativeCondition : matchDetail(link.option.condition, actor, detail);
  if (applies === undefined) return;
  const condition = normalizedRole(link.option.condition);
  const result = applies ? `Yes under the cited provision. Because ${condition}, this provision assigns the ${actor} the duty shown below.`
    : `No under the cited provision. The condition “${condition}” is not met, so this provision does not transfer the duty shown below to the ${actor}.`;
  return [
    { sourceId: link.option.sourceId, quote: link.option.quote, kind: 'rule', text: result },
    { ...link.duty, kind: 'excerpt', text: link.duty.quote },
  ];
}
