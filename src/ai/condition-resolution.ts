import { conditionMatchesSource, electronicsFeeSource, grammaticalConditions, type ConditionOption } from './conditional-evidence';
import type { EvidencePassage, GroundedClaim } from './grounding';
import { readingCopy } from './quantities';

const electronicsFeeProvision = [
  'The manufacturer shall not impose a fee or other charge on any person for the collection,',
  'handling, and recycling or reuse of covered electronic equipment or orphan waste, except that',
  'a fee or other charge may be imposed by contractual agreement between a manufacturer and a',
  'business entity, partnership, company, corporation or firm having more than fifty full time',
  'employees other than a not-for-profit corporation as defined in subparagraph five or seven of',
  'subdivision a of section one hundred two of the New York not-for-profit corporation law,',
  'association, governmental entity, public benefit corporation or public authority.',
].join(' ');

const weekendWorkSource = 'admin_code-0-0-0-128785-1';
const weekendDistanceCondition = 'such dwelling is located more than 300 feet from a house of worship';
const weekendWorkRule = [
  'A person may however perform construction work in connection with the alteration or repair of an existing one or two family owner-occupied dwelling classified in occupancy group J-3 or a convent or rectory on Saturdays and Sundays between the hours of 10 a.m. and 4 p.m.',
  `provided that ${weekendDistanceCondition}.`,
].join(' ');
const weekendWorkProvision = [
  'Except as otherwise provided in this subchapter, it shall be unlawful to engage in or to cause or permit any person to engage in construction work other than on weekdays between the hours of 7 a.m. and 6 p.m.',
  weekendWorkRule,
].join(' ');
const weekendWorkNote = " Editor's note: For related unconsolidated provisions, see Appendix A at L.L. 2005/113.";

function normalizeDetail(detail: string) {
  return detail.toLowerCase().trim().replace(/[’‘]/g, "'").replace(/[–‑]/g, '-').replace(/\s+/g, ' ').replace(/[.!]$/, '');
}

function electronicsFeeResolution(detail: string) {
  const noAgreement = /^(?:no|(?:no[,\.] )?(?:there (?:is no|isn't (?:a|any))|we (?:have no|don't have (?:a|any)|do not have (?:a|any))) (?:written or other )?(?:contractual agreement|contract)(?: in place)?(?: with (?:this|the) manufacturer)?)$/;
  const yesAgreement = /^(?:yes|(?:yes[,\.] )?(?:there is|we have) (?:an? )?(?:contractual agreement|contract)(?: in place)?(?: with (?:this|the) manufacturer)?)$/;
  const employment = /^(?:(?:it is|it's|we are|we're) a for-profit company with|our for-profit company has) (0|[1-9]\d{0,8}) full[- ]time employees?$/;
  if (noAgreement.test(detail)) {
    return 'No. Without a contract covering the fee, the cited rule prohibits the manufacturer from charging for collecting, handling, and recycling or reusing covered electronic equipment or orphan waste.';
  }
  const employees = employment.exec(detail)?.[1];
  if (employees !== undefined && Number(employees) <= 50) {
    return 'No. Under the cited rule, the contract exception for charging your for-profit company to collect, handle, and recycle or reuse this covered equipment requires more than 50 full-time employees. The headcount you gave falls outside that exception.';
  }
  if (yesAgreement.test(detail) || employees !== undefined) {
    return 'A manufacturer can charge for collecting, handling, and recycling or reusing covered electronic equipment or orphan waste only if a contract covers the fee and the other party qualifies. The cited exception requires more than 50 full-time employees and excludes certain organizations listed in the law.';
  }
  return undefined;
}

const worshipDistanceFromDwelling = /^the (?:(?<nearest>nearest|closest) )?house of worship is (?:located )?(?:exactly )?(?<feet>\d{1,7}(?:\.\d{1,6})?) (?:feet|foot|ft)(?: away)?(?: from (?:the dwelling|(?:my|our|the) (?:home|house)))?$/;
const dwellingDistanceFromWorship = /^(?:(?:the dwelling|(?:my|our|the) (?:home|house)) is (?:located )?)?(?:exactly )?(?<feet>\d{1,7}(?:\.\d{1,6})?) (?:feet|foot|ft) from the (?:(?<nearest>nearest|closest) )?house of worship$/;
const absentAfterHoursAuthorization = /^(?:there is no|i have no|we have no) after[- ]hours(?: work)? authorization$/;

function weekendDistanceResolution(detail: string) {
  const requirement = 'The weekend repair exception requires the dwelling to be more than 300 feet from a house of worship.';
  const meets = 'The stated distance meets the weekend repair exception’s more-than-300-feet requirement. The code’s other conditions still apply.';
  if (detail === 'yes') return meets;
  if (detail === 'no') return `The stated distance does not meet the weekend repair exception. ${requirement}`;

  const [measurement, authorization, extra] = detail.split(/\.\s+/);
  if (extra !== undefined || (authorization !== undefined && !absentAfterHoursAuthorization.test(authorization))) return;
  const measured = (worshipDistanceFromDwelling.exec(measurement) ?? dwellingDistanceFromWorship.exec(measurement))?.groups;
  if (!measured) return;
  const feet = Number(measured.feet);
  if (feet === 300) return `Exactly 300 feet does not meet the distance requirement for the weekend repair exception. ${requirement}`;
  if (feet < 300) return `The stated distance falls short of the weekend repair exception. ${requirement}`;
  // A farther site alone cannot establish the absence of a closer house of worship.
  if (measured.nearest) return meets;
}

function checkedResolver(option: ConditionOption, passages: readonly EvidencePassage[]) {
  const normalizeProvision = (text: string) => text.trim().replace(/\s+/g, ' ');
  if (!conditionMatchesSource(option, passages)) return;
  const quote = normalizeProvision(option.quote);
  const texts = passages.filter(passage => passage.id === option.sourceId).map(passage => normalizeProvision(passage.text));

  if (option.sourceId === electronicsFeeSource && option.condition === 'by contractual agreement'
    && quote.replace(/^c\. /, '') === electronicsFeeProvision
    && texts.some(text => text.replace(/^c\. /, '') === electronicsFeeProvision)) return electronicsFeeResolution;

  const annotatedWeekendWork = weekendWorkProvision + weekendWorkNote;
  if (option.sourceId === weekendWorkSource && option.condition === weekendDistanceCondition
    && [weekendWorkRule, weekendWorkProvision, annotatedWeekendWork].includes(quote)
    && texts.some(text => [weekendWorkProvision, annotatedWeekendWork].includes(text))) return weekendDistanceResolution;
}

export function verifiedConditionFor(question: string, passages: readonly EvidencePassage[]) {
  const sourceId = /\bmanufacturer\b/i.test(question) && /\b(?:fee|charge)\b/i.test(question)
    && /\b(?:collect\w*|recycl\w*|reus\w*)\b/i.test(question) && /\belectronic equipment\b/i.test(question) ? electronicsFeeSource
    : /\b(?:repair\w*|alter\w*|construction)\b/i.test(question) && /\b(?:saturday|sunday|weekend)\b/i.test(question)
      && /\b(?:j-3|rectory|convent)\b/i.test(question) ? weekendWorkSource : undefined;
  const passage = sourceId && passages.find(item => item.id === sourceId);
  return passage ? grammaticalConditions(question, passage).find(option => checkedResolver(option, passages)) : undefined;
}

// Verify the complete controlling text before applying a user-provided fact.
export function resolveConditionDetail(option: ConditionOption, detail: string, passages: readonly EvidencePassage[]): GroundedClaim | null | undefined {
  const resolve = checkedResolver(option, passages);
  if (!resolve) return undefined;
  if (typeof detail !== 'string' || detail.length > 180 || /[\r\n]/.test(detail)) return null;
  const text = resolve(normalizeDetail(detail));
  return text ? { sourceId: option.sourceId, quote: option.quote, text, kind: 'rule' } : null;
}

const measuredUnit = '(?:feet|foot|inches?|minutes?|hours?|days?|weeks?|months?|years?|pounds?|gallons?|employees?|dwelling units?)';
const threshold = new RegExp(`\\b(more than|less than|fewer than|at least|at most|no more than|no less than|no fewer than) (\\d+(?:\\.\\d+)?) (${measuredUnit})\\b`, 'gi');
const bareMeasurement = new RegExp(`^(?:exactly )?(\\d+(?:\\.\\d+)?) (${measuredUnit})$`, 'i');

export function resolveVerifiedFact(option: ConditionOption, detail: string, passages: readonly EvidencePassage[]): GroundedClaim | null | undefined {
  if (!conditionMatchesSource(option, passages)) return undefined;
  if (detail.length > 180 || /[\r\n]/.test(detail)) return null;
  const answer = normalizeDetail(detail);
  if (/\b(?:and|or)\b/i.test(option.condition)) return undefined;
  let meets: boolean | undefined;
  if (/^(?:yes|no)$/.test(answer) && /^(?:is|are|was|were|do|does|did|has|have|can|would)\b/i.test(option.question)) {
    meets = answer === 'yes';
  } else {
    const limits = [...readingCopy(option.condition).matchAll(threshold)];
    const value = bareMeasurement.exec(readingCopy(answer));
    if (limits.length === 1 && value) {
      const [, operator, limit, unit] = limits[0];
      const normalizedUnit = (word: string) => word.toLowerCase().replace(/^feet$/, 'foot').replace(/s$/, '');
      if (normalizedUnit(unit) === normalizedUnit(value[2])) {
        const actual = Number(value[1]);
        const boundary = Number(limit);
        meets = ['more than'].includes(operator.toLowerCase()) ? actual > boundary
          : ['less than', 'fewer than'].includes(operator.toLowerCase()) ? actual < boundary
            : ['at most', 'no more than'].includes(operator.toLowerCase()) ? actual <= boundary : actual >= boundary;
      }
    }
  }
  if (meets === undefined) return undefined;
  const fact = meets ? 'Your detail meets the condition asked about.' : 'Your detail does not meet the condition asked about.';
  return { sourceId: option.sourceId, quote: option.quote, text: `${fact} The cited clause reads: ${option.quote}`, kind: 'rule' };
}
