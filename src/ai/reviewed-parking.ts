import type { EvidencePassage } from './grounding';
import { findReviewedExcerpt, reviewMatchingClauses, reviewedAnswer, reviewedClarification, reviewedInsufficient, uncertainDetail,
  type ReviewedRule } from './reviewed-evidence';

const doubleParking = /\(1\) Double parking\. On the roadway side of a vehicle stopped, standing, or parked at the curb, except a person may stand a commercial vehicle[\s\S]*?for no more than 20 minutes, while actively engaged in loading or unloading[\s\S]*?there is no unoccupied parking space or designated loading zone on the same side of the street within the same block that can be used for such standing[\s\S]*?leave fewer than 10 feet of roadway width available for the free movement of vehicular traffic\./i;
const drivewayParking = /\(2\) Driveways\. In front of a public or private driveway, except that it shall be permissible for the owner, lessor or lessee[\s\S]*?registered to him\/her at that address[\s\S]*?such lot does not contain more than two dwelling units[\s\S]*?the parking, stopping or standing of motor vehicles\./i;
const ramp = /\(7\) Pedestrian ramps\. Alongside or in a manner which obstructs a curb area[\s\S]*?at a marked or unmarked crosswalk[\s\S]*?A person may stop, stand or park[\s\S]*?a pedestrian ramp not located within such crosswalk, unless otherwise prohibited\./i;

const rules: readonly ReviewedRule[] = [
  { topic: [/\b(?:alternate[- ]side|asp)\b/i, /\bdiwali\b/i], exclude: /\b(?:today|tomorrow|this year|what date|what day is)\b/i,
    clauses: [{ citation: '§ 19-163', excerpt: /All alternate side of the street parking rules shall be suspended on the following holidays:[\s\S]*?the Hindu festival of Diwali on the day that Lakshmi Puja is observed/i,
      summary: 'NYC suspends alternate-side parking for Diwali on the day Lakshmi Puja is observed. The Diwali provision does not suspend it for the whole festival.' }] },
  { topic: [/\btaxi stands?\b/i, /\b(?:pick ?up|picking up|drop ?off|passengers?|park|wait|pull)\b/i],
    exclude: /\b(?:relief stand|for[- ]hire stand|where (?:can|is|are)|ticket|fine)\b/i,
    clauses: [{ citation: '§ 4-08', title: '34', excerpt: /\(1\) Taxi stand\. No person shall stand or park a vehicle other than a taxi[\s\S]*?temporarily stand therein for the purpose of expeditiously receiving and discharging passengers provided such standing does not interfere with any taxi about to enter or leave such zone\./i,
      summary: 'A private car can make a temporary stop at an officially posted taxi stand for prompt pickup or drop-off when the passenger is ready and the car won’t interfere with a taxi entering or leaving. You cannot park there and wait for a passenger.' }] },
  { topic: [/\b(?:park\w*|stand\w*|stop\w*)\b/i, /\b(?:one[- ]way|two[- ]way)\b/i, /\b(?:wrong (?:direction|way)|facing|against traffic)\b/i],
    clauses: [{ citation: '§ 4-08', title: '34', excerpt: /\(1\) Wrong way parking prohibited\.[\s\S]*?On a one-way roadway such vehicle shall be facing in the direction of authorized traffic movement; on a two-way roadway such vehicle shall be facing in the direction of authorized traffic movement on that portion of the roadway on which the vehicle rests\./i,
      summary: 'When parking parallel on a one-way street, face the direction of authorized traffic. On a two-way street, face the direction traffic is allowed to travel on your side of the roadway.' }] },
];

function doublePark(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!/\bdouble[- ]park\w*\b/i.test(question) || /\b(?:tickets?|fines?|appeal|emergency vehicles?)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 4-08', doubleParking, '34');
  if (!source) return reviewedInsufficient;
  if (/\b(?:personal|private|noncommercial|non-commercial) (?:car|vehicle|van)\b/i.test(question)) {
    return reviewedAnswer(source, 'No. A personal car cannot double park to unload. This exception is limited to a commercial vehicle that meets the listed conditions.');
  }
  if (!/\bcommercial\b/i.test(question) || !/\b(?:load|unload|deliver|pickup|service call)\w*\b/i.test(question)) return;
  const fact = detail ?? question;
  const sameSide = /\b(?:same|this) side\b/i.test(fact) && /\bblock\b/i.test(fact);
  const unavailable = /\b(?:neither|no|without) (?:an? )?(?:usable |legal |unoccupied )?(?:parking )?(?:space|spot)s? (?:or|nor) (?:a )?(?:designated |usable )?loading zones?\b/i.exec(fact);
  const remaining = unavailable ? fact.replace(unavailable[0], '') : fact;
  const available = /\b(?:usable|available|empty|open|unoccupied) (?:legal |parking |designated )?(?:spaces?|spots?|loading zones?)\b/i.test(remaining);
  if (sameSide && !uncertainDetail.test(fact)) {
    if (available && unavailable) return reviewedInsufficient;
    if (unavailable) return reviewedAnswer(source, 'That meets the parking-availability condition. The delivery exception still requires active loading for no more than 20 minutes where parking is permitted, at least 10 feet of roadway clearance, no blockage of the only lane in that direction, and compliance with other traffic rules.');
    if (available && !/\b(?:no|not|isn['’]t) (?:an? )?(?:usable|available|empty|open|unoccupied)\b/i.test(fact)) {
      return reviewedAnswer(source, 'No. The delivery exception does not apply when a usable parking space or designated loading zone is available on the same side of the same block.');
    }
  }
  return detail ? reviewedInsufficient : reviewedClarification(source, 'no unoccupied parking space or designated loading zone on the same side of the street within the same block',
    'What was available on the same side of that block, a usable parking space, a designated loading zone, or neither?');
}

function privateDriveway(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!/\bprivate driveway\b/i.test(question) || !/\b(?:park\w*|leave)\b/i.test(question)
    || !/\b(?:owner|own|rent\w*|lease\w*|lessee|lessor)\b/i.test(question) || /\b(?:tows?|tow\w+|ticket\w*|unusable)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 4-08', drivewayParking, '34');
  if (!source) return reviewedInsufficient;
  const fact = detail ?? question;
  const elsewhere = /\bregistered[^.!?]{0,30}\b(?:different|another) address\b/i.test(fact);
  const atProperty = /\bregistered to (?:me|the (?:owner|lessor|lessee)) at (?:that|the same|this) address\b/i.test(fact) && !/\b(?:not|never) registered\b/i.test(fact);
  if (!uncertainDetail.test(fact)) {
    if (elsewhere && atProperty) return reviewedInsufficient;
    if (elsewhere) {
      return reviewedAnswer(source, 'The exception does not apply. The passenger vehicle must be registered to the owner, lessor or lessee at that address.');
    }
    if (atProperty) {
      return reviewedAnswer(source, 'The registration you described meets the registration requirement. The exception allows the lot’s owner, lessor or lessee to park that passenger vehicle in front of the private driveway if the lot has no more than two dwelling units and other parking rules allow it.');
    }
  }
  return detail ? reviewedInsufficient : reviewedClarification(source, 'registered to him/her at that address',
    'Which address is the passenger car registered to you at, the property with the driveway or a different address?');
}

function pedestrianRamp(question: string, passages: readonly EvidencePassage[]) {
  if (!/\b(?:pedestrian ramps?|curb ramps?|curb cuts?)\b/i.test(question) || !/\b(?:park\w*|stop\w*|stand\w*)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 4-08', ramp, '34');
  if (!source) return reviewedInsufficient;
  const limit = 'The rule prohibits blocking a pedestrian ramp at a marked or unmarked crosswalk.';
  const exception = 'It allows parking by a ramp outside a crosswalk unless another rule prohibits it.';
  const outsideCrosswalk = /\b(?:not|isn['’]t) (?:at|part of|in|within) (?:any |a )?(?:marked or unmarked )?crosswalk\b|\boutside (?:any |a )?crosswalk\b/i.test(question);
  return reviewedAnswer(source, outsideCrosswalk ? `${exception} ${limit}` : `${limit} ${exception}`);
}

export function reviewedParking(question: string, passages: readonly EvidencePassage[]) {
  const [query, detail, extra] = question.trim().split(/\r?\n/);
  if (extra !== undefined) return;
  return doublePark(query, detail, passages) ?? privateDriveway(query, detail, passages)
    ?? (detail ? undefined : pedestrianRamp(query, passages) ?? reviewMatchingClauses(query, passages, rules));
}
