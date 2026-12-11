import { readingCopy } from './quantities';

type Decision = 'met' | 'unmet';
const uncertain = /\b(?:about|around|roughly|approximately|maybe|possibly|probably|uncertain|unsure|not sure|assume|guess|think|believe|if|whether|unless)\b|\?/;
const duration = '(\\d{1,4}) (day|week|month|year)s? (prior to|before|after) (.{3,105})';
const timingRequirement = new RegExp(
  `^([a-z][a-z -]{0,63}?) (?:has been|have been|had been|was|were|is|are) (entered into|[a-z-]+) not (earlier|later) than ${duration}$`,
);
const timingDetail = new RegExp(`^([^.!?;,:]{3,100}) ${duration}$`);

function normalizeText(text: string) {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[‐‑–]/g, '-').replace(/\s+/g, ' ').trim().replace(/[.!]$/, '');
}

function literal(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function referenceEvent(text: string) {
  let normalized = text.replace(/^(?:the|a|an) /, '').replace(/[- ]/g, ' ');
  const ending = /^(?:expiration|end|expiry) of (?:the )?(.+) (?:period|term|window)$/.exec(normalized);
  const deadline = /^(.+) (?:deadline|expiration)$/.exec(normalized);
  if (ending || deadline) {
    // Numeric descriptors of a period only. Other deadlines may name different events.
    const span = readingCopy((ending ?? deadline)![1]);
    if (/^\d+ (?:day|week|month|year)s?$/.test(span)) normalized = span.replace(/s$/, '') + ' period deadline';
  }
  return normalized;
}

const dayIntervals: Readonly<Record<string, readonly [number, number]>> = {
  day: [1, 1], week: [7, 7], month: [28, 31], year: [365, 366],
};

function offsets(value: number, unit: string, direction: string, sameUnit: boolean) {
  const [minimum, maximum] = sameUnit ? [1, 1] : dayIntervals[unit];
  return direction === 'after' ? [value * minimum, value * maximum] : [-value * maximum, -value * minimum];
}

function matchingAct(subject: string, pastVerb: string, detail: string) {
  const namedSubject = subject.replace(/^(?:the|a|an|such) /, '');
  const actors = '(?:i|we|the parties|both of us)';
  const object = `(?:the |a |an |our |my )?${literal(namedSubject)}`;
  if (!/^(?:it|they)$/.test(subject)) {
    const explicit = new RegExp(`^(?:${actors} ${literal(pastVerb)} ${object}|${object} (?:was|were) ${literal(pastVerb)})$`);
    if (explicit.test(detail)) return true;
  }
  // Signing by the parties can establish timing for an explicitly named agreement.
  if (pastVerb !== 'entered into' || !/^(?:it|agreement|contract|settlement)$/.test(namedSubject)) return false;
  const document = namedSubject === 'it' ? '(?:agreement|contract|settlement)' : namedSubject;
  return new RegExp(`^(?:we|the parties|both of us) (?:signed|entered into) (?:the |our |an? )?(?:stand-alone |separate |written )?${document}$`).test(detail);
}

function classifyTiming(condition: string, detail: string): Decision | undefined {
  const requirement = timingRequirement.exec(readingCopy(condition));
  const measured = timingDetail.exec(readingCopy(detail));
  if (!requirement || !measured) return;
  const [, subject, act, direction, bound, boundUnit, boundRelation, boundEvent] = requirement;
  const [, actualAct, amount, unit, relation, event] = measured;
  if (!matchingAct(subject, act, actualAct) || referenceEvent(boundEvent) !== referenceEvent(event)) return;
  const [boundMin, boundMax] = offsets(Number(bound), boundUnit, boundRelation, unit === boundUnit);
  const [actualMin, actualMax] = offsets(Number(amount), unit, relation, unit === boundUnit);
  if (direction === 'earlier') {
    if (actualMin >= boundMax) return 'met';
    if (actualMax < boundMin) return 'unmet';
  } else {
    if (actualMax <= boundMin) return 'met';
    if (actualMin > boundMax) return 'unmet';
  }
}

const documentRequirement = /^(signs|submits|presents|files|provides|furnishes|obtains) (?:an? |the )((?:[a-z-]+ ){0,4}(?:statement|affidavit|application|certificate|authorization|permit|notice|declaration|form|agreement|document|request|record))( (?:that|stating|confirming|for) [^.!?;,:]{4,105})?$/;
const verbalOnly = /^(?:i|we) (?:only|just) (?:told|spoke to|notified|informed) [a-z' -]{2,65} (?:verbally|orally|by phone)$/;

function classifyDocument(condition: string, detail: string): Decision | undefined {
  const required = documentRequirement.exec(condition);
  if (!required) return;
  const [, verb, object, qualification = ''] = required;
  const action = verb.replace(/(sh)es$|s$/, '$1');
  const past = action.endsWith('e') ? action + 'd' : action === 'submit' ? 'submitted' : action + 'ed';
  const subject = '(?:i|we|the applicant|the person|the customer)';
  const written = `(?:an? |the |any )${literal(object)}`;
  const negative = `(?:(?:did not|didn't) ${literal(action)}|(?:have not|haven't|never) ${literal(past)})`;
  const rejected = new RegExp(`^${subject} ${negative} ${written}(?:${literal(qualification)})?$`);
  const fulfilled = new RegExp(`^${subject} (?:have )?${literal(past)} ${written}${literal(qualification)}$`);
  let result: Decision | undefined;
  for (const statement of detail.split(/\. +/)) {
    if (verbalOnly.test(statement)) continue;
    const decision = rejected.test(statement) ? 'unmet' : fulfilled.test(statement) ? 'met' : undefined;
    if (!decision || (result && result !== decision)) return;
    result = decision;
  }
  return result;
}

/** Classify only the stated predicate. The caller separately verifies its source and applicability. */
export function classifyPredicateDetail(condition: string, detail: string): Decision | undefined {
  if (detail.length > 180 || condition.length > 165 || /[\r\n]/.test(detail)) return;
  const fact = normalizeText(detail);
  if (uncertain.test(fact)) return;
  const predicate = normalizeText(condition);
  return classifyTiming(predicate, fact) ?? classifyDocument(predicate, fact);
}
