import { isCouncilBillQuestion } from '../council-bills/query';
import { isAccountabilityDraft } from '../accountability/query';
import everydayLawQuestions from '../../evaluation/everyday-law-questions.json';
import { contractTimelineQuestion, isContractTimelineQuestion } from '../building-records/contract-timeline';
import { findAddressSpan, replaceAddressSpan } from '../addresses/address-span';
import { readNycCalendarDate } from '../after-hours/query';
import { broadbandDisclosureQuestion, broadbandPlanAnswerTopic, broadbandRestrictionQuestion, isBroadbandPlanLawQuestion } from '../ai/reviewed-broadband-plan';
import { parseBoardStatQuestion } from '../boardstat/query';
import { buildingQuestionDraft, housingDraft, permitDraft, permitWorkDraft, rentQuestionDraft } from '../building-records/query';
import { completeCouncilDistrictMember } from '../civic-dictionary';
import { canonicalizeAccessibilityTerms } from '../civic-dictionary/place-terms';
import { organicsTerms } from '../civic-dictionary/service-aliases';
import { canonicalizeCivicServices } from '../civic-dictionary/services';
import { parseCommunityBudgetQuestion } from '../community-budget/query';
import { councilFundingSuggestions } from '../council-funding/query';
import { snapPantryExample } from '../foodscape/snap';
import { rateExample, thresholdExample, workforceExample } from '../neighborhood-data/query';
import { internetPrivacyQuestion, isInternetPrivacyDraft } from '../neighborhood-data/internet-privacy';
import { isSchoolFundingDraft, schoolFundingExample, schoolFundingNearbyExample } from '../neighborhood-data/school-funding';
import { placementComparison, placementExample } from '../neighborhood-data/workforce-placements';
import { isStepFreeQuestion, stationQuestion, stationsDraft } from '../step-free/query';
import { stormwaterDraft } from '../stormwater/query';
import { crashQuestion, parseTrafficCrashQuestion, trafficCrashFilter } from '../traffic-crashes/query';
import { capabilities, resolveCapability, restroomSearchArea, type CapabilityId } from './registry';
import { busRouteSuggestions } from '../bus-performance/query';
import { snapshotMapTools } from './snapshot-map-tools';

export type SuggestionArea = (typeof capabilities)[CapabilityId]['area'];
export type QuestionSuggestion = { question: string; area: SuggestionArea; label?: string };
export const addressSlot = '[NYC address]';

type Pattern = { question: string; keywords?: string };

const patterns: Record<SuggestionArea, readonly Pattern[]> = {
  laws: [
    { question: 'How warm does my landlord have to keep my apartment in winter?', keywords: 'heat heating turn on radiators minimum temperature' },
    { question: 'How warm must my NYC apartment be overnight?', keywords: 'heat heating night midnight temperature' },
    { question: 'Where is smoking banned in NYC?', keywords: 'smoke cigarette tobacco ban' },
    { question: 'How soon do I have to shovel my sidewalk after it snows?', keywords: 'snow removal ice clear shoveling' },
    { question: 'When are dogs allowed off leash in NYC parks?', keywords: 'offleash dogs leash hours 56 RCNY' },
    { question: 'Can I double park my personal car beside a parked car on a NYC street to unload a couple boxes if I turn on my hazard lights?', keywords: 'parking unloading curb' },
    { question: 'Can my NYC boss cut my shifts because I asked about using protected paid sick leave?', keywords: 'sick time retaliation worker rights' },
    { question: 'My apartment building has an elevator without a viewing mirror. Does the landlord have to put one in?', keywords: 'tenant rights elevator mirror self-service' },
    ...everydayLawQuestions.map(({ question, alternate }) => ({ question, keywords: alternate })),
  ],
  neighborhood: [
    { question: `What business licenses are near ${addressSlot}?`, keywords: 'licensed permitted stores businesses DCWP' },
    { question: `Which outdoor dining licenses are near ${addressSlot}?`, keywords: 'sidewalk cafe restaurant patios seating' },
    { question: 'Which pending liquor license applications are in Manhattan Community District 1?', keywords: 'alcohol bars licenses applications' },
    { question: 'Which cannabis licenses are in Manhattan Community District 6?', keywords: 'dispensary dispensaries marijuana' },
    { question: 'Which street events are in Brooklyn Community District 4?', keywords: 'SLAM block party parades street fairs permits' },
  ],
  'after-hours': [
    { question: `Were there any DOB after-hours variance permits near ${addressSlot}?` },
    { question: `Were there after-hours construction permits near ${addressSlot} on November 28, 2026?`, keywords: 'DOB variance AHV weekend Saturday noise work hours' },
    { question: `Which after-hours variance permits were listed near ${addressSlot} on November 28, 2026 at 8 AM?`, keywords: 'DOB construction time window' },
  ],
  'building-records': [
    { question: buildingQuestionDraft, keywords: 'HPD violations housing code landlord apartment building records' },
    { question: `How many open HPD violations are at ${addressSlot}?`, keywords: 'building record counts severity' },
    { question: rentQuestionDraft, keywords: 'rent stabilization HCR registered rental apartment rent-stabilized building' },
    { question: housingDraft, keywords: 'housing journey overview tenant rights renter building violations' },
    { question: permitDraft, keywords: 'DOB NOW permit history building records construction jobs filings issued sign off' },
    { question: permitWorkDraft, keywords: 'data centre datacenter DOB permits signed off interior modifications' },
    { question: contractTimelineQuestion, keywords: 'Checkbook NYC contract history timeline fms revision transfer Sabey DCAS public spending HRA office lease' },
    { question: `Show sprinkler permits at ${addressSlot}.`, keywords: 'DOB construction sprinkler work filing' },
  ],
  stormwater: [
    { question: stormwaterDraft, keywords: 'heavy rain flooding flood risk ponding modeled storm' },
    { question: `Show the modeled flood depth bands near ${addressSlot}.`, keywords: 'stormwater flooding rainfall' },
  ],
  'bus-performance': snapshotMapTools['bus-performance'].suggestions,
  'free-wifi': snapshotMapTools['free-wifi'].suggestions,
  'step-free': [
    { question: stationsDraft, keywords: 'wheelchair accessible subway train stations ADA elevator no stairs' },
    { question: stationQuestion(addressSlot, { includeAmenities: true }), keywords: 'mobility journey subway bathroom bench' },
    { question: `Where can I catch a Manhattan-bound 4 train without stairs near ${addressSlot}?`, keywords: 'subway 4 5 borough hall northbound' },
    { question: `Find a step-free Staten Island Railway station near ${addressSlot}.`, keywords: 'SIR no stairs steps accessible train st george ferry' },
  ],
  restaurants: snapshotMapTools.restaurants.suggestions,
  'open-streets': snapshotMapTools['open-streets'].suggestions,
  accountability: snapshotMapTools.accountability.suggestions,
  'council-bills': snapshotMapTools['council-bills'].suggestions,
  'city-contracts': snapshotMapTools['city-contracts'].suggestions,
  'city-awards': snapshotMapTools['city-awards'].suggestions,
  'capital-funding': snapshotMapTools['capital-funding'].suggestions,
  'capital-timeline': snapshotMapTools['capital-timeline'].suggestions,
  'capital-spending': snapshotMapTools['capital-spending'].suggestions,
  'public-hearings': snapshotMapTools['public-hearings'].suggestions,
  'council-funding': snapshotMapTools['council-funding'].suggestions,
  'traffic-crashes': snapshotMapTools['traffic-crashes'].suggestions,
  restrooms: snapshotMapTools.restrooms.suggestions,
  'public-computers': snapshotMapTools['public-computers'].suggestions,
  'public-seating': snapshotMapTools['public-seating'].suggestions,
  'park-projects': snapshotMapTools['park-projects'].suggestions,
  'trash-pickup': snapshotMapTools['trash-pickup'].suggestions,
  'alternate-parking': snapshotMapTools['alternate-parking'].suggestions,
  'rain-gardens': snapshotMapTools['rain-gardens'].suggestions,
  boundaries: [
    { question: `Which community district covers ${addressSlot}?`, keywords: 'community board CD CB area' },
    { question: `Which City Council district covers ${addressSlot}?`, keywords: 'councilmember council person representative' },
    { question: `Which police precinct covers ${addressSlot}?`, keywords: 'NYPD precinct number' },
    { question: `Which school district covers ${addressSlot}?`, keywords: 'education school zone district number' },
    { question: `Which borough covers ${addressSlot}?` },
  ],
  'urban-heat': [
    { question: `How hot does it get near ${addressSlot} in summer?`, keywords: 'outdoor heat degrees Fahrenheit air temperature hottest historical' },
    { question: 'How hot does it get in Oakland Gardens, Queens?', keywords: 'degrees Fahrenheit air temperature hottest historical' },
    { question: `How does summer heat around ${addressSlot} compare with the rest of NYC?`, keywords: 'heat exposure score index city average heat island' },
  ],
  bikestat: [
    { question: `How many e-bike summonses were reported near ${addressSlot} in 2025?`, keywords: 'ebike electric bicycle tickets violations' },
    { question: 'How many e-scooter summonses were reported in Queens Community District 9 in March 2026?', keywords: 'escooter electric scooter tickets violations' },
    { question: 'How many moped summonses were reported in Manhattan Community District 5 in 2025?', keywords: 'mopeds tickets' },
    { question: 'How many dirt bike summonses were reported in Bronx Community District 2 in 2025?', keywords: 'dirtbike tickets' },
    { question: 'How many pedal bike summonses were reported in Brooklyn Community District 4 in 2025?', keywords: 'regular bicycle tickets cycling' },
  ],
  foodscape: [
    { question: `Which food pantries near ${addressSlot} serve on Saturdays?`, keywords: 'food bank free groceries pantry opens hours weekend open' },
    { question: `Which community kitchens near ${addressSlot} serve on weekdays?`, keywords: 'soup kitchens free hot meals hours open' },
    { question: snapPantryExample(addressSlot, 'en'), keywords: 'food bank SNAP benefits apply food stamps application assistance' },
    { question: snapPantryExample(addressSlot, 'es'), keywords: 'despensa alimentos ayuda solicitud' },
    { question: 'Which food pantries in Brooklyn Community District 4 serve on Saturdays at 10 AM?', keywords: 'food bank pantry groceries schedule hours open' },
  ],
  'street-trees': [
    { question: `What street trees are near ${addressSlot}?`, keywords: 'NYC Parks tree species inventory' },
    { question: `How many street trees are around ${addressSlot}?`, keywords: 'count new recent plantings street tree' },
  ],
  playgrounds: [
    { question: `Which playgrounds with wheelchair-accessible restrooms are near ${addressSlot}?` },
    { question: `Which wheelchair-accessible playgrounds with accessible restrooms are near ${addressSlot}?` },
    { question: `Which playgrounds with inclusive play elements are near ${addressSlot}?`, keywords: 'sensory friendly adaptive play wheelchair play' },
    { question: `Which playgrounds with public restrooms are near ${addressSlot}?`, keywords: 'bathrooms toilets public comfort station' },
    { question: `Which wheelchair-accessible playgrounds are near ${addressSlot}?`, keywords: 'ADA access wheelchair play equipment' },
  ],
  'neighborhood-data': [
    { question: schoolFundingExample, keywords: 'school budget allocation elementary funds public school PS 261' },
    { question: schoolFundingNearbyExample, keywords: 'school budget funds nearby address' },
    { question: `How did broadband access near ${addressSlot} compare with NYC overall in 2024?`,
      keywords: 'internet adoption household subscription cellular wired mobile neighborhood statistics' },
    { question: rateExample, keywords: 'Poverty Atlas poverty rates citywide compared borough measure' },
    { question: thresholdExample, keywords: 'poverty line income cutoff for household family adults children' },
    { question: workforceExample, keywords: 'workforce 1 free job training career work employment help' },
    { question: placementExample, keywords: 'retail trade NAICS 44 45 part time industry share employment rate 25 Q1 2017 Q2 2025' },
    { question: placementComparison, keywords: 'industry breakdown employment retail jobs study full time part time rates' },
  ],
  boardstat: [
    { question: 'Count 311 requests.', keywords: 'BoardStat service complaints monthly total' },
    { question: 'How many 311 requests were made in Brooklyn Community District 4 in October 2026?', keywords: 'BoardStat service complaints monthly count' },
  ],
  'community-budget': [
    { question: 'What was Brooklyn Community Board 4’s adopted budget for FY2027?', keywords: 'allocation adopted expenses fiscal year budget' },
  ],
};

const commonWords = new Set('a an and are at be by can did do does for from get give had have how i in is it many me my near nyc of on or our please show so that the their there this to was were what when where which who will with would you your'.split(' '));
const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\p{M}|['’]/gu, '')
  .replace(/\be[\p{Pd}\s]+(?=bike|scooter)/gu, 'e').replace(/\bwi[\p{Pd}\s]+fi\b/gu, 'wifi')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = (value: string) => value.split(' ').filter(word => !commonWords.has(word) && word.length > 1);

function editablePattern(question: string) {
  if (isContractTimelineQuestion(question)) return question;
  if (/\b(?:the same|this|that|my) (?:address|block|place)\b/i.test(question)) return;
  const span = findAddressSpan(question, question.length, true);
  return span ? replaceAddressSpan(question, span, addressSlot).value.replace(`${addressSlot}, `, `${addressSlot} `) : question;
}

const catalog = Object.entries(patterns).flatMap(([key, entries]) => {
  const area = key as SuggestionArea;
  const seen = new Set<string>();
  const examples = Object.values(capabilities).filter(capability => capability.area === area).flatMap(capability =>
    [...capability.templates.map(item => item.invocation.parameters.question), ...capability.alternatePhrasings]
      .flatMap((example): Pattern[] => {
        const question = area === 'laws' ? example : editablePattern(example);
        return question ? [{ question }] : [];
      }));
  return [...entries, ...examples].flatMap(({ question, keywords }) => {
    const normalized = normalize(question);
    if (seen.has(normalized)) return [];
    seen.add(normalized);
    const wording = `${question.replace(addressSlot, '')} ${keywords ?? ''}`;
    const searchable = area === 'playgrounds' || area === 'restrooms' || area === 'step-free'
      ? `${wording} ${canonicalizeAccessibilityTerms(wording)}` : wording;
    return [{ suggestion: { area, question }, normalized, terms: words(normalize(`${searchable} ${canonicalizeCivicServices(searchable)}`)) }];
  });
});

function scopedCivicSuggestion(value: string, area: SuggestionArea): QuestionSuggestion | undefined {
  if (findAddressSpan(value, value.length) || findAddressSpan(value, value.length, true)) return;
  const text = value.trim();
  if (area === 'boardstat' && parseBoardStatQuestion(text).kind !== 'unsupported') {
    const question = canonicalizeCivicServices(text, '311').replace(/^311\s+(?:count|total)\b/i, 'Count 311 requests');
    if (normalize(question) !== normalize(text)) return { area, question };
  }
  if (area === 'community-budget' && parseCommunityBudgetQuestion(text).kind !== 'unsupported') {
    const question = canonicalizeCivicServices(text, 'CB').replace(/\bCB(?=\s*#?\d)/gi, 'Community Board');
    if (normalize(question) !== normalize(text)) return { area, question, label: `Check adopted budget · ${question}` };
  }
  if (area === 'after-hours' && readNycCalendarDate(text)) {
    return { area, question: `${text.replace(/[?.!]+$/, '')} near ${addressSlot}?` };
  }
  if (area === 'traffic-crashes' && parseTrafficCrashQuestion(text).kind === 'clarify') {
    return { area, question: crashQuestion(addressSlot, trafficCrashFilter(text)) };
  }
}

export function suggestQuestions(value: string, area: SuggestionArea, routedArea?: SuggestionArea | null): QuestionSuggestion[] {
  const query = normalize(value);
  if (query.length < 2 || value.includes(addressSlot)) return [];
  if (!isCouncilBillQuestion(value) && isBroadbandPlanLawQuestion(value)) {
    if (findAddressSpan(value, value.length, true) || /(?:§|\b23-314\s*\()/i.test(value)) return [];
    const topic = broadbandPlanAnswerTopic(value);
    if (!topic) return [];
    const question = topic === 'restriction' ? broadbandRestrictionQuestion : broadbandDisclosureQuestion;
    return normalize(question) === query ? [] : [{ area: 'laws', question }];
  }
  if (isInternetPrivacyDraft(value)) {
    if (normalize(internetPrivacyQuestion) === query || findAddressSpan(value, value.length, true)) return [];
    return [{ area: 'neighborhood-data', question: internetPrivacyQuestion }];
  }
  if (routedArea === undefined) {
    const selected = resolveCapability(value, { area: area === 'boardstat' || area === 'community-budget' ? 'laws' : area });
    routedArea = selected.kind === 'ready' || selected.kind === 'missing' ? capabilities[selected.invocation.id].area : null;
  }
  const routedTool = isAccountabilityDraft(value) ? 'accountability'
    : routedArea && routedArea !== 'laws' ? routedArea : undefined;
  if (/^(?:rab|rabr|rabrc|(?:nyc )?government accountability(?: tracker)?)$/.test(query)) {
    return snapshotMapTools.accountability.suggestions.slice(0, 5).map(({ question }) => ({ question, area: 'accountability' }));
  }
  if (!routedTool || routedTool === 'bus-performance') {
    const buses = busRouteSuggestions(value, (routedTool ?? area) === 'bus-performance');
    if (buses.length) return buses.map(option => ({ area: 'bus-performance', ...option }));
  }
  const civic = councilFundingSuggestions(value, (routedTool ?? area) === 'council-funding');
  if (civic.length) return civic.map(option => ({ area: 'council-funding', ...option }));
  const members = completeCouncilDistrictMember(value).flatMap(member => {
    const question = `Which Council district does ${member.label} represent?`;
    return normalize(question) === query ? [] : [{ area: 'boundaries' as const, question, label: `${member.label} · Council District ${member.id}` }];
  });
  if (members.length) return members;
  if (routedTool === 'traffic-crashes' && parseTrafficCrashQuestion(value).kind === 'unsupported') return [];
  if (routedTool === 'trash-pickup' && organicsTerms.test(value)) return [];
  const scoped = routedTool && scopedCivicSuggestion(value, routedTool);
  if (scoped) return [scoped];
  const restroomArea = restroomSearchArea(value, area);
  const civicWords = canonicalizeCivicServices(value);
  const terms = words(normalize(restroomArea ? canonicalizeAccessibilityTerms(civicWords) : civicWords));
  // Civic lookups are also discoverable by topic from the default composer.
  const budgetDraft = (area === 'laws' || area === 'boundaries' || area === 'neighborhood')
    && /\b(?:board|fiscal year)\b/.test(query) && /\bbudg\w*/.test(query);
  const countPrefix = /^311\s+([a-z]{2,})$/.exec(normalize(civicWords))?.[1];
  const category = (budgetDraft && (!routedTool || routedTool === 'boundaries') ? 'community-budget' : routedTool)
    ?? (/\b(?:rcny|administrative code)\b/i.test(value) ? 'laws' : undefined)
    ?? restroomArea ?? ((area === 'laws' || area === 'neighborhood') && (isSchoolFundingDraft(value)
    || /\b(?:pov\w*|workforce\s*1?|job train\w*|career train\w*|broadb\w*|internet acc\w*|job place\w*|retail place\w*)\b/.test(query)) ? 'neighborhood-data'
    : (area === 'laws' || area === 'neighborhood') && countPrefix && 'requests'.startsWith(countPrefix) ? 'boardstat'
    : (area === 'laws' || area === 'neighborhood') && (/\b(?:hpd|housing viol\w*|building rec\w*|rent stabili\w*|hcr|permit hist\w*|(?:building|construction|dob) perm\w*|data cent\w*)\b/.test(query)
      || /^(?:housing(?: jour\w*| over\w*)?|tenant rights?)$/.test(query)) ? 'building-records'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:stormwater|flood(?:ing)? (?:map|risk))\b/.test(query) ? 'stormwater'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:rain ga\w*|bio ?swa\w*)\b/.test(query) ? 'rain-gardens'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:trash|garbage|recycl\w*|christmas)\b/.test(query)
      && !/\b(?:rules?|laws?|regulations?|fines?|violations?)\b/.test(query) ? 'trash-pickup'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:parks?|playgrounds?) (?:cap\w*|pro\w*|recon\w*|reno\w*|const\w*)\b/.test(query)
      && !/\b(?:laws?|regulations?)\b/.test(query) ? 'park-projects'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:public comp\w*|computer (?:labs?|access))\b/.test(query)
      && !/\b(?:laws?|regulations?)\b/.test(query) ? 'public-computers'
    : (area === 'laws' || area === 'neighborhood') && /^(?:backed bench|backrest|public seat\w*)$/.test(query)
      ? 'public-seating'
    : (area === 'laws' || area === 'neighborhood') && snapshotMapTools['free-wifi'].matches(query, true) ? 'free-wifi'
    : (area === 'laws' || area === 'neighborhood') && (isStepFreeQuestion(query) || /^mobility(?: journey)?$/.test(query)) ? 'step-free'
    : (area === 'laws' || area === 'neighborhood') && /\bopen str\w*|\bcar[- ]free str\w*/.test(query) ? 'open-streets'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:(?:public|ulurp|land use) hear\w*|city record)\b/.test(query) ? 'public-hearings'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:traffic cra\w*|cyclist inj\w*|pedestrian inj\w*)\b/.test(query) ? 'traffic-crashes'
    : (area === 'laws' || area === 'neighborhood') && /\b(?:restroo|bathroo|toile|comfort stat)\b/.test(query)
      && !/\b(?:playground\w*|laws?|regulations?)\b/.test(query) ? 'restrooms'
    : (area === 'laws' || area === 'neighborhood') && snapshotMapTools.restaurants.matches(query) ? 'restaurants' : area);
  const categories = category === 'choose' ? ['playgrounds', 'restrooms'] : [category];

  const matches = catalog.flatMap(({ suggestion, normalized, terms: candidates }) => {
    if (!categories.includes(suggestion.area) || normalized === query) return [];
    if (normalized.startsWith(query)) return [{ suggestion, score: 100 + terms.length }];
    if (!terms.length || !terms.every(term => candidates.some(candidate => candidate.startsWith(term)))) return [];
    const exact = terms.filter(term => candidates.includes(term)).length;
    return [{ suggestion, score: (normalized.includes(query) ? 10 : 0) + exact }];
  }).sort((a, b) => b.score - a.score).map(result => result.suggestion);
  return category === 'choose'
    ? categories.flatMap(candidate => matches.find(suggestion => suggestion.area === candidate) ?? [])
    : matches.slice(0, 5);
}
