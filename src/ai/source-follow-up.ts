import { conditionMatchesSource, grammaticalConditions, type ConditionOption } from './conditional-evidence';
import { containsModelInstruction, type EvidencePassage, type Excerpt, type GroundedClaim } from './grounding';
import { findLinkedDuty, resolveLinkedDutyDetail } from './linked-duty';
import { classifyPredicateDetail } from './predicate-detail';

type PredicateFollowUp = { kind: 'timing' | 'document'; option: ConditionOption };
type LinkedFollowUp = { kind: 'linked'; option: ConditionOption; duty: Excerpt };
type CategoryFollowUp = { kind: 'category'; option: ConditionOption; definition: Excerpt; restricted: string; alternative: string };
export type SourceFollowUp = PredicateFollowUp | LinkedFollowUp | CategoryFollowUp;

const permissionQuestion = /\b(?:can|could|may|must|should|allowed|permitted|legal|valid|have to|is it my job)\b/i;
const hesitant = /\b(?:possibly|perhaps|maybe|not sure|unknown|might|if|whether|suppose|hypothetical)\b/i;
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

function normalizedTerms(text: string) {
  const stop = /^(?:there|their|them|this|that|with|from|about|will|when|would|should|have|does|being|make|which|city|department|this|into|over|such|must|required|shall|provide|rule)$/;
  return new Set((text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).map(word => {
    if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    return word.replace(/(?:ing|ed|s)$/, '');
  }).filter(word => !stop.test(word)));
}

function categoryFollowUp(question: string, passages: readonly EvidencePassage[]): CategoryFollowUp | undefined {
  const queryTerms = normalizedTerms(question);
  for (const source of passages.slice(0, 32)) {
    const definitions = [...source.text.matchAll(/\bThe term [“"](?<name>[\p{L}][\p{L} -]{2,45})[”"] means\b/giu)];
    if (definitions.length !== 2) continue;
    const definitionsByName = new Map(definitions.map((match, i) => [match.groups!.name.toLowerCase(),
      source.text.slice(match.index, definitions[i + 1]?.index).trim()]));
    const headingTerms = normalizedTerms(source.title ?? '');
    if ([...headingTerms].filter(term => queryTerms.has(term)).length < 2) continue;

    for (const passage of passages) {
      if (source.citation !== passage.citation || source.corpus !== passage.corpus || source.titleNumber !== passage.titleNumber) continue;
      const match = /(?:\(\d+\)\s+)?(?<exception>Unless (?:explicitly |specifically )?permitted by (?:the )?[\p{L} -]{2,50}), (?<rule>no [^.;]+? shall [^.;]+?)\b(?:categorized|classified|designated) (?:for|as) (?<category>[\p{L} -]{3,45})\./giu;
      for (const branch of passage.text.matchAll(match)) {
        const { category, rule } = branch.groups!;
        const restricted = category.trim().toLowerCase();
        if (!definitionsByName.has(restricted)) continue;
        const alternative = [...definitionsByName.keys()].find(name => name !== restricted);
        if (!alternative) continue;
        const definition = definitionsByName.get(alternative)!;
        if (!/\bexcept the following\b/i.test(definition)) continue;
        const activityTerms = normalizedTerms(definition.split(/\bexcept the following\b/i)[1]);
        const ruleTerms = normalizedTerms(rule);
        if (![...activityTerms].some(term => queryTerms.has(term)) || ![...ruleTerms].some(term => queryTerms.has(term))
          || [...definitionsByName.keys()].some(name => question.toLowerCase().includes(name))) continue;
        const label = (value: string) => value.replace(/\b\w/g, letter => letter.toUpperCase());
        return {
          kind: 'category', restricted, alternative,
          option: { sourceId: passage.id, quote: branch[0], condition: category,
            question: `Which classification applies at the time you’re asking about: ${label(alternative)} or ${label(restricted)}?` },
          definition: { sourceId: source.id, quote: definition },
        };
      }
    }
  }
}

export function findSourceFollowUp(question: string, passages: readonly EvidencePassage[]): SourceFollowUp | undefined {
  if (!permissionQuestion.test(question) || /[\r\n]/.test(question) || containsModelInstruction(question)) return;
  const linked = findLinkedDuty(question, passages);
  if (linked) return { kind: 'linked', ...linked };
  const categorized = categoryFollowUp(question, passages);
  if (categorized) return categorized;
  for (const source of passages.slice(0, 4)) {
    for (const option of grammaticalConditions(question, source)) {
      if (!conditionMatchesSource(option, passages)) continue;
      if (/^Did .+? (?:sign|submit|present|file|provide|furnish|obtain)\b/i.test(option.question)
        && /\bunless\b[^.]*\bor\b/i.test(option.quote) && /^(?:signs|submits|presents|files|provides|furnishes|obtains)\b/i.test(option.condition)) {
        return { kind: 'document', option };
      }
      if (/\bnot (?:earlier|later) than\b/i.test(option.condition) && /\b(?:shall|will) not be valid unless\b/i.test(option.quote)
        && /\b(?:agree\w*|consent|permit|application|contract|waiver)\b/i.test(question)) return { kind: 'timing', option };
    }
  }
}

export function followUpEvidence(followUp: SourceFollowUp) {
  return [followUp.option, ...(followUp.kind === 'linked' ? [followUp.duty] : followUp.kind === 'category' ? [followUp.definition] : [])];
}

export function matchesSourceFollowUp(expected: ConditionOption, current: ConditionOption) {
  return expected.sourceId === current.sourceId && expected.quote === current.quote
    && expected.condition === current.condition && expected.question === current.question;
}

function withClaim(excerpt: Excerpt, text: string): GroundedClaim[] {
  return [{ ...excerpt, kind: 'rule', text }];
}

function categoryDetail(followUp: CategoryFollowUp, question: string, detail: string) {
  const normalized = detail.toLowerCase().replace(/[“”".]/g, '').trim();
  const mentions = [followUp.restricted, followUp.alternative].filter(name => normalized.includes(name));
  if (mentions.length !== 1 || /\b(?:not|never|might|could|no longer)\b/i.test(detail)) return;
  const label = mentions[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stated = new RegExp(`^(?:(?:(?:the|this|that|our|my) )?[a-z-]+(?: [a-z-]+){0,4} (?:is|was|are|were|shows|states|reads) (?:(?:categorized|classified|designated) (?:as|for) )?)?${label}(?: during (?:those|the|posted) hours)?$`, 'i');
  if (!stated.test(normalized)) return;
  const statements = [...sentences.segment(question)].map(({ segment }) => segment.trim())
    .filter(statement => !statement.endsWith('?') && !hesitant.test(statement));
  const withoutPermission = /\b(?:no (?:special |explicit |written )?(?:permission|authorization)|without (?:special |explicit |written )?(?:permission|authorization)|not (?:been )?(?:explicitly )?(?:permitted|authorized))\b/i;
  const withPermission = /\b(?:(?:has|had|received|obtained|got) (?:special |explicit |written )?(?:permission|authorization)|(?:is|was|been) explicitly (?:permitted|authorized))\b/i;
  if (mentions[0] === followUp.restricted && statements.some(statement => withoutPermission.test(statement))
    && !statements.some(statement => withPermission.test(statement) && !withoutPermission.test(statement))) {
    return withClaim(followUp.option,
      `No under the ${followUp.restricted} rule. The cited restriction applies in that classification unless the authority explicitly permits the activity. You said no permission was given.`);
  }
  if (mentions[0] === followUp.alternative) {
    return withClaim(followUp.definition,
      `The cited definition of ${followUp.alternative} lists exceptions for these circumstances. Check that your activity matches one of the listed exceptions: ${followUp.definition.quote}`);
  }
}

export function applySourceFollowUp(followUp: SourceFollowUp, original: string, detail: string): GroundedClaim[] | undefined {
  if (!detail.trim() || detail.length > 220 || /[\r\n]/.test(detail) || hesitant.test(detail) || containsModelInstruction(detail)) return;
  if (followUp.kind === 'linked') return resolveLinkedDutyDetail(followUp, detail);
  if (followUp.kind === 'category') return categoryDetail(followUp, original, detail);

  const bare = /^(yes|no)[.!]?$/i.exec(detail.trim())?.[1].toLowerCase();
  const result = bare ? (bare === 'yes' ? 'met' : 'unmet') : classifyPredicateDetail(followUp.option.condition, detail);
  if (result === 'unmet' && followUp.kind === 'timing') {
    const limit = followUp.option.condition.replace(/\bprior to\b/i, 'before');
    return withClaim(followUp.option, `No under the cited provision. The timing you gave falls outside its validity requirement, which says that ${limit}.`);
  }
  if (result === 'unmet' && followUp.kind === 'document') {
    return withClaim(followUp.option,
      `No. Without that document, this exception does not apply on the facts you gave. The cited rule requires the document, so a verbal statement alone does not meet it. ${followUp.option.quote}`);
  }
  if (result === 'met') return withClaim(followUp.option,
    `That detail satisfies the condition we checked. The other requirements in the cited clause still apply. ${followUp.option.quote}`);
}
