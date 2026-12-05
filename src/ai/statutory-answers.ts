import { readingCopy } from './quantities';
import type { EvidencePassage, GroundedAnswer, GroundedClaim } from './grounding';

const leashFree = /\b(?:off[\s\p{Pd}]+(?:the\s+)?leash|leash[\s\p{Pd}]+free|unleash(?:ed)?|without (?:a |the )?leash)\b/iu;
const hoursQuestion = /\b(?:when|hours?|schedule|what time|how (?:early|late))\b/i;
const parkPermission = /\b(?:can|may|allow(?:ed)?|permit(?:ted)?|legal)\b/i;
const unrelatedParkRule = /\b(?:where|which parks?|tickets?|fines?|penalt\w*|report(?:ed|ing)?|private property|service (?:dogs?|animals?))\b/i;
const dogRunArea = /\bdog runs?\b(?!\s+(?:off|leash|unleashed|without)\b)/i;
const residence = /\b(?:apartments?|apts?|rentals?|tenants?|landlords?|homes?|dwellings?|bedrooms?|central heat|heat(?:ing)? season)\b/i;
const overnight = /\b(?:midnight|overnight|night(?:[ -]time)?|(?:[1-5]|12)(?::[0-5]\d)?\s*a\.?m|1[01](?::[0-5]\d)?\s*p\.?m)\b/i;
const temperature = /\b(?:heat(?:ing|ed)?|warm|cold|temperature|temp|degrees?|\d+\s*[fc])\b|°/i;
const unrelatedHeatRule = /\b(?:water|cooling|air condition\w*|repair\w*|inspect\w*|fines?|penalt\w*|report(?:ed|ing)?|complain\w*|day(?:time)? and night(?:time)?|night(?:time)? and day(?:time)?)\b/i;
const dayHours = /\b(?:daytime|noon|(?:[6-9]|1[01])(?::[0-5]\d)?\s*a\.?m|(?:[1-9]|12)(?::[0-5]\d)?\s*p\.?m)\b/i;
const outdoors = /\b(?:outside|outdoors?|out|weather)\b/i;

export function statutoryTopic(question: string) {
  if (leashFree.test(question) && !unrelatedParkRule.test(question) && !dogRunArea.test(question)
    && (hoursQuestion.test(question) || (/\bparks?\b/i.test(question) && parkPermission.test(question)))) return 'park-dogs';
  if (residence.test(question) && overnight.test(question)
    && temperature.test(question) && !unrelatedHeatRule.test(question)) return 'overnight-heat';
  if (residence.test(question) && dayHours.test(question) && temperature.test(question)
    && !unrelatedHeatRule.test(question) && outdoorReading(question) !== undefined) return 'daytime-heat';
  if (/\bwindow (?:guards?|fall prevention devices?)\b/i.test(question)) return 'window-guards';
  if (/\b(?:snow(?:fall|storm)?|ice|icy)\b/i.test(question)
    && /\b(?:shovel(?:ing)?|clearing|clear|sidewalks?|pavements?|snow removal)\b/i.test(question)) return 'snow';
  if (/\b(?:idle|idling)\b/i.test(question) && /\bparks?\b/i.test(question)) return 'park-idling';
  if (/^how long (?:can|may) (?:a |the )?sidewalk shed stay up[?.!]*$|^how long does (?:a |the )?sidewalk shed permit last[?.!]*$/i.test(question.trim())) return 'shed-term';
  if (/\bsidewalk shed\b/i.test(question) && /\brenew\w*\b/i.test(question)
    && /\b(?:fine|fined|penalties|penal(?:ty|ized))\b/i.test(question) && !/\b(?:how much|what (?:is|are) the penalt\w*)\b/i.test(question)) return 'shed-renewal';
}

function provision(passages: readonly EvidencePassage[], citation: string, pattern: RegExp, corpus = 'NYC Administrative Code') {
  for (const passage of passages) {
    if (passage.corpus !== corpus || passage.citation !== citation) continue;
    const quote = pattern.exec(passage.text)?.[0];
    if (quote) return { sourceId: passage.id, quote };
  }
}

// A summary is available only when the indexed text has the complete recognized rule and its exceptions.
const parkDogSchedule = /Unless specifically prohibited herein or by the Department of Health and Mental Hygiene \("DOHMH"\), properly licensed dogs wearing a license tag and vaccinated against rabies[^.]+?may be unleashed within a designated park or designated portions of a park from the park['’]s opening until (\d{1,2}:\d{2} a\.m\.) and from (\d{1,2}:\d{2} p\.m\.) until the park closes under the following conditions:\s*\(i\) such dogs shall, except for being unleashed, be kept under the control of their owner\b/i;
const nightHeatRule = /During the period from October first through May thirty-first, centrally-supplied heat, in any dwelling in which such heat is required to be provided, shall be furnished so as to maintain,[^:]+:\s*\(1\)[\s\S]+?; and \(2\) between the hours of ten p\.m\. and six a\.m\., a temperature of at least [a-z-]+ degrees Fahrenheit\./i;
const windowRequest = /No owner of a multiple dwelling and no owner of a dwelling unit in a multiple dwelling owned as a condominium shall refuse a written request of a tenant or occupant of a dwelling unit to provide, install and maintain a window guard,[^.]+regardless of whether such provision, installation and maintenance is required pursuant to subdivision a of this section, except that this subdivision shall not apply to a window that gives access to a fire escape or to a window that is a required means of egress from a dwelling unit on the first floor of a multiple dwelling\./i;
const windowChildren = /An owner of a multiple dwelling and an owner of a dwelling unit in a multiple dwelling owned as a condominium shall provide, install and maintain a window guard,[^.]+in which a child (\w+) years of age or under resides, and on the windows, if any, in the public areas of a multiple dwelling in which such a child resides\./i;
const windowExceptions = /Subdivision a of this section shall not apply to a window that gives access to a fire escape or to a window that is a required means of egress from a dwelling unit on the first floor of a multiple dwelling\./i;
const snowDeadline = /Every owner, lessee, tenant, occupant, or other person, having charge of any building or lot of ground in the city, abutting upon any street where the sidewalk is paved, shall, within \w+ hours after the snow ceases to fall,[^.]+the time between nine post meridian and seven ante meridian not being included in the above period of \w+ hours\./i;
const snowFrontage = /In the boroughs of Queens and Staten Island,[^.]+for a linear distance of five hundred feet or more,[^.]+begun to remove the snow or ice from the sidewalk and gutter before the expiration of such four hours and shall continue and complete such removal within a reasonable time\./i;
const frozenSnow = /In case the snow and ice on the sidewalk shall be frozen so hard that it cannot be removed without injury to the pavement,[^.]+within the time specified in the preceding subdivision,[^.]+ashes, sand, sawdust, or some similar suitable material,[^.]+as soon thereafter as the weather shall permit, thoroughly clean such sidewalks\./i;
const parkIdling = /No person shall cause or permit the engine of a motor vehicle, other than a legally authorized emergency motor vehicle, to idle for longer than one minute[^.]+is adjacent to, as determined by rule, or within, any park[^.]+while parking[^.]+standing[^.]+or stopping[^.]+unless the engine is used to operate a loading, unloading or processing device/i;
const parkDefinition = /For purposes of this subdivision, “park” means a park that has been designated with a name and is identified as a park on the website of the department of parks and recreation and does not include any parking lot located within such park\./i;
const shedRenewal = /Beginning with the second renewal, every renewal of a permit for a sidewalk shed installed in the public right-of-way issued after the effective date of the local law that added this section[^.]+\. Where work is not in progress during such period of time, the building owner may be liable for a penalty[^.]+\./i;
const shedRenewalException = /Exception: Department penalties for sidewalk sheds in the public right-of-way shall not apply to one- or two-family homes or to sidewalk sheds that are installed in connection with new building, enlargement, or demolition work for which a permit has been issued\./i;
const shedTerm = /Sidewalk shed permits shall be issued for a period of (\d+) days and may not be renewed until department penalties for sidewalk sheds in the public right-of-way are paid\./i;

function offLeashHours(passages: readonly EvidencePassage[]): GroundedClaim[] {
  const parkRules = passages.filter(passage => passage.titleNumber === '56' && passage.subdivision === '(i)(3)');
  const rule = provision(parkRules, '§ 1-04', parkDogSchedule, 'Rules of the City of New York');
  const times = rule && parkDogSchedule.exec(rule.quote);
  if (!rule || !times) return [];
  const [morning, evening] = times.slice(1).map(time => time.replace(':00 ', ' '));
  return [{ ...rule, kind: 'rule', text: `In designated NYC park areas, dogs may go off leash from opening until ${morning} and from ${evening} until closing, unless park or city health rules prohibit it. Dogs must be licensed, wear their tag, be vaccinated against rabies, and stay under their owner’s control.` }];
}

function temperatureReadings(question: string) {
  const text = readingCopy(question.normalize('NFKC'));
  const readings = [...text.matchAll(/(?<![\w.+-])(-?\d+(?:\.\d+)?)\s*(?:°\s*(?:fahrenheit\b|celsius\b|[fc]\b)?|degrees?\b(?:\s+(?:fahrenheit|celsius|[fc])\b)?|(?:fahrenheit|celsius|[fc])\b)/gi)];
  return readings.filter(match => !/(?:celsius|c)\s*$/i.test(match[0])).map(match => {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index! + match[0].length);
    const placeBefore = /\b(apartments?|apts?|homes?|bedrooms?|rentals?|inside|indoors?|outside|outdoors?)(?:['’]s)?(?:\s+(?:temperature|temp|is|was|be|at|of|hit|hits|read|reads|fell|drops?|stays?|down|to))*\s*$/i.exec(before)?.[1];
    const placeAfter = /^\s*(inside|indoors?|outside|outdoors?|out|in (?:my|the|our) (?:apartment|home|rental))\b/i.exec(after)?.[1];
    const places = [placeBefore, placeAfter].filter((place): place is string => Boolean(place));
    return { value: Number(match[1]), outside: places.some(place => outdoors.test(place)),
      indoor: (places.length > 0 || (readings.length === 1 && !outdoors.test(text))) && !places.some(place => outdoors.test(place)) };
  });
}

function indoorReading(question: string) {
  const indoor = temperatureReadings(question).filter(reading => reading.indoor);
  return indoor.length === 1 ? indoor[0].value : undefined;
}

function outdoorReading(question: string) {
  const outside = temperatureReadings(question).filter(reading => reading.outside);
  return outside.length === 1 ? outside[0].value : undefined;
}

function daytimeHeat(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2029', nightHeatRule);
  const outside = outdoorReading(question);
  if (!rule || outside === undefined) return [];
  const daytime = /\(1\) between the hours of (\d+ a\.m\.) and (\d+ p\.m\.), a temperature of at least (\d+) degrees Fahrenheit whenever the outside temperature falls below (\d+) degrees/i.exec(readingCopy(rule.quote));
  if (!daytime) return [];
  const [, start, end, minimum, trigger] = daytime;
  const season = 'October 1 through May 31';
  const summerMonth = /\b(?:in|during)\s+(June|July|August|September)\b/i.test(question);
  const condition = `From ${start} to ${end}, it applies during heat season (${season}) in homes where central heat is required, when it’s below ${trigger}°F outside.`;
  const answer = summerMonth ? `This daytime minimum applies during heat season (${season}).`
    : outside < Number(trigger) ? `At ${outside}°F outside, this daytime rule calls for at least ${minimum}°F indoors when the heat-season and central-heat conditions apply.`
      : `At ${outside}°F outside, this daytime rule does not trigger the ${minimum}°F indoor minimum.`;
  return [{ ...rule, kind: 'rule', text: `${answer} ${condition}` }];
}

function overnightHeat(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2029', nightHeatRule);
  if (!rule) return [];
  const minimum = /a temperature of at least (\d+) degrees Fahrenheit\.$/.exec(readingCopy(rule.quote))?.[1];
  if (!minimum) return [];
  const season = 'October 1 through May 31';
  const scope = `The rule applies from 10 p.m. to 6 a.m. during NYC’s heat season (${season}) in homes where central heat is required, regardless of the outdoor temperature.`;
  const summerMonth = /\b(?:in|during)\s+(June|July|August|September)\b/i.exec(question)?.[1];
  const inside = indoorReading(question);
  const text = summerMonth
    ? `This rule applies during heat season, ${season}. ${summerMonth[0].toUpperCase() + summerMonth.slice(1).toLowerCase()} falls outside that period. The overnight minimum during heat season is ${minimum}°F where central heat is required.`
    : inside === undefined
      ? `At least ${minimum}°F indoors overnight. ${scope}`
      : `${inside}°F indoors ${inside < Number(minimum) ? 'is below' : 'meets'} the ${minimum}°F overnight minimum. ${scope}`;
  return [{ ...rule, kind: 'rule', text }];
}

function windowGuards(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  if (/\b(?:fee|cost|charge|pay|penalt|fine|report|complain|remove|visits?)\w*\b/i.test(question)) return [];
  const request = provision(passages, '§ 27-2043.1', windowRequest);
  if (!request) return [];
  const child = provision(passages, '§ 27-2043.1', windowChildren);
  const exceptions = provision(passages, '§ 27-2043.1', windowExceptions);
  const age = child && readingCopy(child.quote).match(/child (\d+) years of age or under/i)?.[1];
  const requestClaim: GroundedClaim = { ...request, kind: 'rule', text: 'In a multiple dwelling, the owner must install and maintain window guards if a tenant or occupant asks in writing, even when no children live there. The exceptions are windows that give access to a fire escape and first-floor windows that serve as a required exit.' };
  if (/\b(?:request|in writing|ask|write|no kids?|no children|without children)\b/i.test(question)) return [requestClaim];
  if (!child || !age || !exceptions) return [];
  return [
    { ...child, kind: 'rule', text: `In a multiple dwelling where a child age ${age} or younger lives, the owner must install and maintain window guards in that child’s apartment and on windows in the building’s common areas.` },
    { ...exceptions, kind: 'rule', text: 'Windows that give access to a fire escape and first-floor windows that serve as a required exit are exempt.' },
    requestClaim,
  ];
}

function sidewalkSnow(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  if (/\b(?:fine|ticket|penalt|report|complain|sue|damages|injur)\w*\b/i.test(question)) return [];
  const deadline = provision(passages, '§ 16-123', snowDeadline);
  const hours = deadline && readingCopy(deadline.quote).match(/within (\d+) hours after the snow ceases/i)?.[1];
  if (!deadline || !hours) return [];
  const frontage = provision(passages, '§ 16-123', snowFrontage);
  const frozen = provision(passages, '§ 16-123', frozenSnow);
  if (!frontage || !frozen) return [];
  const ordinary: GroundedClaim = { ...deadline, kind: 'rule', text: `If you’re in charge of property along a paved NYC sidewalk, the general deadline to clear the sidewalk and gutter is ${hours} hours after the snow stops. The clock pauses from 9 p.m. to 7 a.m.` };
  const wideFrontage: GroundedClaim = { ...frontage, kind: 'rule', text: `For frontage of 500 feet or more in Queens or Staten Island, clearing must start within those ${hours} counted hours and finish within a reasonable time.` };
  const frozenException: GroundedClaim = { ...frozen, kind: 'rule', text: 'If removing hard-frozen snow or ice would damage the pavement, spread sand or a similar suitable material within the deadline and clear it when the weather allows.' };
  return /\b(?:sand|frozen|damage|scrap\w*)\b/i.test(question) ? [frozenException, ordinary, wideFrontage] : [ordinary, wideFrontage, frozenException];
}

function idlingInParks(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  if (/\b(?:fine|ticket|penalt|school bus|report|complain)\w*\b/i.test(question)) return [];
  const limit = provision(passages, '§ 24-163', parkIdling);
  const definition = provision(passages, '§ 24-163', parkDefinition);
  if (!limit || !definition) return [];
  return [
    { ...limit, kind: 'rule', text: 'When parked, standing or stopped, the idling limit is one minute inside or next to a covered city park. Authorized emergency vehicles and engines running loading, unloading or processing equipment are exceptions.' },
    { ...definition, kind: 'rule', text: 'This rule covers named parks listed by the city’s parks department. Parking lots inside those parks are outside this park-specific rule.' },
  ];
}

function sidewalkShedRenewal(passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 28-220.1', shedRenewal);
  const exception = provision(passages, '§ 28-220.1', shedRenewalException);
  if (!rule || !exception) return [];
  return [
    { ...rule, kind: 'rule', text: 'Starting with the second renewal, the owner of a covered sidewalk shed in the public right-of-way can face a penalty if the work to fix the original condition is inactive. This provision applies to permits issued after the law took effect.' },
    { ...exception, kind: 'rule', text: 'One- and two-family homes and sheds used for permitted new construction, enlargement or demolition are exempt from this penalty.' },
  ];
}

function sidewalkShedTerm(passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 28-105.8.1', shedTerm);
  const days = rule && shedTerm.exec(rule.quote)?.[1];
  if (!rule || !days) return [];
  return [{ ...rule, kind: 'rule', text: `A sidewalk shed permit lasts ${days} days. For renewal, any penalties assessed for the shed occupying the public right-of-way must be paid. The total time a shed stays up can depend on renewals.` }];
}

export function statutoryAnswer(question: string, passages: readonly EvidencePassage[]): GroundedAnswer | undefined {
  const topic = statutoryTopic(question);
  if (!topic) return;
  if (/\b(?:new jersey|newark|jersey city|hoboken|connecticut|massachusetts|boston|federal)\b/i.test(question)) return { status: 'insufficient' };
  const claims = topic === 'park-dogs' ? offLeashHours(passages)
    : topic === 'overnight-heat' ? overnightHeat(question, passages)
    : topic === 'daytime-heat' ? daytimeHeat(question, passages)
    : topic === 'snow' ? sidewalkSnow(question, passages)
    : topic === 'window-guards' ? windowGuards(question, passages)
    : topic === 'park-idling' ? idlingInParks(question, passages)
    : topic === 'shed-term' ? sidewalkShedTerm(passages) : sidewalkShedRenewal(passages);
  return claims.length ? { status: 'answered', claims } : { status: 'insufficient' };
}
