import { containsModelInstruction, type EvidencePassage } from './grounding';
import type { ReviewedReply } from './reviewed-evidence';
import { findReviewedExcerpt, reviewedAnswer, reviewedClarification, reviewedInsufficient } from './reviewed-evidence';

const vacancyNotice = /^a\. For housing accommodations subject to this code, an owner shall furnish to each tenant signing a vacancy lease, a notice in a form promulgated or approved by the state division of housing and community renewal that sets forth the property's bedbug infestation history for the previous year regarding the premises rented by the tenant and the building in which the premises are located\./;
const postedReport = /c\. An owner of a multiple dwelling shall \(i\) provide each tenant, upon commencement of a new lease and with each renewal lease, or \(ii\) post, in a prominent public location within such multiple dwelling the following: 1\. a copy of the most recent electronic form submitted pursuant to subdivision a of section 27-2018\.2; and 2\. a notice, in a form promulgated or approved by the department of health and mental hygiene, that provides information about the prevention, detection and removal of bedbug infestations\./;
const petWaiverRule = /^b\. Where a tenant in a multiple dwelling openly and notoriously for a period of three months or more following taking possession of a unit, harbors or has harbored a household pet or pets, the harboring of which is not prohibited by the multiple dwelling law, the housing maintenance or the health codes of the city of New York or any other applicable law, and the owner or his or her agent has knowledge of this fact, and such owner fails within this three month period to commence a summary proceeding or action to enforce a lease provision prohibiting the keeping of such household pets, such lease provision shall be deemed waived\.$/;
const petNuisance = /^d\. The waiver provision of this section shall not apply where the harboring of a household pet causes damage to the subject premise, creates a nuisance or interferes substantially with the health, safety or welfare of other tenants or occupants of the same or adjacent building or structure\.$/;
const publicHousing = /^e\. The New York city housing authority shall be exempt from the provisions of this section\.$/;
const mailAlternatives = /^The owner of a multiple dwelling shall either: \(1\) Arrange for mail to be delivered to himself or herself, his or her agents, or employees for prompt distribution to the occupants; or \(2\) Provide and maintain approved mail receptacles and directories of persons living in the dwelling, as provided by federal law and by the regulations of the post office department\.$/;
const compactorRule = /^\(b\) All multiple dwellings erected after May twentieth, nineteen hundred sixty-eight that are four or more stories in height and occupied by twelve or more dwelling units, or that are "class B" multiple dwellings as defined by the multiple dwelling law shall be provided with a refuse compacting system constructed in conformity with all applicable laws and rules\.$/;

const leaseTypeQuestion = 'Are you signing a vacancy lease for a place you’re moving into, or renewing your current lease?';
const petFilingQuestion = 'Did the owner start a court case to enforce the no-pets clause within the first three months of openly keeping the pet?';
const petKnowledgeQuestion = 'Did the owner or their agent know you were keeping the pet during those first three months?';
const vacancyLease = /^(?:(?:it is|it's|this is|i'm signing|i am signing|i signed) )?(?:a |the )?vacancy lease(?: for (?:an|the) apartment (?:i'm|i am) moving into(?: for the first time)?)?$/;
const renewalLease = /^(?:(?:it is|it's|this is) )?(?:a )?(?:renewal(?: lease| for (?:my|our|the) (?:same |current )?apartment)?|lease renewal)$|^(?:(?:i'm|i am) )?renewing(?: (?:my|our|the) (?:current |existing )?lease)?$/;
const uncertain = /\b(?:not sure|unsure|maybe|might|possibly|(?:don'?t|doesn'?t|didn'?t|do not|does not|did not) know (?:if|whether)|i (?:think|believe|guess))\b/;
const knowledgeGiven = /(?:^|[.!?,]\s+|\band\s+)(?:the |my )?(?:owner|landlord|agent) knew (?:from day one|from the start|within the first three months)\b/;
const noEnforcement = /\b(?:the |my )?(?:owner|landlord) (?:(?:hasn't|has not|didn't|did not|never) (?:started|start|filed|file|brought|bring|commenced|commence) (?:a |an |any |the )?(?:court )?(?:case|action|proceeding|lawsuit)|took no legal action)\b/;

function bedbugNotice(query: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply {
  const excerpt = findReviewedExcerpt(passages, '§ 27-2018.1', vacancyNotice);
  if (!excerpt || (detail && uncertain.test(detail))) return reviewedInsufficient;
  const facts = detail === undefined ? query.split(/[.!?]/).map(part => part.trim()) : [detail.trim().replace(/[.!]$/, '')];
  const vacancy = facts.some(fact => vacancyLease.test(fact));
  const renewal = facts.some(fact => renewalLease.test(fact));
  if (vacancy && !renewal) {
    return reviewedAnswer(excerpt, 'Yes. When a tenant signs a vacancy lease for a home covered by the NYC Housing Maintenance Code, the owner must give them a state-approved notice with the previous year’s bedbug history for the apartment and the building. A building-wide notice in the lobby does not fulfill that separate duty.');
  }
  if (renewal && !vacancy) {
    const posting = findReviewedExcerpt(passages, '§ 27-2018.1', postedReport);
    return posting ? reviewedAnswer(posting, 'On renewal in a multiple dwelling, the owner may give tenants the latest annual bedbug report and the city-approved information notice, or post both in a prominent public spot in the building.') : reviewedInsufficient;
  }
  return detail ? reviewedInsufficient : reviewedClarification(excerpt, 'each tenant signing a vacancy lease', leaseTypeQuestion);
}

function petWaiver(query: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply {
  const excerpt = findReviewedExcerpt(passages, '§ 27-2009.1', petWaiverRule);
  if (!excerpt || (detail && uncertain.test(detail))) return reviewedInsufficient;
  if (/\b(?:nycha|(?:new york city )?housing authority)\b/.test(query)) {
    const exemption = findReviewedExcerpt(passages, '§ 27-2009.1', publicHousing);
    return exemption ? reviewedAnswer(exemption, 'This automatic waiver provision exempts the New York City Housing Authority.') : reviewedInsufficient;
  }

  const facts = detail ?? query;
  const knowledgeMissing = /\bneither the owner nor (?:the|their) agent knew\b|\b(?:the )?(?:owner|landlord) and (?:the|their) agent (?:did not|didn't|never) know\b/.test(facts);
  const knew = knowledgeGiven.test(facts);
  const actionTimely = /\b(?:the |my )?(?:owner|landlord) (?:filed|brought|commenced|started) (?:a |an |the )?(?:court (?:case|action)|summary proceeding|lawsuit)\b[^.!?\n]{0,100}\b(?:within the first three months|(?:one|two|1|2) months? after (?:i moved in|i took possession|i started keeping))\b/.test(facts);
  const noAction = noEnforcement.test(facts);
  if ((knowledgeMissing && knew) || (actionTimely && noAction)) return reviewedInsufficient;
  if (knowledgeMissing) {
    return reviewedAnswer(excerpt, 'No automatic waiver under this NYC provision on those facts. The owner or their agent must know that you’re keeping the pet. If neither knew, that requirement is unmet.');
  }
  if (actionTimely && /\b(?:to enforce (?:the |my )?no[- ]pets? (?:clause|lease)|over the no[- ]pets? clause)\b/.test(facts)) {
    return reviewedAnswer(excerpt, 'No automatic waiver under this NYC provision on those facts. The owner started a case to enforce the lease’s no-pets clause within the first three months. The rule requires that the owner let that period pass without starting enforcement.');
  }
  if (detail && !knew && !noAction) return reviewedInsufficient;

  const filingAbsent = noAction || (detail !== undefined && noEnforcement.test(query));
  if (!(knew || (detail !== undefined && knowledgeGiven.test(query))) && filingAbsent) {
    return reviewedClarification(excerpt, 'the owner or his or her agent has knowledge of this fact', petKnowledgeQuestion);
  }
  if (!filingAbsent) {
    return reviewedClarification(excerpt, 'such owner fails within this three month period to commence a summary proceeding or action to enforce a lease provision prohibiting the keeping of such household pets', petFilingQuestion);
  }

  const nuisance = findReviewedExcerpt(passages, '§ 27-2009.1', petNuisance);
  const exemption = findReviewedExcerpt(passages, '§ 27-2009.1', publicHousing);
  if (!nuisance || !exemption) return reviewedInsufficient;
  return {
    status: 'answered',
    claims: [
      { ...excerpt, kind: 'rule', text: 'In a covered multiple dwelling, the lease clause is waived if you openly keep a lawful household pet for at least three months after taking possession, the owner or their agent knows, and the owner does not start a case to enforce the clause within that three-month period.' },
      { ...nuisance, kind: 'rule', text: 'The waiver does not apply if keeping the pet causes damage, creates a nuisance or substantially interferes with others’ health, safety or welfare.' },
      { ...exemption, kind: 'rule', text: 'The New York City Housing Authority is exempt from this provision.' },
    ],
  };
}

function mailService(query: string, passages: readonly EvidencePassage[]): ReviewedReply {
  const excerpt = findReviewedExcerpt(passages, '§ 27-2047', mailAlternatives);
  if (!excerpt) return reviewedInsufficient;
  const promptlyDistributed = /\b(?:promptly|prompt distribution|right away|without delay)\b/.test(query);
  const rule = 'An owner of a multiple dwelling may arrange delivery to the owner, an agent or an employee for prompt distribution to residents, or provide and maintain approved mailboxes and a resident directory.';
  return reviewedAnswer(excerpt, promptlyDistributed
    ? `No under the city housing code if the building uses that prompt distribution option. ${rule}` : rule);
}

const wholeNumbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');

function wholeCount(text: string) {
  if (/^\d{1,5}$/.test(text)) return Number(text);
  const index = wholeNumbers.indexOf(text);
  return index < 0 ? undefined : index;
}

function occupiedDwellingUnits(fact: string, isReply: boolean) {
  const text = fact.trim().replace(/[.!]$/, '');
  if (isReply) {
    const standalone = wholeCount(text);
    if (standalone !== undefined) return standalone;
  }
  const occupied = /^(?:(?:the building|it) has |there are )?([a-z]+|\d+) occupied (?:dwelling units?|apartments?)$/.exec(text);
  if (occupied) return wholeCount(occupied[1]);
  const allOccupied = /^(?:the building|it) has ([a-z]+|\d+) (?:dwelling units?|apartments?),? and (?:all of them|all ([a-z]+|\d+)) are occupied$/.exec(text);
  if (!allOccupied) return;
  const count = wholeCount(allOccupied[1]);
  if (allOccupied[2] === undefined || wholeCount(allOccupied[2]) === count) return count;
}

function refuseCompactor(query: string, detail: string | undefined, passages: readonly EvidencePassage[]): ReviewedReply {
  const excerpt = findReviewedExcerpt(passages, '§ 16-120.2', compactorRule);
  const years = [...query.matchAll(/\b(?:built|erected|constructed) in (\d{4})\b/g)];
  const postCutoff = (years.length === 1 && Number(years[0][1]) > 1968)
    || (years.length === 0 && /\b(?:built|erected|constructed) after may 20(?:th)?,? 1968\b/.test(query));
  const stories = /\b(?:with|has|stands|is) (?:at least )?(\w+) stor(?:ies|eys)\b/.exec(query)
    ?? /\b(\w+)[- ]stor(?:y|ey) (?:class a|building|multiple dwelling)\b/.exec(query);
  const height = stories && wholeCount(stories[1]);
  if (!excerpt || uncertain.test(query) || (detail !== undefined && uncertain.test(detail))
    || !postCutoff || height == null || height < 4 || !/\bclass a multiple dwelling\b/.test(query)
    || /\bclass b\b|\b(?:not|isn't|wasn't|never) (?:a )?(?:class a|built|erected|constructed|\w+[- ]stor(?:y|ey))\b/.test(query)) return reviewedInsufficient;

  const facts = detail === undefined ? query.split(/[.!?]/) : [detail];
  const counts = new Set(facts.map(fact => occupiedDwellingUnits(fact, detail !== undefined)).filter(count => count !== undefined));
  const count = counts.size === 1 ? [...counts][0] : undefined;
  if (count === undefined) {
    return detail !== undefined || counts.size > 1 ? reviewedInsufficient
      : reviewedClarification(excerpt, 'occupied by twelve or more dwelling units', 'How many occupied dwelling units are in the building?');
  }
  const scope = 'For the Class A building you described, this compactor provision requires at least 12 occupied dwelling units.';
  if (count < 12) {
    return reviewedAnswer(excerpt, `No under this compactor provision. The ${count} occupied dwelling units fall below the 12-unit threshold for the Class A building you described.`);
  }
  return reviewedAnswer(excerpt, `Yes under this provision. ${scope} The ${count} occupied units meet that threshold, so the building must have a refuse compacting system that complies with applicable laws and rules.`);
}

export function reviewedHousing(question: string, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  const [query, detail, extra] = question.toLowerCase().replace(/[’‘]/g, "'").trim().split(/\r?\n/);
  const bedbugs = /\bbed[ -]?bugs?\b/.test(query) && /\bleases?\b/.test(query)
    && /\b(?:notice|histor(?:y|ies)|disclos(?:e|ure)|report)\b/.test(query)
    && !/\b(?:annual|yearly|building-wide) (?:bed[ -]?bugs? )?report\b/.test(query);
  const pets = /\bno[- ]pets?\b|\blease prohibits pets\b/.test(query)
    && /\b(?:waiv\w*|enforc\w*|three.month)\b/.test(query) && /\b(?:leases?|landlords?)\b/.test(query);
  const mail = /\b(?:mailboxes?|mail receptacles?)\b/.test(query) && /\b(?:apartment|multiple dwelling|landlord)\b/.test(query)
    && /\b(?:must|require\w*|need|instead|distribut\w*|hand it)\b/.test(query) && !/\b(?:package|parcels?|theft|lawsuit|federal (?:law|rules?))\b/.test(query);
  const compactor = /\b(?:compactors?|(?:refuse|trash|garbage)[ -]compact(?:ing|ion))\b/.test(query)
    && /\b(?:apartment|multiple dwellings?)\b/.test(query) && /\b(?:install|requir\w*|need|must)\b/.test(query);
  if (!bedbugs && !pets && !mail && !compactor) return;
  if (extra !== undefined || containsModelInstruction(question)) return reviewedInsufficient;
  if (bedbugs) return bedbugNotice(query, detail, passages);
  if (pets) return petWaiver(query, detail, passages);
  if (compactor) return refuseCompactor(query, detail, passages);
  return detail === undefined ? mailService(query, passages) : reviewedInsufficient;
}
