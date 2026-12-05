import type { EvidencePassage } from './grounding';
import { readingCopy } from './quantities';

const individualCase = /\b(?:i|me|my|mine|we|our|this|that)\b/i;
const outsideCity = /\b(?:outside (?:of )?(?:nyc|new york city)|new jersey|jersey city|newark|hoboken|connecticut|massachusetts|boston|federal)\b/i;
const uncertain = /\b(?:don['’]t know|do not know|not sure|can['’]t tell|cannot tell|unknown|no idea|unsure|unclear)\b/i;
const siteSpecific = /\b(?:here|there|(?:this|that|the|my|our) (?:(?:particular|nyc|new york city|manhattan|brooklyn|queens|bronx|staten island) )?(?:block|street|intersection|corner|curb|space|spot|signal|light|meter|sign))\b/i;
const permission = /\b(?:can|could|may|allowed|permitted|legal|lawful|illegal|ticket|violation|breaking|limit|how (?:long|fast))\b/i;

function hasProvision(passages: readonly EvidencePassage[], citation: string, text: RegExp, rulesTitle?: string) {
  return passages.some(passage => (rulesTitle ? passage.corpus === 'Rules of the City of New York' && passage.titleNumber === rulesTitle
    : passage.corpus === 'NYC Administrative Code')
    && passage.citation === citation && text.test(passage.text));
}

function provides(question: string, fact: RegExp) {
  return question.split(/\r?\n|(?<=[.!?])\s+|\s+(?:but|however)\s+/i).some(part => !uncertain.test(part) && fact.test(part.trim()));
}

function givesDetail(question: string, fact: RegExp) {
  const separator = question.indexOf('\n');
  return separator >= 0 && provides(question.slice(separator + 1), fact);
}

function cashPayment(question: string, passages: readonly EvidencePassage[]) {
  const transaction = /\b(?:order|seller|merchant|store|shop|retail|restaurant|food|cafe|cashier|register|counter|checkout|purchase|payment)\b/i;
  const refusal = /\b(?:no cash|cashless|card[s -]+only|refus\w*|accept\w*|take|pay(?:ing)?)\b/i;
  if (!/\bcash(?:less)?\b/i.test(question) || !transaction.test(question) || !refusal.test(question)
    || /\b(?:tip(?:s|ping)?|cash back|withdrawal|wages|rent|refund)\b/i.test(question)) return;
  if (!hasProvision(passages, '§ 20-840', /\b(?:telephone, mail, or internet-based transaction)\b[^.]+\bon the premises\b/i)) return;

  const paymentKnown = /\b(?:in person|(?:at|by) (?:the )?(?:checkout|counter|register)|on (?:the )?premises|prepaid|remotely|(?:pay(?:ing|ment)?|paid)(?: [\w'-]+){0,3} (?:online|by phone|over the phone|by mail|through (?:an|the) app))\b/i;
  const storeDetail = /^at (?:the|a) (?:store|shop|deli)\b/i;
  if (!provides(question, paymentKnown) && !provides(question, storeDetail)) return 'Would you pay at the store in person or pay remotely?';
}

function belowGroundDwelling(question: string, passages: readonly EvidencePassage[]) {
  const belowGround = /\b(?:basements?|cellars?|below[ -](?:ground|grade))\b/i;
  const use = /\b(?:rent(?:al|ing)?|liv(?:e|ing)|habi(?:tability|table)|occup(?:y|ied|ancy)|legality|legal)\b/i;
  if (!belowGround.test(question) || !use.test(question)
    || /\b(?:withhold(?:ing)? rent|rent (?:increase|stabili[sz]\w*)|refund|security deposit)\b/i.test(question)) return;
  const multipleDwelling = hasProvision(passages, '§ 27-2081', /\bcellar or basement of a multiple dwelling shall be occupied unless\b/i);
  const smallerDwelling = hasProvision(passages, '§ 27-2087', /\bcellar of a one- or two-family dwelling shall be rented\b.{0,450}\bcertificate of occupancy\b/is);
  if (!multipleDwelling && !smallerDwelling) return;

  const typeKnown = /\b(?:(?:one|two|single|multi|[1-9])[- ](?:family|unit) (?:home|house|building|dwelling)|apartment building|multiple dwelling|tenement)\b/i;
  const classificationKnown = /\b(?:classif(?:ied|ies|ication)|record(?:ed|s)|list(?:ed|s))\b[^.!?]{0,36}\b(?:basement|cellar)\b(?!\s+or\s+(?:a\s+)?(?:basement|cellar))/i;
  const certificateKnown = /\b(?:(?:certificate(?: of occupancy)?|occupancy certificate)\b[^.!?]{0,48}\b(?:approv\w*|lists?|authori[sz]\w*|doesn['’]t|does not)\b|(?:no|without a) certificate of occupancy)\b/i;
  const missing = [[typeKnown, 'the building type'], [classificationKnown, 'whether the unit is classified as a basement or a cellar'],
    [certificateKnown, 'whether the certificate of occupancy lists it for residential use']] as const;
  const details = missing.filter(([fact]) => !provides(question, fact)).map(([, label]) => label);
  if (details.length) return `Can you check ${new Intl.ListFormat('en').format(details)}?`;
}

function engineIdling(question: string, passages: readonly EvidencePassage[]) {
  if (!/\b(?:idle[ds]?|idling)\b/i.test(question) || !/\b(?:engine|cars?|vehicles?|trucks?|bus(?:es)?)\b/i.test(question)
    || provides(question, /\b(?:school|park|emergency|loading|processing)\b/i)) return;
  const elapsed = readingCopy(question).match(/\b(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)\b/i);
  if (!elapsed || Number(elapsed[1]) <= 1 || Number(elapsed[1]) > 3) return;
  if (hasProvision(passages, '§ 24-163', /\bidle for longer than (?:one|1) minute\b[^.]+\bschool\b/i)) {
    return 'Was the vehicle next to a school, inside or next to a city park, or somewhere else?';
  }
}

function turnOnRed(question: string, passages: readonly EvidencePassage[]) {
  const turn = /\b(?:turn(?:s|ing)?\s+(?:to the\s+)?(?:right|left|on red)|(?:right|left)[ -]turn(?:s)?|(?:make|take) a (?:right|left)|(?:right|left)[ -]on[ -]red)\b/i;
  if (!siteSpecific.test(question) || !turn.test(question) || !/\bred\b/i.test(question) || /\bred arrow\b/i.test(question)) return;
  if (!hasProvision(passages, '§ 4-03', /\bsign authorizes right or left turns on red signal\b/i, '34')) return;
  const signKnown = /\b(?:no (?:posted )?signs?|no[- ]turn[- ]on[- ]red|(?:sign|signage)\b[^.!?]{0,45}\b(?:allow\w*|authoriz\w*|permit\w*|prohibit\w*|forbid\w*|says?|read[s]?)\b|(?:allowed|permitted|prohibited) by (?:the|a) (?:posted )?sign)\b/i;
  if (!provides(question, signKnown) && !givesDetail(question, /^(?:yes|no)[.!]?$/i)) return 'Is there an official sign at that intersection authorizing the turn on red?';
}

function parkingAtSpace(question: string, passages: readonly EvidencePassage[]) {
  if (!siteSpecific.test(question) || !permission.test(question) || !/\b(?:park(?:ed|ing)?|no standing|meter(?:ed)?)\b/i.test(question)
    || /\b(?:appeal|pay|contest|fight)\b[^.!?]{0,25}\b(?:ticket|fine|citation)\b/i.test(question)) return;
  const postedControl = /\b(?:unless otherwise (?:posted|indicated by posted signs)|amount of time indicated\b[^.]+\bposted signs|length of time indicated on the posted signs)\b/i;
  if (!hasProvision(passages, '§ 4-08', postedControl, '34')) return;
  const signKnown = /\b(?:no (?:posted )?signs?|(?:posted |parking |no (?:parking|standing) )?sign\b[^.!?]{0,35}\b(?:says?|reads?|lists?|shows?|states?|allows?|prohibits?|indicates?)\b|(?:receipt|meter)\b[^.!?]{0,35}\b(?:says?|reads?|shows?|expires?)\b)\b/i;
  const signText = /\b(?:no (?:parking|standing|stopping)|(?:\d+|one|two|three)[ -](?:hour|minute)(?:s| parking| limit)?)\b/i;
  const actualTime = /\b(?:(?:i|we) (?:parked|arrived|got here|will park|plan to park|am parking|are parking)|it (?:is|was)|it['’]s)\b.{0,30}\b(?:noon|midnight|\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?)\b/i;
  const clockDetail = /^(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow)(?:,?\s+(?:at\s+)?)?)?(?:noon|midnight|\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?)\b/i;
  const timeGiven = provides(question, actualTime) || givesDetail(question, clockDetail);
  if (!provides(question, signKnown) && !givesDetail(question, signText)) {
    return timeGiven ? 'What does the posted sign or meter say for that space?'
      : 'What does the posted sign or meter say for that space, and when do you want to park there?';
  }
  const scheduledRestriction = /\b(?:no (?:parking|standing|stopping)|sign)\b[^.!?]{0,70}\b\d{1,2}(?::\d{2})?\s*[ap]\.?m\b/i;
  if (!timeGiven && provides(question, scheduledRestriction)) return 'What day and time do you want to park there?';
}

function speedAtSite(question: string, passages: readonly EvidencePassage[]) {
  if (!siteSpecific.test(question) || !/\b(?:speed limit|how fast|mph|miles per hour|speeding)\b/i.test(question)
    || !/\b(?:drive|driving|car|truck|bus|vehicle|road|street|block|sign)\b/i.test(question)) return;
  if (!hasProvision(passages, '§ 4-06', /\bofficial signs indicate a different maximum speed limit\b/i, '34')) return;
  const postedSpeed = /\b(?:no (?:posted )?speed[- ]limit sign|(?:sign|posted (?:speed )?limit)\b[^.!?]{0,31}\b\d+\s*(?:mph|miles per hour))\b/i;
  if (!provides(question, postedSpeed) && !givesDetail(question, /^\d+\s*(?:mph|miles per hour)[.!]?$/i)) return 'What speed limit is posted on that street?';
}

function outdoorDining(question: string, passages: readonly EvidencePassage[]) {
  const dining = /\b(?:outdoor (?:dining|seating|tables)|(?:sidewalk|roadway) caf[eé]|patio|tables outside)/i;
  if (!individualCase.test(question) || !dining.test(question)
    || !/\b(?:restaurant|caf[eé]|food|dining|license|permit)/i.test(question)
    || !/\b(?:licen[cs]e|permit|revocable consent|allowed|legal|can (?:i|we))\b/i.test(question)) return;
  if (!hasProvision(passages, '§ 19-160', /\bestablish and operate a sidewalk cafe upon the sidewalk or sidewalk widening\b[^.]+\bgranted a license and a revocable consent\b/i)) return;
  const locationKnown = /\b(?:wholly|entirely|only) on (?:our |my |the )?private property\b|\binside (?:our|my|the) property line\b|\b(?:on|in|uses?|occupies|occupy) (?:a |the |part of the )?(?:(?:public|city) sidewalk|sidewalk widening|public roadway|parking lane|public right[ -]of[ -]way)\b|\bon (?:my |our |the )?private (?:property|patio)\b/i;
  if (!provides(question, locationKnown)) return 'Would the tables use any public sidewalk or roadway, or would they sit entirely on private property?';
}

function parkBicycles(question: string, passages: readonly EvidencePassage[]) {
  if (!individualCase.test(question) || !permission.test(question) || !/\b(?:bikes?|bicycles?|biking|cycling)\b/i.test(question)
    || !/\b(?:this|that|the|my) (?:park|path|trail)\b/i.test(question)) return;
  if (!hasProvision(passages, '§ 1-05', /\bBicycles may be ridden and operated on park roads, bikepaths, and other areas specifically designated\b/i, '56')) return;
  const pathKnown = /\b(?:bike[ -]?path|bike lane|park road|marked (?:as |for )?(?:cycling|bikes?|bicycles?)|designated (?:for )?(?:cycling|bikes?|bicycles?)|pedestrian[ -]only|playground)\b/i;
  if (!provides(question, pathKnown)) return 'Is this a park road, a bike path, or another area designated for bikes?';
}

const factWords = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
  .filter(word => !/^(?:the|and|any|for|who|how|what|which|was|were|are|been|this|that|whether|legal|would|could|shall|does|don't|know|sure|must|apply|my|our|there|they|their|have|has|its|can|until|more|than|less)$/.test(word))
  .map(word => word.replace(/s$/, '')));

function explicitMissingFact(question: string, passages: readonly EvidencePassage[]) {
  const [request, ...replies] = question.split(/\r?\n/);
  const gap = /\b(?:i|we)\s+(?:(?:do not|don['’]t|cannot|can['’]t)\s+(?:know|tell)|(?:am|are) not sure|(?:am|are) unsure)\s+(?:whether|if)\s+([^.!?\n]{8,140})/i.exec(request);
  if (!individualCase.test(request) || !gap || !permission.test(request) || /\b(?:or|and) whether\b/i.test(gap[1])) return;
  const uncertainty = factWords(gap[1]);
  const situation = factWords(request.slice(0, gap.index) + ' ' + request.slice(gap.index + gap[0].length));
  if (uncertainty.size < 2 || !situation.size) return;
  for (const reply of replies) {
    if (uncertain.test(reply)) continue;
    const known = factWords(reply);
    if (/^(?:yes|no|it (?:is|isn['’]t)|there (?:is|isn['’]t))[.!]?$/i.test(reply.trim()) || [...uncertainty].filter(word => known.has(word)).length >= 2) return;
  }
  const supported = passages.some(passage => passage.corpus && [...passage.text.matchAll(/\b(?:if|unless|provided that|except (?:when|where|if)|only (?:when|where|if))\s+([^.!?;]{8,230})/gi)]
    .some(([clause, condition]) => {
      const conditionTerms = factWords(condition);
      const topic = factWords(`${passage.title ?? ''} ${passage.text}`);
      return [...uncertainty].filter(word => conditionTerms.has(word)).length >= Math.min(3, uncertainty.size)
        && [...situation].some(word => !uncertainty.has(word) && topic.has(word)) && !/\b(?:§|subdivision|paragraph)\b/.test(clause);
    }));
  if (!supported) return;
  const fact = gap[1].trim().replace(/\b(?:I am|we are)\b/gi, 'you are').replace(/\b(?:I|we)\b/g, 'you').replace(/\b(?:my|our)\b/gi, 'your');
  return `Can you confirm whether ${fact}?`;
}

export function clarifyQuestion(question: string, passages: readonly EvidencePassage[]): string | undefined {
  if (outsideCity.test(question)) return;
  const personalQuestion = individualCase.test(question)
    ? cashPayment(question, passages) ?? belowGroundDwelling(question, passages) ?? engineIdling(question, passages) : undefined;
  return personalQuestion ?? turnOnRed(question, passages) ?? parkingAtSpace(question, passages) ?? speedAtSite(question, passages)
    ?? outdoorDining(question, passages) ?? parkBicycles(question, passages) ?? explicitMissingFact(question, passages);
}
