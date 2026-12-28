import { readingCopy } from './quantities';
import type { EvidencePassage, GroundedAnswer, GroundedClaim } from './grounding';

const leashFree = /\b(?:off[\s\p{Pd}]+(?:the\s+)?leash|leash[\s\p{Pd}]+free|unleash(?:ed)?|without (?:a |the )?leash)\b/iu;
const hoursQuestion = /\b(?:when|hours?|schedule|what time|how (?:early|late))\b/i;
const parkPermission = /\b(?:can|may|allow(?:ed)?|permit(?:ted)?|legal)\b/i;
const unrelatedParkRule = /\b(?:where|which parks?|tickets?|fines?|penalt\w*|report(?:ed|ing)?|private property|service (?:dogs?|animals?))\b/i;
const dogRunArea = /\bdog runs?\b(?!\s+(?:off|leash|unleashed|without)\b)/i;
const otherParkAnimal = /\b(?:cats?|rabbits?|ferrets?|birds?|horses?|pon(?:y|ies)|goats?)\b/i;
const namedParkExclusion = /\b(?:in|at|inside|on|within|into|onto) (?:a |the |this |that )?(?:park )?(?:playgrounds?|zoos?|swimming pools?|fountains?|ball\s?fields?|baseball fields?|(?:basketball|handball|tennis) courts?)\b/i;
const residence = /\b(?:apartments?|apts?|rentals?|tenants?|landlords?|homes?|dwellings?|bedrooms?|central heat|heat(?:ing)? season)\b/i;
const temperature = /\b(?:heat(?:ing|ed)?|warm|cold|temperature|temp|degrees?|\d+\s*[fc])\b|°/i;
const unrelatedHeatRule = /\b(?:water|cooling|air condition\w*|repair\w*|inspect\w*|fines?|penalt\w*|report(?:ed|ing)?|complain\w*|day(?:time)? and night(?:time)?|night(?:time)? and day(?:time)?)\b/i;
const outdoors = /\b(?:outside|outdoors?|out|weather)\b/i;
const smallDwelling = /\b(?:(?:one|two|single|[12])[\s\p{Pd}]+family|(?:one|two|[12])[\s\p{Pd}]+unit)\s+(?:homes?|houses?|dwellings?|buildings?)\b/iu;
const blockedPrivateDriveway = /\b(?:block(?:s|ed|ing)?|obstruct(?:s|ed|ing)?)\b[^.!?\n]{0,90}\bprivate driveway\b|\bprivate driveway\b[^.!?\n]{0,65}\b(?:block(?:s|ed|ing)?|obstruct(?:s|ed|ing)?)\b/i;
const unrelatedDrivewayTow = /\b(?:parking[ -]+(?:lots?|facilit(?:y|ies)|garages?)|emergency vehicles?|post(?:ed|ing) signs?|fees?|storage|fines?|penalt\w*)\b|(?:\bnot|n['’]t|\bwithout)\s+(?:block|obstruct)\w*\b/i;
const missingDrivewayNotice = /\b(?:no (?:one|person)(?: authorized to issue [\w ]{3,42})? (?:has|had) (?:issued(?: or (?:attached|affixed))?|attached|affixed) (?:a|any|the) (?:parking (?:violation )?)?(?:notice|ticket)|no (?:parking (?:violation )?(?:notice|ticket)|notice of parking violation) (?:has been|was) (?:issued|attached|affixed)|(?:parking violation notice|parking ticket) (?:was not|has not been|wasn['’]t|hasn['’]t been) (?:issued|attached|affixed))\b/i;
const cashDenomination = /(?:\$(\d+)|\b(\d+)[ -]dollars?)[\s-]+(?:cash\s+)?(?:bills?|notes?)\b/gi;
const permittedFunction = /\b(?:block party|feast)\b/i;
const alcohol = /\b(?:beer|wine|liquor|alcohol\w*|open container)\b/i;

function heatPeriod(question: string) {
  const periods = new Set<'overnight' | 'daytime'>();
  for (const [, hour, meridiem] of question.matchAll(/\b(1[0-2]|[1-9])(?::[0-5]\d)?\s*([ap])\.?m\b/gi)) {
    const hour24 = Number(hour) % 12 + (meridiem.toLowerCase() === 'p' ? 12 : 0);
    periods.add(hour24 < 6 || hour24 >= 22 ? 'overnight' : 'daytime');
  }
  if (/\bmidnight\b/i.test(question)) periods.add('overnight');
  if (/\b(?:noon|afternoon)\b/i.test(question)) periods.add('daytime');
  if (periods.size === 1) return [...periods][0];
  if (periods.size > 1) return;
  if (/\b(?:overnight|night(?:[ -]time)?)\b/i.test(question)) return 'overnight';
  if (/\b(?:daytime|during the day)\b/i.test(question)) return 'daytime';
}

const monthName = 'January|February|March|April|May|June|July|August|September|October|November|December';
const mentionedMonth = new RegExp(`\\b(?:in|during|on)\\s+(${monthName})\\b|\\b(${monthName})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, 'gi');

function heatSeasonIn(question: string) {
  const months = [...question.matchAll(mentionedMonth)].map(([, afterPreposition, dated]) => afterPreposition ?? dated);
  const outside = months.filter(month => /^(?:June|July|August|September)$/i.test(month));
  if (outside.length) {
    if (outside.length === months.length) {
      const month = outside[0];
      return { within: false, month: month[0].toUpperCase() + month.slice(1).toLowerCase() };
    }
    return;
  }
  if (months.length || /\b(?:in winter|during winter|this winter)\b/i.test(question)) return { within: true };
}

export function statutoryTopic(question: string) {
  if (leashFree.test(question) && !unrelatedParkRule.test(question) && !dogRunArea.test(question)
    && (hoursQuestion.test(question) || (/\bparks?\b/i.test(question) && parkPermission.test(question)))) return 'park-dogs';
  if (residence.test(question) && temperature.test(question) && !unrelatedHeatRule.test(question)) {
    const period = heatPeriod(question);
    if (period === 'overnight') return 'overnight-heat';
    if (period === 'daytime') return 'daytime-heat';
    if (!period && /(?:^|[.!?]\s*)\s*(?:how (?:warm|cold)|what (?:is the )?(?:minimum )?temp(?:s|eratures?)?)\b/i.test(question)
      && /\b(?:must|have to|has to|required|supposed to|needs? to|minimum)\b/i.test(question) && !/\b(?:cool|hot|summer)\b/i.test(question)) return 'heat-minimum';
  }
  if (/\bwindow (?:guards?|fall prevention devices?)\b/i.test(question)) return 'window-guards';
  if (/\b(?:snow(?:s|ed|ing|fall|storm)?|ice|icy)\b/i.test(question)
    && /\b(?:shovel(?:ing)?|clearing|clear|sidewalks?|pavements?|snow removal)\b/i.test(question)) return 'snow';
  if (/\b(?:idle|idling)\b/i.test(question) && /\bparks?\b/i.test(question)) return 'park-idling';
  if (/^how long (?:can|may) (?:a |the )?sidewalk shed stay up[?.!]*$|^how long does (?:a |the )?sidewalk shed permit last[?.!]*$/i.test(question.trim())) return 'shed-term';
  if (/\bsidewalk shed\b/i.test(question) && /\brenew\w*\b/i.test(question)
    && /\b(?:fine|fined|penalties|penal(?:ty|ized))\b/i.test(question) && !/\b(?:how much|what (?:is|are) the penalt\w*)\b/i.test(question)) return 'shed-renewal';
  if (blockedPrivateDriveway.test(question) && /\btow(?:s|ed|ing)?\b/i.test(question) && !unrelatedDrivewayTow.test(question)) return 'driveway-towing';
  if (/\b(?:cash|bills?)\b/i.test(question) && /\b(?:accept|refus|tak|reject)\w*\b/i.test(question)
    && /\b(?:retail|store|bookstore|shop|cashier|register|checkout|restaurant)\b/i.test(question)
    && cashBillAmount(question) !== undefined) return 'cash-bill';
  if (permittedFunction.test(question) && alcohol.test(question) && /\b(?:drink\w*|possess|open container)\b/i.test(question)
    && !/\b(?:sell\w*|sales|underage|bring your own|permit application)\b/i.test(question)) return 'public-drinking';
  if (/\bcarbon monoxide\b/i.test(question) && /\b(?:detectors?|alarms?)\b/i.test(question)
    && /\b(?:deadline|how (?:long|soon)|when)\b/i.test(question) && /\b(?:replac|inoperab|defect|stopp)\w*\b/i.test(question)
    && !/\b(?:commercial|workplace|outdoor|hardwir\w*|charg\w*|expired|expiration|end of (?:its )?life|battery replacement)\b/i.test(question)) return 'defective-detector';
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
const parkDogRestrictedPlaces = /\(ii\) such dogs shall not at any time enter any playground, zoo, swimming pool and swimming pool facility, bathing area and adjacent bathing beach \(unless otherwise permitted by the Commissioner\), bridle path \(unless permitted therein by the Commissioner\), fountain, ballfield, basketball court, handball court, tennis court, or other area prohibited by the Commissioner;/i;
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
const drivewayTowRule = new RegExp([
  '^a\\. Subject to the provisions of this section an owner of a lot containing no more than two dwelling units, or his or her lessee,',
  'may cause any vehicle which is parked in front of his or her private driveway and which blocks the entry or egress of a vehicle',
  'from such property to be removed by a person licensed to engage in towing pursuant to subchapter thirty-one of chapter two of title twenty of the code,',
  'where a person authorized to issue a notice of parking violation has issued such a notice and affixed it to such unlawfully parked vehicle;',
  'the issuance of such a notice shall constitute authorization to the owner of such property, or his or her lessee, to arrange for removal of such unlawfully parked vehicle,',
  'and such removal shall be deemed to be at the request of the person who issued the notice\\.$',
].join(' '), 'i');
const drivewayTowAuthorization = new RegExp([
  '^c\\. 1\\. No vehicle may be removed pursuant to this section without the express written authorization issued to a person licensed to engage',
  'in towing pursuant to subchapter thirty-one of chapter two of title twenty of the code by the owner of such property, or his or her lessee\\.',
  'Such authorization shall include the location of the vehicle to be removed, the make, model, color and license plate number of such vehicle',
  'and a statement that such vehicle was removed pursuant to a notice of parking violation and shall be signed by the owner of such property, or his or her lessee, prior to removal\\.',
  '2\\. A vehicle may not be removed if it is occupied by any person\\.',
].join(' '), 'i');
const cashBillRule = /It shall be unlawful for a food store or a retail establishment to refuse to accept payment in cash from consumers, provided that such food store or retail establishment may refuse to accept payment: 1\. In cash bills denominated above \$(\d+); or 2\. In cash for any telephone, mail, or internet-based transaction, unless the payment for such transaction takes place on the premises of such food store or retail establishment\./i;
const publicDrinkingRule = /No person shall drink or consume an alcoholic beverage, or possess, with intent to drink or consume, an open container containing an alcoholic beverage in any public place except at a block party, feast or similar function for which a permit has been obtained\./i;
const detectorDefectRule = /4\. Where any such device becomes inoperable within one year after installation due to a defect in the manufacture of such device and through no fault of the occupant of such dwelling unit, replace such device within (\d+) calendar days after receiving written notice that such device is inoperable, except that this paragraph shall not apply to class B multiple dwellings or smoke detecting devices in private dwellings;/i;

function offLeashHours(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  if (otherParkAnimal.test(question)) return [];
  const parkRules = passages.filter(passage => passage.titleNumber === '56' && passage.subdivision === '(i)(3)');
  const rule = provision(parkRules, '§ 1-04', parkDogSchedule, 'Rules of the City of New York');
  const restrictedPlaces = provision(parkRules, '§ 1-04', parkDogRestrictedPlaces, 'Rules of the City of New York');
  if (!restrictedPlaces) return [];
  const restrictions: GroundedClaim = { ...restrictedPlaces, kind: 'rule', text: 'NYC’s off-leash hours do not let dogs enter playgrounds, zoos, pools, fountains, ballfields or basketball, handball or tennis courts. Bathing areas, adjacent beaches and bridle paths also require the Parks Commissioner’s permission.' };
  if (namedParkExclusion.test(question)) return [restrictions];
  const times = rule && parkDogSchedule.exec(rule.quote);
  if (!rule || !times) return [];
  const [morning, evening] = times.slice(1).map(time => time.replace(':00 ', ' '));
  return [{ ...rule, kind: 'rule', text: `In designated NYC park areas, dogs may go off leash from opening until ${morning} and from ${evening} until closing, unless park or city health rules prohibit it. Dogs must be licensed, wear their tag, be vaccinated against rabies, and stay under their owner’s control.` }, restrictions];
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
    const setting = /\b(?:keep|maintain|set)\b[^.!?;,]{0,42}\b(?:at|to)\s*$/i.test(before);
    return { value: Number(match[1]), setting, outside: places.some(place => outdoors.test(place)),
      indoor: (places.length > 0 || (readings.length === 1 && !outdoors.test(text))) && !places.some(place => outdoors.test(place)) };
  });
}

function indoorReading(question: string, includeSetting = true) {
  const indoor = temperatureReadings(question).filter(reading => reading.indoor && (includeSetting || !reading.setting));
  return indoor.length === 1 ? indoor[0].value : undefined;
}

function outdoorReading(question: string) {
  const outside = temperatureReadings(question).filter(reading => reading.outside).map(reading => reading.value);
  // Accept unitless shorthand only in a weather statement with an outdoor
  // marker. A bare number elsewhere could be a time, date or address.
  if (!/°\s*c\b|\bcelsius\b|(?<![\w.])\d+\s*c\b/i.test(question)) {
    for (const [, number] of question.matchAll(/(?:\bit(?:['’]s| is| was)\s+|(?:^|[.!?,;]\s*))(-?\d{1,3}(?:\.\d+)?)\s+(?:outside|outdoors?)\b/gi)) {
      outside.push(Number(number));
    }
  }
  return outside.length === 1 ? outside[0] : undefined;
}

const daytimeMinimum = /\(1\) between the hours of (\d+ a\.m\.) and (\d+ p\.m\.), a temperature of at least (\d+) degrees Fahrenheit whenever the outside temperature falls below (\d+) degrees/i;
const overnightMinimum = /a temperature of at least (\d+) degrees Fahrenheit\.$/;

function heatingMinimums(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2029', nightHeatRule);
  if (!rule) return [];
  const legalText = readingCopy(rule.quote);
  const daytime = daytimeMinimum.exec(legalText);
  const night = overnightMinimum.exec(legalText)?.[1];
  if (!daytime || !night) return [];
  const [, start, end, day, trigger] = daytime;
  const date = heatSeasonIn(question);
  const season = 'October 1 through May 31';
  const summary = `From ${season}, homes that are required to have central heat must be at least ${day}°F from ${start} to ${end} when it’s below ${trigger}°F outside, and at least ${night}°F from ${end} to ${start} at any outdoor temperature.`;
  return [{ ...rule, kind: 'rule', text: date?.within === false ? `${date.month} falls outside this heat season. ${summary}` : summary }];
}

function daytimeHeat(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2029', nightHeatRule);
  if (!rule) return [];
  const daytime = daytimeMinimum.exec(readingCopy(rule.quote));
  if (!daytime) return [];
  const [, start, end, minimum, trigger] = daytime;
  const season = 'October 1 through May 31';
  const date = heatSeasonIn(question);
  const outside = outdoorReading(question);
  const condition = `From ${start} to ${end}, it applies during heat season (${season}) in homes where central heat is required, when it’s below ${trigger}°F outside.`;
  if (outside === undefined) {
    const limit = `The daytime minimum is ${minimum}°F indoors when the outdoor temperature is below ${trigger}°F, from ${start} to ${end} during heat season (${season}) in homes where central heat is required.`;
    const text = date?.within === false ? `${date.month} falls outside heat season. ${limit}` : limit;
    return [{ ...rule, kind: 'rule', text }];
  }
  const inside = indoorReading(question, false);
  if (date?.within !== false && outside < Number(trigger) && inside !== undefined) {
    const comparison = `${inside}°F indoors ${inside < Number(minimum) ? 'is below' : 'meets'} the ${minimum}°F daytime minimum`;
    const lead = date?.within ? `At ${outside}°F outside, ${comparison} if central heat is required.`
      : `At ${outside}°F outside, ${comparison} if it’s during heat season and central heat is required.`;
    return [{ ...rule, kind: 'rule', text: `${lead} ${condition}` }];
  }
  const answer = date?.within === false ? `${date.month} falls outside heat season (${season}).`
    : outside < Number(trigger) ? `At ${outside}°F outside, this daytime rule calls for at least ${minimum}°F indoors when the heat-season and central-heat conditions apply.`
      : `At ${outside}°F outside, this daytime rule does not trigger the ${minimum}°F indoor minimum.`;
  return [{ ...rule, kind: 'rule', text: `${answer} ${condition}` }];
}

function overnightHeat(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2029', nightHeatRule);
  if (!rule) return [];
  const minimum = overnightMinimum.exec(readingCopy(rule.quote))?.[1];
  if (!minimum) return [];
  const season = 'October 1 through May 31';
  const scope = `The rule applies from 10 p.m. to 6 a.m. during NYC’s heat season (${season}) in homes where central heat is required, regardless of the outdoor temperature.`;
  const date = heatSeasonIn(question);
  const inside = indoorReading(question);
  if (date?.within === false) {
    return [{ ...rule, kind: 'rule', text: `${date.month} falls outside NYC’s heat season (${season}). The ${minimum}°F overnight minimum applies during that season in homes where central heat is required.` }];
  }
  if (inside === undefined) return [{ ...rule, kind: 'rule', text: `At least ${minimum}°F indoors overnight. ${scope}` }];
  const comparison = `${inside}°F indoors ${inside < Number(minimum) ? 'is below' : 'meets'} the ${minimum}°F overnight minimum`;
  const lead = date?.within
    ? `${comparison} if central heat is required.`
    : `If it’s during heat season and central heat is required, ${comparison}.`;
  const text = `${lead} ${scope}`;
  return [{ ...rule, kind: 'rule', text }];
}

function windowGuards(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  if (smallDwelling.test(question)) return [];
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
  return [{ ...rule, kind: 'rule', text: `A sidewalk shed permit lasts ${days} days. For renewal, any penalties assessed for the shed occupying the public right-of-way must be paid. The total time a shed stays up can depend on renewals.` }, ...sidewalkShedRenewal(passages)];
}

function privateDrivewayTow(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages.filter(passage => passage.subdivision === '(a)'), '§ 19-169', drivewayTowRule);
  if (!rule) return [];
  const lead = missingDrivewayNotice.test(question)
    ? 'No under NYC’s private-driveway towing rule if no authorized person issued and attached a parking violation notice to the vehicle.'
    : 'Before a tow under NYC’s private-driveway rule, someone authorized to issue parking violations must issue and attach a notice to the vehicle.';
  const scope = 'The rule covers a vehicle parked in front of a private driveway that blocks entry or exit. The owner or lessee of a lot with two or fewer dwelling units must use a licensed tow operator.';
  const claims: GroundedClaim[] = [{ ...rule, kind: 'rule', text: `${lead} ${scope}` }];
  const authorization = provision(passages.filter(passage => passage.subdivision === '(c)'), '§ 19-169', drivewayTowAuthorization);
  if (authorization) {
    claims.push({ ...authorization, kind: 'rule', text: 'The owner or lessee must also give the tow operator a signed written authorization before removal. It must include the vehicle’s location, make, model, color and plate number, and state that the removal is under a parking violation notice. The vehicle must be unoccupied.' });
  }
  return claims;
}

function cashBillAmount(question: string) {
  const amounts = new Set([...readingCopy(question.replace(/([a-z])-dollar\b/gi, '$1 dollar')).matchAll(cashDenomination)]
    .map(([, symbol, dollars]) => Number(symbol ?? dollars)));
  if (amounts.size === 1) return [...amounts][0];
}

function cashBill(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 20-840', cashBillRule);
  const threshold = rule && cashBillRule.exec(rule.quote)?.[1];
  const amount = cashBillAmount(question);
  if (!rule || !threshold || amount === undefined) return [];
  const lead = amount > Number(threshold)
    ? `A covered retail or food store can refuse a $${amount} bill under the denomination exception.`
    : `A $${amount} bill falls outside the denomination exception, which applies only above $${threshold}.`;
  return [{ ...rule, kind: 'rule', text: `${lead} The rule generally requires covered stores to accept cash and lets them refuse bills above $${threshold}. Separate exceptions can apply.` }];
}

function publicDrinking(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 10-125', publicDrinkingRule);
  if (!rule) return [];
  const affirmed = /\b(?:permitted (?:block party|feast)|(?:obtained|have|has|issued|granted|secured|got) (?:an? |the )?permit (?:for|covering) (?:the |this |our )?(?:block party|feast))\b/i.test(question)
    && !/\b(?:not|never|without|unsure|pending|if|whether|cancel(?:l)?ed|revoked)\b|n['’]t\b/i.test(question);
  const text = affirmed
    ? 'The cited public-drinking prohibition does not apply at a block party, feast, or similar function with a permit. Any separate conditions of the permit still matter.'
    : 'NYC generally prohibits drinking alcohol or carrying an open alcoholic drink with intent to drink in public places. The cited provision makes an exception for a block party, feast, or similar function if a permit was obtained for it.';
  return [{ ...rule, kind: 'rule', text }];
}

function defectiveDetector(question: string, passages: readonly EvidencePassage[]): GroundedClaim[] {
  const rule = provision(passages, '§ 27-2045', detectorDefectRule);
  const deadline = rule && detectorDefectRule.exec(rule.quote)?.[1];
  const owner = provision(passages, '§ 27-2045', /The owner of a class A multiple dwelling, class B multiple dwelling or private dwelling shall:/i);
  const covered = provision(passages, '§ 27-2045', /Provide and install one or more approved and operational carbon monoxide detecting devices in each dwelling unit/i);
  if (!rule || !deadline || !owner || !covered || /\bclass B\b/i.test(question)) return [];
  return [{ ...rule, kind: 'rule', text: `The owner has ${deadline} calendar days from receiving written notice that the detector is inoperable, if a manufacturing defect caused it to fail within one year of installation and the occupant wasn’t at fault. For carbon monoxide detectors, this deadline applies to Class A multiple dwellings and private dwellings covered by the section.` }];
}

export function statutoryAnswer(question: string, passages: readonly EvidencePassage[]): GroundedAnswer | undefined {
  const topic = statutoryTopic(question);
  if (!topic) return;
  if (/\b(?:new jersey|newark|jersey city|hoboken|connecticut|massachusetts|boston|federal)\b/i.test(question)) return { status: 'insufficient' };
  const claims = topic === 'park-dogs' ? offLeashHours(question, passages)
    : topic === 'overnight-heat' ? overnightHeat(question, passages)
    : topic === 'daytime-heat' ? daytimeHeat(question, passages)
    : topic === 'heat-minimum' ? heatingMinimums(question, passages)
    : topic === 'snow' ? sidewalkSnow(question, passages)
    : topic === 'window-guards' ? windowGuards(question, passages)
    : topic === 'park-idling' ? idlingInParks(question, passages)
    : topic === 'shed-term' ? sidewalkShedTerm(passages)
    : topic === 'driveway-towing' ? privateDrivewayTow(question, passages)
    : topic === 'cash-bill' ? cashBill(question, passages)
    : topic === 'public-drinking' ? publicDrinking(question, passages)
    : topic === 'defective-detector' ? defectiveDetector(question, passages) : sidewalkShedRenewal(passages);
  return claims.length ? { status: 'answered', claims } : { status: 'insufficient' };
}
