import type { EvidencePassage } from './grounding';
import { findReviewedExcerpt, reviewMatchingClauses, reviewedAnswer, reviewedClarification, reviewedInsufficient, uncertainDetail,
  type ReviewedRule } from './reviewed-evidence';

const curbCleanup = /Every owner, lessee, tenant, occupant or person in charge of any building or premises shall[^.]+\. Such persons shall also remove garbage, refuse, rubbish, litter, debris and other offensive material between the curbstone abutting the building or premises and the roadway area extending one and one-half feet from the curbstone into the street[^.]+\. Such persons shall not, however, be responsible for cleaning the garbage, refuse, rubbish, litter, debris and other offensive material which accumulates at catch basins located within the one and one-half foot distance from the curbstone into the street\./i;
const takeoutItems = /\b(?:utensils?|forks?|spoons?|chopsticks?|condiment packets?|napkins?|extra (?:eating )?containers?)\b/i;
const restaurant = /\b(?:food service|restaurants?|sandwich shops?|take[- ]?(?:out|away) (?:counter|shop))\b/i;
const takeoutRule = /No food service establishment shall provide eating utensils, condiment packets, napkins, or extra eating containers to a take-away customer,[\s\S]*?unless such customer requests eating utensils, condiment packets, napkins, or extra eating containers\. A food service establishment maintaining a self-service station at which such items are offered shall not be a violation of this subdivision\./i;
const bagExemption = /the paper carryout bag reduction fee imposed pursuant to section 16-491 shall not apply to any customer using the supplemental nutritional assistance program, special supplemental nutrition program for women, infants and children, or any successor programs used as full or partial payment for the items purchased\./i;

const rules: readonly ReviewedRule[] = [
  { topic: [takeoutItems, /\b(?:delivery apps?|food delivery (?:service|platform)|ordering apps?)\b/i, /\b(?:default|automatic\w*|pre[- ]?select\w*|checks? the box|opt[- ]out|pre[- ]?check\w*)\b/i],
    clauses: [{ citation: '§ 16-402', excerpt: /Third-party food delivery services shall provide options to allow a customer to request eating utensils, condiment packets, napkins, and extra eating containers[\s\S]*?The default selected option shall be that no eating utensils, condiment packets, napkins, or extra eating containers are requested\./i,
      summary: 'A third-party app must default to no utensils, condiment packets, napkins, or extra containers. If the restaurant offers them, the app must give the customer a clear way to request them.' }] },
];

function treeCollection(question: string, passages: readonly EvidencePassage[]) {
  if (!/\bchristmas[- ]trees?\b/i.test(question) || !/\b(?:curbside|dsny|sanitation|collect\w*|recycl\w*)\b/i.test(question)
    || !/\b(?:weeks?|january|minimum|require\w*|law)\b/i.test(question)
    || /\b(?:today|tomorrow|my block|right now|which day|what dates|exact date|my address)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 16-309', /The commissioner shall establish and implement a curbside collection system for Christmas trees during a minimum of two weeks in January of each year and provide for the composting or recycling of the Christmas trees the department collects or receives for disposal\./i);
  return source ? reviewedAnswer(source, 'NYC must provide curbside Christmas tree collection for at least two weeks each January and compost or recycle the trees the department collects or receives for disposal.') : reviewedInsufficient;
}

function cleanup(question: string, passages: readonly EvidencePassage[]) {
  const drain = /\b(?:catch basins?|storm drains?)\b/i.test(question);
  const roadway = /\b(?:roadway|gutter|into the street|at the curb)\b/i.test(question);
  if (!(drain || roadway) || !/\b(?:clean\w*|litter|trash|garbage|debris)\b/i.test(question) || !/\b(?:curb\w*|sidewalk|gutter)\b/i.test(question)
    || (!drain && !/\b(?:buildings?|rowhouses?|storefronts?|rentals?|owners?|managers?|premises)\b/i.test(question))
    || /\b(?:vacant lot|fallen trees?|flood\w*|sewage|unclog|blocked drain|tickets?|fines?)\b|\bsweep\w*\b[^.!?]{0,65}\binto\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 16-118', curbCleanup);
  if (!source) return reviewedInsufficient;
  const distance = 'The cleanup duty includes the first 18 inches of roadway from the curb.';
  const exception = 'Litter that accumulates at catch basins in that strip is exempt from the building’s cleanup duty.';
  return reviewedAnswer(source, drain ? `${exception} ${distance}` : `${distance} ${exception}`);
}

function takeaway(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!takeoutItems.test(question) || !restaurant.test(question) || !/\b(?:take[- ]?(?:out|away)|self[- ]serv(?:e|ice))\b/i.test(question)
    || /\b(?:apps?|courier|delivery service|fines?|violations?)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 16-402', takeoutRule);
  if (!source) return reviewedInsufficient;
  if (/\bself[- ]serv(?:e|ice)\b/i.test(question) && !/\b(?:no|without) (?:a )?self[- ]serv(?:e|ice)\b/i.test(question)) {
    return reviewedAnswer(source, 'Yes. A self-service station where takeout customers pick up these items themselves is allowed. Staff can hand out or pack the items when the customer requests them.');
  }
  const fact = detail ?? question;
  if (!uncertainDetail.test(fact)) {
    if (/^no[.!]?$/i.test(fact) || /\b(?:didn['’]t|did not|never|without (?:a |the customer['’]s )?) (?:ask|request)\b|\b(?:asked for|requested) nothing\b/i.test(fact)) {
      return reviewedAnswer(source, 'Staff cannot include the items with takeout unless the customer requests them. Customers can still take them from a self-service station.');
    }
    if (/^yes[.!]?$/i.test(fact) || /\b(?:customer|they) (?:explicitly )?(?:requested|asked for)\b/i.test(fact)) {
      return reviewedAnswer(source, 'Yes. When the customer requests these items, the restaurant can include them with the takeout order.');
    }
  }
  return detail ? reviewedInsufficient : reviewedClarification(source, 'unless such customer requests',
    'What did the customer request? Did they ask for the items you plan to include?');
}

function bagPayment(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!/\bpaper (?:carryout |shopping )?bags?\b/i.test(question) || !/\b(?:fees?|charge\w*|exempt\w*)\b/i.test(question)
    || !/\b(?:snap|wic|benefits? card|nutrition assistance|food stamps?)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 16-492', bagExemption);
  if (!source) return reviewedInsufficient;
  const fact = detail ?? question;
  const program = /\b(?:snap|wic|food stamps?)\b/i;
  if (!uncertainDetail.test(fact) && program.test(fact) && !/\b(?:not|didn['’]t|did not|without|none of|no)\b/i.test(fact)
    && /\b(?:paid|used|buy|payment|with|using)\b/i.test(fact)) {
    return reviewedAnswer(source, 'The NYC paper carryout bag fee does not apply when SNAP or WIC is used as full or partial payment for the goods. Using another payment method for the rest does not remove the exemption.');
  }
  return detail ? reviewedInsufficient : reviewedClarification(source, 'used as full or partial payment',
    'Which program did you use to pay for groceries, SNAP, WIC, or a different benefit?');
}

export function reviewedSanitation(question: string, passages: readonly EvidencePassage[]) {
  const [query, detail, extra] = question.trim().split(/\r?\n/);
  if (extra !== undefined) return;
  return takeaway(query, detail, passages) ?? bagPayment(query, detail, passages)
    ?? (detail ? undefined : cleanup(query, passages) ?? treeCollection(query, passages) ?? reviewMatchingClauses(query, passages, rules));
}
