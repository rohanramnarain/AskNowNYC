import type { EvidencePassage, Excerpt } from './grounding';
import type { ReviewedReply } from './reviewed-evidence';
import { findReviewedExcerpt, reviewedAnswer, reviewedClarification, reviewedInsufficient } from './reviewed-evidence';

const busStopClause = /\(3\) Bus stop\. No person shall stand or park a vehicle other than an authorized bus in its assigned bus stop when any such stop has been officially designated and appropriately posted except that the operator of a vehicle may temporarily stand therein for the purpose of expeditiously receiving and discharging passengers provided such standing does not interfere with any bus about to enter or leave such stop\./i;
const hydrantClause = /\(2\) Hydrants\. Within fifteen feet of a fire hydrant, unless otherwise indicated by signs, or parking meters, except that during the period from sunrise to sunset if standing is not otherwise prohibited, the operator of a passenger car may stand the vehicle alongside a fire hydrant provided that the operator remains in the operator's seat ready for immediate operation of the vehicle at all times and starts the motor of the car on hearing the approach of fire apparatus, and provided further, that the operator shall immediately remove the car from alongside the fire hydrant when instructed to do so by any member of the police, fire, or other municipal department acting in his\/her official capacity\./i;
const infantContainerClause = /\(d\) Prohibition on glass\. Glass bottles or other glass containers are prohibited in parks\.[^.]+\.[^.]+\. This subdivision \(d\) shall not apply to glass bottles or containers used in the care and feeding of infant children\./i;

const vehicle = /\b(?:cars?|vehicles?|drivers?)\b/i;
const receivingPassenger = /\b(?:pick(?:ing)?[ -]up|pick (?:them|him|her|someone) up|drop(?:ping)?[ -]off|drop (?:them|him|her|someone) off|(?:let|letting) (?:them|him|her|someone) (?:in|out)|(?:hop(?:ping)?|jump(?:ing)?|get(?:ting)?) (?:in(?:to)?|out(?: of)?)|(?:receiv|discharg)(?:e|ing) passengers?)\b/i;
const standingOrParking = /\b(?:stop(?:ping)?|park(?:ing)?|stand(?:ing)?|pull(?:ing)? (?:over|up))\b/i;
const uncertain = /\b(?:maybe|possibly|not sure|unsure|might|don't know|do not know|could be)\b/i;

function publicSpaceTopic(question: string) {
  if (/\b(?:at|in|into|inside|within) (?:[a-z-]+ ){0,6}bus stop\b/i.test(question) && vehicle.test(question) && receivingPassenger.test(question)
    && !/\b(?:tickets?|fines?|signage requirements?|bus lanes?)\b/i.test(question)) return 'bus-stop';
  if (/\bfire hydrants?\b/i.test(question) && vehicle.test(question) && standingOrParking.test(question)
    && !/\b(?:tickets?|fines?|permits?|tow(?:ed|ing)?)\b/i.test(question)) return 'hydrant';
  if (/\bparks?\b/i.test(question) && /\bglass\b/i.test(question) && /\b(?:bottles?|containers?)\b/i.test(question)
    && /\b(?:infants?|bab(?:y|ies)|formula|\d{1,2}[- ]month[- ]old|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven)[- ]month[- ]old)\b/i.test(question)
    && !/\b(?:beer|wine|liquor|alcohol|vodka|spirits)\b/i.test(question)) return 'infant-container';
}

export function reviewedPublicSpaceSourceId(question: string) {
  const [initial] = question.split(/\r?\n/, 1);
  const topic = publicSpaceTopic(initial);
  if (topic === 'bus-stop') return 'rules-0-0-0-63770-15';
  if (topic === 'hydrant') return 'rules-0-0-0-63770-23';
  if (topic === 'infant-container') return 'rules-0-0-0-87750-7';
}

function yesNo(detail: string) {
  if (/^yes[.!]?$/i.test(detail)) return true;
  if (/^no[.!]?$/i.test(detail)) return false;
}

const confirmsBusObstruction = /\b(?:would|will) (?:block|obstruct|interfere with) (?:a |an |the |any )?(?:approaching |departing |mta |city )*bus\b|\bbus\b[^.!?]{0,65}\b(?:would|will) (?:not be able to|be unable to) (?:pull in|pull out|(?:enter|leave) (?:the|this) stop)\b/i;
const deniesBusObstruction = /\b(?:(?:would|will) not|wouldn't|won't) (?:block|obstruct|interfere with) (?:a |an |the |any )?(?:approaching |departing |mta |city )*bus\b/i;
const noBusImminent = /(?:^|[.!?]\s+)no bus(?:es)? (?:is|are|will be) about to (?:enter or leave|pull in or pull out)(?: (?:the|this) stop)?(?:[.!]|$)/i;
const busIsImminent = /(?:^|[.!?]\s+)(?:a|an|the) (?:(?:mta|city) )?bus (?:is|will be) about to (?:enter|leave|pull in|pull out)\b/i;
const promptTransfer = /\b(?:right away|immediately|just long enough|without waiting|as soon as (?:i|we) (?:stop|pull in))\b/i;
const waiting = /\bwait(?:ing)?\b/i;

function busStopAnswer(question: string, detail: string, excerpt: Excerpt): ReviewedReply {
  const direct = detail && yesNo(detail);
  const fact = detail || question;
  const noImminent = noBusImminent.test(fact);
  const contradictory = noImminent && busIsImminent.test(fact);
  const obstructs = direct === true || confirmsBusObstruction.test(fact);
  const clear = direct === false || deniesBusObstruction.test(fact) || noImminent;
  if (obstructs !== clear && !contradictory && !uncertain.test(fact)) {
    if (obstructs) return reviewedAnswer(excerpt,
      'No. The exception for prompt passenger pickup or drop-off at an officially posted bus stop does not apply if you would interfere with a bus about to enter or leave.');
    const rule = 'At an officially posted bus stop, a driver may stop temporarily for prompt passenger pickup or drop-off only if the stop doesn’t interfere with a bus about to enter or leave. The exception does not allow parking or waiting for a passenger to arrive.';
    const prompt = promptTransfer.test(question) && !waiting.test(question);
    return reviewedAnswer(excerpt, prompt ? `Yes, for the immediate pickup or drop-off you described. ${rule}` : rule);
  }
  if (detail) return reviewedInsufficient;
  return reviewedClarification(excerpt, 'does not interfere with any bus about to enter or leave such stop',
    'Would pulling into the stop interfere with a bus about to enter or leave?');
}

const nearbyHydrant = /\b(?:next to|alongside|within (?:15|fifteen) (?:feet|ft)(?: (?:of|from))?) (?:an? |the |this )?fire hydrant\b|\b(?:[1-9]|1[0-4]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen) (?:feet|foot|ft) (?:away )?(?:from|of|to) (?:an? |the |this )?fire hydrant\b/i;
const noSignAllowance = /\b(?:there (?:is|are)|there's) no (?:posted )?(?:signs? or (?:parking )?meters?|(?:parking )?meters? or signs?) (?:allowing|authorizing|permitting) (?:it|stopping|standing|parking)\b/i;
const seated = /\b(?:(?:stay|staying|remain|remaining|sit|sitting) in (?:the |my )?(?:driver's |driver |operator's )?seat|(?:stay|staying|remain|remaining) (?:in|behind) the (?:car|wheel)|ready to (?:move|drive))\b/i;
const nightIsStated = /(?:^|[.!?]\s+)(?:(?:it (?:is|was|would be)|it's|(?:i|we)(?:'ll| will| would) stop) )?(?:already )?(?:after (?:the )?sunset|before (?:the )?sunrise|at midnight)(?=[,.!]|$)/i;
const daylightIsStated = /(?:^|[.!?]\s+)(?:(?:it (?:is|was|would be)|it's|(?:i|we)(?:'ll| will| would) stop) )?(?:between sunrise and sunset|during daylight|the sun is (?:up|still up))(?=[,.!]|$)/i;

function hydrantAnswer(question: string, detail: string, excerpt: Excerpt): ReviewedReply {
  const daylight = detail ? yesNo(detail) : undefined;
  const fact = detail || question;
  const dark = daylight === false || nightIsStated.test(fact);
  const light = daylight === true || daylightIsStated.test(fact);
  const close = nearbyHydrant.test(question) && !/\bnot (?:within|next to|alongside)\b/i.test(question);
  const limit = 'A sign or parking meter can specify otherwise. Otherwise, the rule generally prohibits standing within 15 feet of a fire hydrant.';
  const daytime = 'From sunrise to sunset, a passenger-car driver may stand there if standing is otherwise permitted and they stay in the driver’s seat ready to move, start the car when fire apparatus approaches, and move at once if instructed by an authorized city official.';
  if (dark && !light && !uncertain.test(fact)) {
    const restriction = 'After sunset and before sunrise, the rule prohibits standing within 15 feet of a fire hydrant even if you stay in the driver’s seat ready to move, unless a sign or parking meter allows it.';
    return reviewedAnswer(excerpt, close && noSignAllowance.test(question) ? `No. ${restriction}` : restriction);
  }
  if (light && !dark && !uncertain.test(fact)) return reviewedAnswer(excerpt, `${daytime} ${limit}`);
  if (detail) return reviewedInsufficient;
  if (close && seated.test(question)) {
    return reviewedClarification(excerpt, 'during the period from sunrise to sunset if standing is not otherwise prohibited',
      'Would you stop between sunrise and sunset?');
  }
  return reviewedAnswer(excerpt, `${limit} ${daytime}`);
}

export function reviewedPublicSpace(question: string, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  const [initial, ...details] = question.toLowerCase().replace(/[’‘]/g, "'").split(/\r?\n/).map(part => part.trim());
  const topic = publicSpaceTopic(initial);
  if (!topic) return;
  if (details.length > 1) return reviewedInsufficient;
  const detail = details[0] ?? '';
  if (topic === 'bus-stop') {
    const excerpt = findReviewedExcerpt(passages, '§ 4-08', busStopClause, '34');
    return excerpt ? busStopAnswer(initial, detail, excerpt) : reviewedInsufficient;
  }
  if (topic === 'hydrant') {
    const excerpt = findReviewedExcerpt(passages, '§ 4-08', hydrantClause, '34');
    return excerpt ? hydrantAnswer(initial, detail, excerpt) : reviewedInsufficient;
  }
  const excerpt = findReviewedExcerpt(passages, '§ 1-04', infantContainerClause, '56');
  return excerpt ? reviewedAnswer(excerpt, 'Yes, if the bottle is for the baby’s care or feeding. NYC parks generally ban glass bottles and containers, but this rule expressly exempts those used for infant care and feeding.') : reviewedInsufficient;
}
