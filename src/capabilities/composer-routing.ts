import { findAddressSpan } from '../addresses/address-span';
import { civicPlaceTerms } from '../civic-dictionary/place-terms';
import { canonicalizeCivicServices } from '../civic-dictionary/services';
import { hasFoodSchedule } from '../foodscape/query';
import { englishPantry, foodSnapHandoff, hasFoodAssistanceClause, spanishPantry } from '../foodscape/snap';
import { dobPaymentHelp, isDobPermitPayment, isHousingOverviewQuestion } from '../building-records/query';
import { communityDistrictLabel, hasNumberedCommunityBoardOrDistrict, parseCommunityDistrictDetail, parseCommunityDistricts } from '../locations/community-districts';
import { communityNeighborhoodMention } from '../locations/neighborhoods';
import { playgroundRestroomFilter } from '../playgrounds/query';
import { isIndoorOrLegalHeatQuestion, isNonlocalTemperatureForecast, isOutdoorWeatherQuestion } from '../urban-heat/query';
import { citationQualifier, normalizeCitation, parseCitationLookup, requestedCitationQuery } from '../search/citations';
import { crashReportingGuide, hasTrafficCrashContext } from '../traffic-crashes/query';
import { hasNeighborhoodActivityTopic, walkingDistanceCue } from '../neighborhood/lookup';
import { endsWithWorkforcePlacementCohort } from '../neighborhood-data/workforce-placements';
import { lawInvocation, mapInvocation, resolveCapability,
  type CapabilityInvocation, type CapabilitySelection, type SearchArea } from './registry';
import { busTime, isBusArrivalQuestion } from '../bus-performance/query';
import { billReferences } from '../council-bills/query';
import { contractKeys } from '../city-contracts/query';
import { awardKeys, awardProjectCodes } from '../city-awards/query';
import { capitalSubId } from '../capital-funding/query';
import { timelineLineReference } from '../capital-timeline/query';
import { readSpendingQuery } from '../capital-spending/query';
import { snapshotMapTools } from './snapshot-map-tools';

type Options = Omit<Parameters<typeof resolveCapability>[1], 'area' | 'assumePlaceLookup'>
  & { selectedArea?: SearchArea };

export type ComposerSelection = CapabilitySelection | {
  kind: 'unmatched'; prompt: string; reason?: 'continuation' | 'handoff'; source?: { label: string; url: string };
};

export const unmatchedQuestion = { kind: 'unmatched', prompt: 'No specific NYC tool matched yet. Try another phrase or choose a tool.' } as const;
const locationOnly = /^(?:(?:at|near|around|by)\s*)?$/i;
const bareNumber = /^\d+[a-z]?(?:[-–]\d{1,2}[a-z]?)?[.?!]*$/i;
const legalSource = /\b(?:statutes?|ordinances?|admin(?:istrative)?\.? code|(?:nyc|city|local|state)(?:\s+\w+){0,5}\s+laws?|(?:find|read|open|look up) (?:the )?law|laws? (?:about|for|on|requires?)|(?:is it|is this) (?:legal|illegal) to \w+|do i need (?:a |an )?(?:permit|license) to \w+|(?:how much|what is) (?:is )?(?:the )?(?:fine|penalty) for \w+)\b/i;
const heatTopic = /\b(?:heat(?:ing)?|temperature|temps?|warm|hot|cold|degrees?|radiators?)\b/i;
const heatingRequirement = /\b(?:required|minimum|must|has to|have to|needs? to|is .+ enough|what time|when .+ turn on)\b/i;
const rentIncrease = /\b(?:can|may|must|when|how much)\b[^?!]{0,40}\blandlord\b[^?!]{0,35}\b(?:raise|increase)\s+(?:(?:my|the|our)\s+)?rent\b/i;
const billPayment = /^(?:(?:please|(?:can|could|would|will) you)\s+)*(?:pay|make (?:a|the) payment (?:for|on))\b[^.!?;]*\bbills?\b/i;
const statenIslandFerry = /\bstaten island ferry\b/i;
const ferryScheduleRequest = /\b(?:what time|(?:next|last) staten island ferry|schedules?|timetables?|depart(?:s|ing|ures?)?|leav(?:e|es|ing)|running|delays?|delayed|cancell?ed)\b/i;
const joined = /\s+(?:and|or|also)\s+|[;\n]\s*/i;
const coordinatingWord = /\s+(?:and|or|also)\b/i;
const lookupVerb = 'show|find|check|map|plot|draw|locate|identify|display|tell|list|count|look(?:up)?|pull|search|dime|busca|muestra';
const requestOpening = new RegExp(String.raw`(?:^|[.!?]\s+)\s*(?:(?:please|favor de|por favor)[,\s]+)?(?:${lookupVerb}|read|quote|open|compare|what|where|when|which|who|how|is|are|was|were|do|does|did|can|could|will|would|should|may|que|qué|dónde|necesito|quiero|i (?:need|want|would like|am looking)|i['’]m looking)\b`, 'iu');
const continuationWord = new RegExp(`^(?:a|an|the|any|some|what(?:['’]s)?|which|where|how|can|could|would|should|i|you|me|please|${lookupVerb}|up|for|free|public|accessible|wheelchair|monthly|annual|rent|311)$`, 'iu');
const separateRestrooms = /\bplay\s?grounds?\s+(?:accessible\s+)?(?:restrooms?|bathrooms?|toilets?|comfort stations?)\b/i;
const listedRestroom = new RegExp(`^(?:(?:a|an|the|listed|public|accessible|wheelchair[- ]accessible)\\s+)*${civicPlaceTerms.restroom.source}`, 'i');
const monthlyRequests = /\b311\s+(?:service\s+)?(?:complaints?|requests?|calls?)\b/i;
const openCitation = /§+\s*$|\b(?:read|open|quote|pull (?:up|the)|show|what does|text|wording)\b[^.!?]*\b(?:administrative code|admin code|charter|rcny)(?:\s+section)?\s*$/i;
const offLeash = /\b(?:off[-\s]+(?:the\s+)?leash|unleashed|without (?:a |the )?leash)\b/i;
const parkContext = /\b(?:parks?|dog runs?|nyc|new york city)\b/i;
const openRequirement = /\b(?:required|supposed|allowed|permitted|expected|have|has|need|needs) to$/i;
const unfinishedQualifier = /\b(?:with|without|for|from|of|by|under|de|involving|(?:list(?:s|ed)?|describ(?:es|ed)) as|with working|(?:open|close|serv(?:e|es|ing)(?: food)?|due|available) on|scheduled for|(?:abren?|cierran?|atienden?|sirven?) (?:el|los|la|las))(?:\s+(?:a|an|the|my|some|la|el|los|las))?$|\b(?:(?:with|has|have)(?:\s+(?:an?|the))?|(?:list(?:s|ed)?|describ(?:es|ed)) as)\s+(?:accessible|wheelchair(?:[- ]accessible)?|inclusive|listed|public)$/i;
const openModifier = /\b(?:(?:that|which|que)(?:\s+(?:are|is|were|was|has|have|can|will|open|serv(?:e|es)|abren|sirven|sean|son))?(?:\s+(?:accessible|wheelchair|el|los))?|within(?:\s+(?:easy\s+)?walking)?|through|(?:have|has)(?:\s+(?:an?|accessible|wheelchair))?)$/iu;
const pendingCondition = /\b(?:(?:if|unless|whether)(?:\s+(?:it|it['’]s|the|my|there|there is|there are|i|we|they))?|(?:compared?\s+)?(?:between|versus|vs\.?|than)|compared?\s+(?:with|to)|(?:before|after)(?:\s+(?:the|a|an|about))?)$/i;
const pendingAlternative = /\b(?:and|or|y|o|also|together|along)(?:\s+(?:also|tambi[eé]n|adem[aá]s|with|a|an|the|un|una|el|la|public|accessible|wheelchair(?:[- ]accessible| access)?|open|listed|nearby|orientaci[oó]n|ayuda|para|pedir))*$/iu;
const generalPermit = /\b(?:permits?|applications?)\b/i;
const unfinishedTime = /\b(?:currently|right|right this|as of|at the moment of|(?:outside|outdoors?|during|since|until|by) (?:this|next|last))$/i;
const openClockTime = /\b(?:at|from|until|after|before|by)\s+\d{1,2}(?::\d{0,2})?(?:\s*[ap]\.?)?$/i;
const openTemperatureSubject = /\b(?:how (?:warm|hot|cold)|what temperature)\s+(?:is|was|does|did|will|can|must)(?:\s+(?:a|an|the|my|our|your|this|that|heated))*$/i;
const openHeatingPredicate = /\bwhat (?:heat|temperature) (?:must|should|does|do)(?:\s+(?:(?:a|the|my|our|your)(?:\s+(?:landlord|owner|building))?|i|we|you))?$/i;
const openHeatingDetail = /\bkeep(?:\s+(?:a|an|my|the|your|our)(?:\s+nyc)?)?$|\b(?:apartment|unit|bedroom|indoors)\s+at$|\benough under(?:\s+(?:nyc|city|the)(?:\s+heating)?)?$/i;
const openTemperatureComparison = /\b(?:and|while)\s+(?:(?:my|our|the)\s+(?:apartment|bedroom|unit|home)|it)(?:\s+(?:is|was|reached|dropped to|rose to))?$|(?:^|[.!?]\s+)(?:what|how(?:\s+much(?:\s+(?:heat|warmth))?)?|when|where)$/i;
const temperatureUnit = '(?:°\\s*f?\\b|degrees?\\b)';
const indoorTemperatureLocation = '(?:inside|indoors?|in (?:my|our|the) (?:apartments?|rooms?|bedrooms?|units?|homes?))';
const indoorTemperatureFact = new RegExp(
  `(?:^|[.!?]\\s+)(?:(?:at|in|on|during|this|last)\\b[^!?]{0,65}\\s+)?(?:(?:my|our|the)\\s+(?:apartments?|rooms?|bedrooms?|units?|homes?)\\b[^.!?]{0,40}\\b\\d{2}\\s*${temperatureUnit}|it(?:['’]s| (?:is|was))\\b[^!?]{0,85}\\b\\d{2}\\s*${temperatureUnit}\\s+${indoorTemperatureLocation}\\b)`, 'i');
const heatCompliance = String.raw`(?:meet|satisfy|comply with)\s+(?:the\s+)?`;
const heatRuleQualifier = String.raw`(?:apartment|nyc|city|legal|daytime|overnight|minimum)`;
const asksAboutHeatingRule = new RegExp(String.raw`\b(?:what|how|must|required|requirements?|minimum|enough|allowed|legal|too (?:cold|hot)|(?:is|was) (?:it|that|this)|${heatCompliance}(?:${heatRuleQualifier}\s+){0,3}heat(?:ing)?\s+(?:rule|standard|requirement)s?)\b`, 'i');
const incompleteHeatCheck = new RegExp(String.raw`\b(?:provid(?:e|es|ing)|get(?:s|ting)?|receiv(?:e|es|ing)|(?:is|was) (?:that|it|this)) enough$|\b${heatCompliance}(?:${heatRuleQualifier}(?:\s+heat(?:ing)?)?|heat(?:ing)?)$|\b(?:is|was) (?:that|it|this) (?:below|above)(?:\s+(?:the|a|an)(?:\s+(?:legal|daytime|overnight))?(?:\s+heat(?:ing)?)?)?$`, 'i');
const pendingPredicate = /\b(?:is|was|were|are|be|been|being|(?:is|was|were|are) in(?: the)?|(?:can|could|would|should|must)(?: (?:i|we|you|they|it))?|(?:violations?|records?) remain|(?:311 )?(?:requests?|complaints?) came)$/i;
const openInjuryClause = /\b(?:(?:where|in which)(?:\s+(?:(?:a|an|the)|(?:(?:a|the)\s+)?(?:cyclists?|pedestrians?|drivers?|people)(?:\s+(?:was|were|got))?))?|(?:crashes|collisions)\s+injur(?:ed|ing)(?:\s+(?:a|the|people))?)$/i;
const weatherReadingDraft = /\b(?:will|would|could|might)\s+(?:it|the (?:air )?temperature)\s+(?:be|get|reach|hit)\s+\d{2,3}\s*°\s*f\s+(?:outside|outdoors?)(?:\s+(?:on|at|in|near|around))?$/i;
const openWeatherPredicate = /\b(?:will|would|could|might)\s+the (?:air |outdoor )?temperature(?:\s+(?:be|get|reach|hit)(?:\s+\d{2,3}\s*°\s*f)?)?$/i;
const openForecastDetail = /\b(?:(?:last|this|next)|(?:at|in|near|around|by)(?:\s+(?:san|santa|st\.?|fort|new))?)$/i;
const forecastScope = /\b(?:weather|forecasts?|outdoors?|outside|nyc|new york city|brooklyn|queens|manhattan|bronx|staten island)\b|\b(?:near|around|by|at)\s+[\p{L}\d]/iu;
const unfinishedForecastQualifier = /,\s*$/;
const unfinishedBoroughQuestion = /\b(?:which|what) borough(?:\s+(?:(?:has|had|reported|recorded)(?:\s+[^.!?]{0,45})?))?$/i;
const unfinishedPlace = /\b(?:near|around|at|by|in)\s+(?:(?:the|a|an)|\d+[a-z]?(?:-\d+[a-z]?)?)$/i;
const unfinishedWalkingLocation = new RegExp(`${walkingDistanceCue.source}\\s*$`, 'i');
const unfinishedPlaceName = /\b(?:near|around|at|by|in)\s+(?:the\s+)?(?:community (?:board|district)|city council district|(?:manhattan|bronx|brooklyn|queens|staten island)\s+(?:cd|cb))$/i;
const unfinishedHousehold = /\b(?:poverty (?:threshold|cutoff|line))\b[^?.!]*\bfor\s+(?:(?:a\s+)?(?:family|household)(?:\s+(?:of|with))?\s*)?(?:(?:one|two|three|four|five|\d+)\s*(?:adult(?:\s+parents?|s)?|parents?|children|kids)?(?:\s+(?:and|with|plus)(?:\s+(?:one|two|three|four|five|\d+))?)?)?$/i;
const abbreviationAtEnd = /\b(?:[a-z]\.){1,}$|\b(?:st|ave|rd|vs|mr|mrs|dr|etc)\.$/i;
const reportingPeriodAtEnd = /\b(?:in|for|during|on|from)\s+(?:(?:the\s+)?(?:fiscal|calendar|school|academic)\s+year\s+|fy\s*|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(?:\d{1,2},?\s+)?)?20\d{2}(?:[-–]\d{2})?$/i;
const districtQualifier = /\b(?:in|for|near|around|by|at|en|de)\s+/giu;
const nextRequest = new RegExp(`(?:[,;]?\\s+\\b(?:and|or|also|y|o)\\s+|;\\s*)(?:(?:please|also|can you|could you|then)\\s+)*(?:(?:${lookupVerb})\\b|(?:how|what|which|where|when|cómo|dónde)\\s+(?:are|is|do|does|can|could|many|much)\\b)`, 'iu');
const attributionRequest = /\b(?:source|citation|reference|link)\b/i;
const topicAwaitingDetail: Partial<Record<CapabilityInvocation['id'], RegExp>> = {
  'after_hours.permits': /\b(?:(?:after[- ]hours|late[- ]night|night(?:[- ]?time)?|overnight) (?:construction|work)|(?:permits|variances) (?:that )?allowed(?: overnight)?)$/i,
  'building_records.hpd': /\b(?:dob(?: now)? (?:construction )?permits?(?: for (?:construction|work)(?: at)?)?|(?:building permit|hpd (?:housing )?violation)|open (?:hpd|(?:housing )?violations)(?: listed)?|housing violations that hpd(?: still)?(?: lists?)?|(?:hra|human resources administration)(?: office)?|rent[- ]stabilized(?: buildings?)?|(?:on (?:the )?|listed in (?:the )?|and (?:the )?|(?:together|along) with (?:the )?)(?:rent stabilization|rent)|(?:has|and) hpd|permit history for (?:the )?dob(?: sprinkler)?|sprinkler construction)$/i,
  'geography.districts': /\b(?:city council|community board|community district|school district boundary|(?:find|map|show) (?:the )?police precinct|map (?:the )?boundary(?: of (?:the )?police)?)$/i,
  'mta.step_free_stations': /\b(?:(?:step[- ]free|accessible) subway|step[- ]free|subway (?:station )?elevators?(?: (?:is |are )?(?:down|out(?: of service)?))?|for (?:uptown|downtown|northbound|southbound|manhattan[- ]bound|brooklyn[- ]bound))$/i,
  'health.restaurant_grades': /\b(?:(?:restaurant|health) inspection|[abc][- ]grade restaurants?)$/i,
  'dot.alternate_parking': /\b(?:alternate|alt)[- ]side$|^\s*(?:will|would|could|can|does|did|is|was)\b[^.!?]*\b(?:alternate|alt)[- ]side parking$|\bsuspend(?:ed|s) on(?: (?:christmas|new year['’]s|thanksgiving))?$/i,
  'dsny.trash_pickup': /\b(?:(?:when|what day|which day)(?:[’']s|\s+is)\s+(?:the\s+)?(?:trash|recycling|garbage)|(?:dsny|sanitation)(?: (?:pick(?:s|ing)?(?: up)?|collect(?:s|ing)?)(?: (?:the|my|our))?)?)$/i,
  'stormwater.depth_bands': /\b(?:live|current|active) flash flood$|\b(?:map|model(?:ed)?) stormwater$|\bwhat does (?:the )?(?:modeled )?stormwater flood(?:ing)?$|\bstormwater flood (?:depth|risk) (?:is|was)$/i,
  'foodscape.nearby': /\b(?:(?:food pantr(?:y|ies)|community kitchens?) (?:(?:still )?open|serv(?:e|ing)(?: food)?(?: on)?)|(?:despensas|cocinas) (?:de alimentos )?(?:est[aá]n|(?:est[aá]n )?abiertas(?: (?:el|los|la|las))?|sirven(?: (?:el|los|la|las))?)|(?:ayuda|orientaci[oó]n) para (?:pedir|solicitar))$/iu,
  'neighborhood.records': /\b(?:slam|street license and activity map)(?:'s|’s|(?: snapshot)? (?:covers?|shows?|(?:has|have) records of))(?: (?:permitted|licensed))?(?: street(?: event)?)?$/i,
  'street_trees.nearby': /\bstreet tree$/i,
  'neighborhood_data.lookup': /\b(?:households? (?:had|have|with|without) broadband|household broadband|how (?:did|do) (?:the )?poverty rates?(?: (?:in|for|during)(?: (?:19|20)\d{2})?)?|(?:full[- ]time and part[- ]time|part[- ]time and full[- ]time) placement|placements (?:divided|split)(?: (?:into|by)(?: (?:full|part)[- ]time)?)?|privacy|workforce\s*1 job|job training services from)$|\b(?:what (?:share|percentage)|how many)\b[^.!?]*\bworkforce placements(?: (?:were|are)(?: (?:full|part)(?:[- ]time)?(?: and (?:full|part)(?:[- ]time)?)?)?)?(?: in)?$/i,
  'dcas.public_hearings': /\bpublic hearings (?:took|(?:from|in|on|by)(?: the)?(?: city)?)$|\bhearings? (?:that (?:were )?)?(?:published|posted|listed|announced|appeared)(?: (?:in|on|by)(?: the)?(?: city)?)?$/i,
  'oti.public_computers': /\bpublic computers can(?: i| we| you)?$|\bpublic computers?(?: (?:i|we|you)(?: can(?: use)?)?)? on(?: a)?$|\bpublic computer (?:i|we|you)(?: can(?: use)?)?$|^\s*(?:show|list|find)\b[^.!?]*\bpublic computers (?:that are )?available$/i,
  'linknyc.nearby': /\blinknyc(?: wi[- ]?fi)?$/i,
  'dot.open_streets': /\bopen streets operating$/i,
  'playgrounds.nearby': /\b(?:inclusive|accessible) play$/i,
  'operations.public_restrooms': /\bwith (?:a )?changing$/i,
  'heat.outdoor_exposure': /\b(?:how (?:hot|warm|cold)\s+(?:do|did|does)\s+(?:the )?(?:historical )?summer(?: afternoons?)?|modeled summer)$/i,
  'parks.capital_projects': /\bparks?\s+capital(?: construction)?$/i,
  'bikestat.summonses': /\b(?:e[-\s]?bike|bicycle|cycling)\s+summons$|\bhow many\b[^.!?]*\bsummonses were$/i,
  'boardstat.monthly_requests': /\b311 service request$/i,
  'dep.rain_gardens': /\brain gardens? with constructed$/i,
  'council.schedule_c': /\bfrom schedule$/i,
  'nypd.traffic_crashes': /\b(?:crashes|collisions) with (?:a )?(?:cyclists?|pedestrians?|drivers?)$/i,
};

function hasPreviewEvidence(text: string, hasReportingPeriod: boolean) {
  if (findAddressSpan(text, text.length, true) || communityNeighborhoodMention(text)) return true;
  if (hasReportingPeriod || endsWithWorkforcePlacementCohort(text)) return true;
  return [...text.matchAll(districtQualifier)].some(clause =>
    parseCommunityDistrictDetail(canonicalizeCivicServices(text.slice(clause.index + clause[0].length), 'CB')) !== undefined);
}

export function shouldPreviewTool(input: string, selection: ComposerSelection, selectedArea?: SearchArea) {
  if (selectedArea || selection.kind !== 'ready' && selection.kind !== 'missing') return true;
  const text = input.trim().replace(/[,;:]+$/, '');
  const id = selection.invocation.id;
  if (id === 'council.bill_tracker' && billReferences(text).length) return true;
  if (id === 'dcas.contract_opportunities' && contractKeys(text).length) return true;
  if (id === 'dcas.contract_awards' && (awardKeys(text).length || awardProjectCodes(text).length)) return true;
  if (id === 'council.capital_funding' && capitalSubId(text)) return true;
  if (id === 'omb.capital_timeline' && timelineLineReference(text)) return true;
  if (id === 'operations.capital_spending' && readSpendingQuery(text).reference) return true;
  if (id === 'law.search' && (parseCitationLookup(text)
    || requestedCitationQuery(text) && citationQualifier(normalizeCitation(text)).book)) return true;
  // A topic match can route a submitted question. A live label needs a
  // completed request or an independent detail that narrows the lookup.
  const endedRequest = /[?!]$/.test(text) || text.endsWith('.') && !abbreviationAtEnd.test(text) && requestOpening.test(text);
  const snapHandoff = foodSnapHandoff(text);
  const hasReportingPeriod = reportingPeriodAtEnd.test(text);
  if (!endedRequest && !snapHandoff && !hasPreviewEvidence(text, hasReportingPeriod)) return false;
  // A pantry address alone leaves room for an application question.
  if (id === 'foodscape.nearby' && !endedRequest && !snapHandoff && (englishPantry.test(text) || spanishPantry.test(text))
    && (hasFoodAssistanceClause(text) || !hasFoodSchedule(text))) return false;
  // A later qualifier or a second request takes precedence over earlier evidence.
  if (unfinishedQualifier.test(text) || openModifier.test(text) || pendingCondition.test(text)
    || pendingAlternative.test(text) || unfinishedTime.test(text) || pendingPredicate.test(text) || unfinishedPlaceName.test(text)) return false;
  if (id === 'geography.districts' && unfinishedBoroughQuestion.test(text)) return false;
  if (id === 'neighborhood.records' && unfinishedWalkingLocation.test(text)) return false;
  if (id === 'heat.outdoor_exposure' && (openTemperatureSubject.test(text) || weatherReadingDraft.test(text)
    || openWeatherPredicate.test(text) || openForecastDetail.test(text)
    || isOutdoorWeatherQuestion(text) && (unfinishedForecastQualifier.test(input.trim())
      || !forecastScope.test(text) && !/[.!?]$/.test(text)))) return false;
  if (!hasReportingPeriod && unfinishedPlace.test(text)) return false;
  if (id === 'neighborhood_data.lookup' && unfinishedHousehold.test(text)) return false;
  // A street address can trigger the nearby-records fallback before the
  // draft has distinguished event permits from construction or another filing.
  if (id === 'neighborhood.records' && generalPermit.test(text) && !hasNeighborhoodActivityTopic(text)) return false;
  const continuation = nextRequest.exec(text);
  if (continuation) {
    const tail = text.slice(continuation.index);
    if (!attributionRequest.test(tail) && !snapHandoff && !isHousingOverviewQuestion(text)
      && !(id === 'mta.step_free_stations' && civicPlaceTerms.restroom.test(text) && civicPlaceTerms.publicSeating.test(text))) {
      const lead = text.slice(0, continuation.index);
      const first = resolveCapability(lead, { area: 'neighborhood', assumePlaceLookup: false,
        hasAddressFragment: Boolean(findAddressSpan(lead, lead.length, true)) });
      if (matched(first)?.id === id && !/[.!?]$/.test(tail)) return false;
    }
  }
  if (id === 'law.search' && openCitation.test(text)) return false;
  if (id === 'law.search' || id === 'law.rule_summary') {
    if (openRequirement.test(text) || openHeatingPredicate.test(text) || openClockTime.test(text)
      || heatTopic.test(text) && openHeatingDetail.test(text)
      || (heatTopic.test(text) || /°/.test(text)) && openTemperatureComparison.test(text)
      || indoorTemperatureFact.test(text) && !asksAboutHeatingRule.test(text)
      || incompleteHeatCheck.test(text)
      || offLeash.test(text) && !parkContext.test(text)) return false;
  }
  if (id === 'nypd.traffic_crashes' && (!hasTrafficCrashContext(text) || /\btraffic$/i.test(text) || openInjuryClause.test(text))) return false;
  return !topicAwaitingDetail[id]?.test(text);
}

function matched(selection: CapabilitySelection) {
  return selection.kind === 'missing' || (selection.kind === 'ready' && !selection.basis)
    ? selection.invocation : undefined;
}

function combinedTools(question: string, current: CapabilitySelection, options: Options, address?: string): Extract<CapabilitySelection, { kind: 'choose' }> | undefined {
  const { restroom, playground, publicSeating } = civicPlaceTerms;
  if (separateRestrooms.test(question) && current.kind === 'ready' && current.invocation.id === 'playgrounds.nearby') {
    return { kind: 'choose', prompt: 'Do you want playgrounds with accessible restrooms or any accessible public restroom?',
      choices: [current.invocation, mapInvocation('restrooms', question, options.location)] };
  }
  const parts = question.split(joined).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2 || parseCitationLookup(question) || requestedCitationQuery(question) || foodSnapHandoff(question) || isHousingOverviewQuestion(question)
    || (current.kind === 'ready' && current.invocation.id === 'mta.step_free_stations'
      && restroom.test(question) && publicSeating.test(question))) return;

  const districts = parseCommunityDistricts(canonicalizeCivicServices(question, 'CB'));
  const community = districts.values.size === 1 ? communityDistrictLabel([...districts.values][0]) : undefined;
  const attachedPlaygroundRestroom = playgroundRestroomFilter(question);
  const choices = new Map<string, CapabilityInvocation>();
  for (const raw of parts) {
    let part = raw.replace(/[?.!,]+$/, '');
    const partHasAddress = Boolean(findAddressSpan(part, part.length, true));
    if (!partHasAddress && address && !options.location) part += ' near ' + address;
    if (community && /\bmonthly\b/i.test(part) && monthlyRequests.test(part)) {
      // An isolated monthly 311 alternative can use the district named in the other clause.
      part = 'How many ' + part.slice(part.search(monthlyRequests)).replace(/\s+for me\b/i, '') + ' in ' + community;
    }
    const candidate = resolveCapability(part, {
      area: 'neighborhood', assumePlaceLookup: false,
      location: options.location, hasAddressFragment: Boolean(partHasAddress || address),
    });
    const invocation = matched(candidate) ?? (
      candidate.kind === 'choose' && restroom.test(part) && !playground.test(question)
        && snapshotMapTools.restrooms.matches(part) ? mapInvocation('restrooms', part, options.location) : undefined
    );
    if (invocation?.id === 'operations.public_restrooms' && attachedPlaygroundRestroom && listedRestroom.test(raw)) continue;
    if (invocation && !choices.has(invocation.id)) choices.set(invocation.id, invocation);
  }
  return choices.size > 1 ? {
    kind: 'choose', prompt: 'Which tool would you like to use first?', choices: [...choices.values()],
  } : undefined;
}

export function resolveComposerCapability(input: string, options: Options = {}): ComposerSelection {
  const question = input.trim();
  const area = options.selectedArea ?? 'neighborhood';
  const current = resolveCapability(question, {
    area, location: options.location, hasAddressFragment: options.hasAddressFragment,
    assumePlaceLookup: Boolean(options.selectedArea),
  });
  if (current.kind === 'invalid') return current;
  const exactLegalRequest = current.kind === 'ready' && current.invocation.id === 'law.search' && !current.basis;
  if (!exactLegalRequest && isBusArrivalQuestion(question)) {
    return { kind: 'unmatched', reason: 'handoff',
      prompt: 'For live NYC bus arrivals and delays, check MTA Bus Time.', source: busTime };
  }
  if (!exactLegalRequest && isDobPermitPayment(question)) {
    return { kind: 'unmatched', reason: 'handoff', ...dobPaymentHelp };
  }
  if (!exactLegalRequest && billPayment.test(question)) {
    return { kind: 'unmatched', reason: 'handoff', prompt: 'Use your provider’s payment page to pay a bill.' };
  }
  const reporting = crashReportingGuide(question);
  if (reporting && !exactLegalRequest) {
    return { kind: 'unmatched', reason: 'handoff', prompt: 'For help with a vehicle crash report, use NYC311’s guide.', source: reporting };
  }
  if (!options.selectedArea && bareNumber.test(question)
    && !(current.kind === 'ready' && current.invocation.id === 'dcas.contract_opportunities')) return unmatchedQuestion;
  if (!options.selectedArea && hasNumberedCommunityBoardOrDistrict(question)
    && !parseCommunityDistricts(canonicalizeCivicServices(question, 'CB')).rest.replace(/[!?.\s]/g, '')) return unmatchedQuestion;
  const complete = findAddressSpan(question, question.length, true);
  const span = complete ?? findAddressSpan(question, question.length);
  if (!options.selectedArea && span && locationOnly.test(question.slice(0, span.start).trim())
    && /^[.,!?\s]*$/.test(question.slice(span.end))) return unmatchedQuestion;
  const choice = combinedTools(question, current, options, complete ? question.slice(complete.start, complete.end) : undefined);
  if (choice) return choice;
  // A conjunction can start a new request. Wait while that request still lacks a subject.
  if (!options.selectedArea && matched(current) && !endsWithWorkforcePlacementCohort(question)) {
    const clauses = question.split(coordinatingWord);
    const tail = clauses.at(-1)!.replace(/[.!?]+$/, '').trim();
    if (clauses.length > 1 && (!tail || tail.split(/\s+/).every(word => continuationWord.test(word)))) {
      return { kind: 'unmatched', reason: 'continuation', prompt: 'What else would you like to check?' };
    }
  }
  if (current.kind === 'ready' && current.basis === 'law-fallback' && !legalSource.test(question)
    && statenIslandFerry.test(question) && ferryScheduleRequest.test(question)) {
    return { kind: 'unmatched', reason: 'handoff',
      prompt: 'AskNowNYC can’t verify live Staten Island Ferry departures or delays. Check the published schedule for planned trips.',
      source: { label: 'NYC DOT Staten Island Ferry schedule', url: 'https://www.nyc.gov/html/dot/html/ferrybus/siferryschedule.shtml' },
    };
  }
  if (current.kind !== 'ready' || current.basis !== 'law-fallback' || area === 'laws') return current;
  if (isNonlocalTemperatureForecast(question)) return { kind: 'unmatched', reason: 'handoff',
    prompt: 'AskNowNYC covers New York City. For a forecast, check your local weather service.' };
  if (legalSource.test(question) || rentIncrease.test(question)
    || heatTopic.test(question) && heatingRequirement.test(question) && isIndoorOrLegalHeatQuestion(question)) {
    return { kind: 'ready', invocation: lawInvocation('law.search', question) };
  }
  return unmatchedQuestion;
}
