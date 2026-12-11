import type { EvidencePassage } from './grounding';
import type { ReviewedReply } from './reviewed-evidence';
import { readingCopy } from './quantities';
import { findReviewedExcerpt, reviewedAnswer, reviewedClarification, reviewedInsufficient } from './reviewed-evidence';

const bagReceipt = /Any sales slip, invoice, receipt or other statement of price furnished by a person required to collect tax to a customer shall separately state and make payable the paper carryout bag reduction fee and shall state the number of paper carryout bags provided to the customer\./i;
const catchBasinCleanup = /Every owner, lessee, tenant, occupant or person in charge of any building or premises shall[^.]+\. Such persons shall also remove garbage, refuse, rubbish, litter, debris and other offensive material between the curbstone abutting the building or premises and the roadway area extending one and one-half feet from the curbstone into the street[^.]+\. Such persons shall not, however, be responsible for cleaning the garbage, refuse, rubbish, litter, debris and other offensive material which accumulates at catch basins located within the one and one-half foot distance from the curbstone into the street\./i;
const bedbugPosting = /For each multiple dwelling, the department shall make the information contained in the most recent electronic form submitted pursuant to subdivision a of this section, including the date such form was submitted, publicly available on its website no later than 30 days after receipt of such form\./i;
const radiatorReply = /Upon receipt of such notice, the occupant shall have the responsibility to deliver by February 15 of that year, a written response to the owner indicating whether or not a child under the age of 6 resides therein\./i;
const residentialDistance = 'more than three hundred feet from any building that is lawfully occupied for residential use';
const lawnCare = /No person shall operate or use or cause to be operated or used any lawn care device:[\s\S]+?At any time in such a way as to create an unreasonable noise\.[\s\S]+?The provisions of paragraph \(1\) of this subdivision shall not apply to an employee of the department of parks and recreation or an agent or contractor of the department of parks and recreation who operates or uses or causes to be operated or used any lawn care device between the hours of seven a\.m\. and eight a\.m\. in any location more than three hundred feet from any building that is lawfully occupied for residential use\. The distance of three hundred feet shall be measured in a straight line from the point on the exterior wall of such building nearest to any point in the location at which such lawn care device is operated or used or caused to be operated or used\./i;
const moldSurface = 'except when such mold is present on tile or grout';
const moldViolation = /The presence of visible mold in any room in a dwelling unit in a multiple dwelling shall constitute an indoor mold hazard violation as provided in this section, except when such mold is present on tile or grout: 1\. The presence of visible mold in an amount measuring in total less than ten square feet in a room within a dwelling unit shall constitute a non-hazardous violation\. 2\. The presence of visible mold in an amount measuring in total between ten square feet and thirty square feet in a room within a dwelling unit shall constitute a hazardous violation\./i;
const immediatelyHazardousMold = /4\. The presence of visible mold in an amount measuring in total greater than or equal to thirty square feet in a room within a dwelling unit, shall constitute an immediately hazardous violation\./i;
const animalNoise = /No person having charge, care, custody, or control of any animal shall cause or permit such animal to cause unreasonable noise including, but not limited to, any sound that is plainly audible at any location within any residential receiving property as set forth below: \(a\) At or after 7 a\.m\. and before 10 p\.m\., continuously for a period of 10 minutes or more\. \(b\) At or after 10 p\.m\. and before 7 a\.m\., continuously for a period of 5 minutes or more\./i;
const holidayWindow = 'On the day of Asian Lunar New Year';
const flowerSale = /On the day of Asian Lunar New Year, as defined in section 19-163 of the administrative code, and during the seven days prior to such day, any person may sell plants and flowers for the purpose of celebrating Asian Lunar New Year without first securing a license pursuant to the provisions of this subchapter\. Notwithstanding the above, any individual selling plants and flowers pursuant to this subdivision must comply with all other applicable provisions of this subchapter\./i;
const transitRetention = /every employer with twenty or more full-time employees in the city of New York shall offer full-time employees the opportunity to use pre-tax earnings to purchase qualified transportation fringe benefits, other than qualified parking,[^.]+provided that in the event that such employer's number of full-time employees is reduced to less than twenty, any employee eligible to be provided such opportunity prior to the employee reduction shall continue to be provided such opportunity for the duration of such employee's employment with such employer\./i;

function lawnCareReply(question: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  if (!/\b(?:parks department|department of parks|city parks employee)\b/i.test(question)
    || !/\b(?:lawn\s*(?:care|equipment|mower)|(?:lawn)?mowers?|leaf blowers?)\b/i.test(question)
    || !/\b(?:weekday|monday|tuesday|wednesday|thursday|friday)s?\b/i.test(question)
    || !/\b7(?::[0-5]\d)?\s*(?:a\.?m\.?|(?:on a weekday )?in the morning|on a weekday morning)\b/i.test(question)) return;
  const excerpt = findReviewedExcerpt(passages, '§ 24-242', lawnCare);
  if (!excerpt) return reviewedInsufficient;
  if (!detail) return reviewedClarification(excerpt, residentialDistance,
    'How far was the equipment from the nearest lawfully occupied residential building, measured in a straight line from its exterior wall?');
  const measurement = /^(?:the site|the equipment|it) (?:is|was) (?:exactly )?(\d+(?:\.\d+)?) (?:feet|ft) in a straight line from (?:the exterior wall of )?the (?:nearest|closest) lawfully occupied residential building[.!]?$/i.exec(detail);
  if (!measurement) return reviewedInsufficient;
  const applies = Number(measurement[1]) > 300;
  const lead = applies ? 'That distance meets the Parks exception to the weekday start time.'
    : 'That distance does not qualify for the Parks exception to the 8 a.m. weekday start time.';
  return reviewedAnswer(excerpt, `${lead} From 7 to 8 a.m. the exception requires more than 300 feet from the nearest lawfully occupied residential building. The separate rule against unreasonable noise still applies.`);
}

function moldReply(question: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  if (!/\bvisible mold\b/i.test(question) || !/\b(?:(?:my|our)|inside the) (?:NYC )?(?:apt\.?|apartment)\b/i.test(question)
    || !/\bmultiple dwelling\b/i.test(question) || !/\b(?:violation|hazardous)\b/i.test(question)) return;
  const area = /\b(\d+(?:\.\d+)?) (?:square feet|sq\.?\s*ft\.?)\b/i.exec(question)?.[1];
  if (!area || Number(area) < 10) return;
  const excerpt = findReviewedExcerpt(passages, '§ 27-2017.3', moldViolation);
  if (!excerpt) return reviewedInsufficient;
  const onlyTile = /^(?:all of the (?:visible )?mold (?:is|was) on |(?:the )?(?:visible )?mold (?:is|was) only on |only on )?(?:bathroom )?(?:tile(?: and grout| or grout)?|grout)(?: only)?[.!]?$/i;
  const otherSurface = /^(?:all of )?the (?:visible )?mold (?:is|was) (?:(?:only|all) )?on (?:an? |the )?(?:painted (?:[a-z]+ )?(?:walls?|ceiling|drywall)|drywall|wood|plaster)[.!]?$/i;
  const supplied = (detail ?? question.split(/(?<=[.!?])\s+/).find(part => {
    const surface = part.replace(/ inside (?:my|our) (?:NYC )?apartment in a multiple dwelling[.!]?$/i, '');
    return onlyTile.test(part) || otherSurface.test(surface);
  }))?.replace(/ inside (?:my|our) (?:NYC )?apartment in a multiple dwelling[.!]?$/i, '');
  if (!supplied) return reviewedClarification(excerpt, moldSurface, 'What surface is the visible mold on?');
  if (onlyTile.test(supplied)) return reviewedAnswer(excerpt,
    'This indoor mold violation does not apply when all of the mold is on tile or grout. The cited exception concerns the violation classification. The section does not determine whether that mold is safe.');
  if (!otherSurface.test(supplied)) return reviewedInsufficient;
  if (Number(area) >= 30) {
    const immediate = findReviewedExcerpt(passages, '§ 27-2017.3', immediatelyHazardousMold);
    return immediate ? reviewedAnswer(immediate,
      'In a room inside the apartment, 30 square feet or more of visible mold on the surface you described meets the immediately hazardous classification.') : reviewedInsufficient;
  }
  return reviewedAnswer(excerpt,
    'The cited rule classifies at least 10 and less than 30 square feet of visible mold in one room of a unit in a multiple dwelling as a hazardous violation when it is on a surface other than tile or grout.');
}

function animalNoiseReply(question: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  if (!/\b(?:animal|dogs?|barking)\b/i.test(question)
    || !/\b(?:inside|within|from) (?:my|our) (?:NYC )?(?:apartment|home|house)\b/i.test(question)
    || !/\b(?:plainly (?:audible|hear)|noise threshold)\b/i.test(question)) return;
  const clocks = new Set([...question.matchAll(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b/gi)]
    .map(([, hour, minute, meridiem]) => (Number(hour) % 12 + (meridiem.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(minute ?? 0)));
  if (!clocks.size && /\bmidnight\b/i.test(question)) clocks.add(0);
  if (clocks.size !== 1) return;
  const [start] = clocks;
  const daytime = start >= 7 * 60 && start < 22 * 60;
  const minimum = daytime ? 10 : 5;
  const period = daytime ? 'From 7 a.m. until 10 p.m.' : 'From 10 p.m. until 7 a.m.';
  const excerpt = findReviewedExcerpt(passages, '§ 24-235', animalNoise);
  if (!excerpt) return reviewedInsufficient;
  const duration = /\b(\d+(?:\.\d+)?) minutes? (?:continuous|consecutive|uninterrupted)\b/i;
  const normalizeDuration = (text: string) => readingCopy(text.replace(/ (continuous|consecutive|uninterrupted) (minutes?)/gi, ' $2 $1'));
  const durationText = question.split(/(?<=[.!?])\s+/).find(sentence => duration.test(normalizeDuration(sentence)));
  const original = durationText && !/\b(?:not|never|around|maybe|roughly|at most|less than)\b|n['’]t\b/i.test(durationText)
    ? duration.exec(normalizeDuration(durationText)) : null;
  if (!detail && !original) return reviewedClarification(excerpt, `continuously for a period of ${minimum} minutes or more`,
    'For how many minutes was the animal plainly audible inside your apartment without a break?');
  const measured = detail
    ? normalizeDuration(detail).match(/^(?:it was plainly audible inside (?:my|our) apartment for )?(?:exactly )?(\d+(?:\.\d+)?) minutes? (?:continuous|consecutive|uninterrupted)(?: without a break)?[.!]?$/i)
    : original;
  if (!measured) return reviewedInsufficient;
  const length = Number(measured[1]);
  const nextWindow = daytime ? 22 * 60 : start >= 22 * 60 ? 31 * 60 : 7 * 60;
  if (start + length > nextWindow) return reviewedInsufficient;
  const lead = length >= minimum ? 'That duration meets the stated threshold on the facts you gave.'
    : 'That duration falls below the stated threshold for that time of day. The rule also covers other unreasonable noise.';
  return reviewedAnswer(excerpt, `${lead} ${period}, the sound must be plainly audible within a residential receiving property for at least ${minimum} continuous minutes to meet this threshold.`);
}

function seasonalFlowers(question: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  if (!/\b(?:sell\w*|vend\w*)\b/i.test(question) || !/\b(?:flowers?|plants?)\b/i.test(question) || !/\b(?:Asian )?Lunar New Year\b/i.test(question)
    || !/\b(?:licen[cs]e|exception|exempt\w*)\b/i.test(question)) return;
  const excerpt = findReviewedExcerpt(passages, '§ 20-458', flowerSale);
  if (!excerpt) return reviewedInsufficient;
  const relativeDate = /\b(\d+) (?:calendar )?days? before (?:Asian )?Lunar New Year\b/i;
  const phrase = readingCopy((detail ?? question).replace(/\bcalendar (days?)\b/gi, '$1'));
  const days = relativeDate.exec(phrase)?.[1];
  const holiday = /\bon (?:the (?:day|date) of )?(?:Asian )?Lunar New Year(?: itself)?[.!]?$/i.test(phrase);
  if (!detail && days === undefined && !holiday) return reviewedClarification(excerpt, holidayWindow,
    'Is the sale on Asian Lunar New Year itself? If it’s before the holiday, how many days before?');
  if ((!holiday && days === undefined) || /\b(?:maybe|around|roughly|possibly|not sure)\b/i.test(phrase)) return reviewedInsufficient;
  const lead = holiday || Number(days) <= 7 ? 'That date falls within the licensing exception.'
    : 'That date falls outside this licensing exception.';
  return reviewedAnswer(excerpt, `${lead} The exception covers only plants and flowers sold to celebrate Asian Lunar New Year, on the holiday or during the seven days before it. Other applicable vending requirements still apply.`);
}

export function reviewedNeighborhood(question: string, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  const [initial, ...replies] = question.split('\n');
  const detail = replies.length ? replies.join(' ').trim() : undefined;
  if (/\b(?:paper|carryout)\s+(?:shopping\s+|carryout\s+)?bags?\b/i.test(initial) && /\breceipts?\b/i.test(initial)
    && /\b(?:separat\w*|number of|how many|itemiz\w*|list|show|state)\b/i.test(initial)) {
    const excerpt = findReviewedExcerpt(passages, '§ 16-491', bagReceipt);
    return excerpt ? reviewedAnswer(excerpt, 'A seller required to collect sales tax must show the paper carryout bag fee separately on the receipt and state how many paper carryout bags it provided.') : reviewedInsufficient;
  }
  if (/\b(?:storm drain|catch basin)\b/i.test(initial) && /\b(?:litter|trash|debris|garbage)\b/i.test(initial)
    && /\b(?:clean|pick up|remove)\b/i.test(initial) && /\b(?:curb|curbside|curbstone)\b/i.test(initial)) {
    const excerpt = findReviewedExcerpt(passages, '§ 16-118', catchBasinCleanup);
    return excerpt ? reviewedAnswer(excerpt, 'The building’s curbside cleanup duty excludes litter that collects at a catch basin within 1½ feet of the curb into the street. The duty to clean the surrounding curbside strip still applies.') : reviewedInsufficient;
  }
  if (/\bbed\s?bugs?\b/i.test(initial) && /\b(?:annual|report|filed)\b/i.test(initial)
    && /\b(?:make|publish|post)\b[^.!?]{0,95}\b(?:public|website)\b|\bmake (?:it|the report) available\b/i.test(initial)
    && /\b(?:how long|deadline|when)\b/i.test(initial)) {
    const excerpt = findReviewedExcerpt(passages, '§ 27-2018.2', bedbugPosting);
    return excerpt ? reviewedAnswer(excerpt, 'For a multiple dwelling, the department has 30 days after receiving the form to post the most recent report information on its website. That includes the date the form was submitted.') : reviewedInsufficient;
  }
  if (/\b(?:steam )?radiators?\b/i.test(initial) && /\b(?:notice|reply|response)\b/i.test(initial)
    && /\b(?:when|due|deadline)\b/i.test(initial) && /\b(?:child|children)\b/i.test(initial)) {
    const excerpt = findReviewedExcerpt(passages, '§ 27-2056.24', radiatorReply);
    return excerpt ? reviewedAnswer(excerpt,
      'Your written reply to the owner is due by February 15 of that year. Say whether a child under six lives in the unit.') : reviewedInsufficient;
  }
  if (/\bpre-?tax (?:transit|transportation) benefits?\b/i.test(initial)
    && /\b(?:already (?:eligible|qualified)|previously (?:eligible|qualified))\b/i.test(initial)
    && /\b(?:shr[ua]nk|fell|drop\w*|decreas\w*|reduc\w*)\b/i.test(initial)) {
    const excerpt = findReviewedExcerpt(passages, '§ 20-926', transitRetention);
    return excerpt ? reviewedAnswer(excerpt,
      'When a covered employer drops below 20 full-time employees, someone who was already eligible keeps the option to use pre-tax earnings for qualified transit benefits while employed by the same employer. Qualified parking is excluded.') : reviewedInsufficient;
  }
  return lawnCareReply(initial, detail, passages) ?? moldReply(initial, detail, passages)
    ?? animalNoiseReply(initial, detail, passages) ?? seasonalFlowers(initial, detail, passages);
}
