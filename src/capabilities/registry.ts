import benchmarkQuestions from 'virtual:benchmark-questions';
import { findAddressSpan } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { afterHoursAddressPrompt, afterHoursDatePrompt, isAfterHoursConstructionQuestion } from '../after-hours/query';
import { isBroadbandPlanLawQuestion } from '../ai/reviewed-broadband-plan';
import { reviewedRule } from '../ai/reviewed-rules';
import { statutoryTopic } from '../ai/statutory-answers';
import { bikeDistrictPrompt, bikePeriodPrompt, isBikeStatQuestion, parseBikeStatQuestion } from '../bikestat/query';
import { buildingAddressPrompt, buildingQuestion, housingExample, isBuildingRecordsQuestion, permitExample, rentQuestion } from '../building-records/query';
import { contractEvidenceUrl, contractTimelineQuestion } from '../building-records/contract-timeline';
import { bisDataset, dobNowDataset, permitProvenance } from '../building-records/permit-history';
import { rentListingsUrl } from '../building-records/rent-stabilization';
import { isBoardStatQuestion } from '../boardstat/query';
import { boundaryExamples, isBoundaryQuestion } from '../boundaries/lookup';
import { isCommunityBudgetQuestion } from '../community-budget/query';
import { civicPlaceTerms } from '../civic-dictionary/place-terms';
import { isBareAwardKey } from '../city-awards/query';
import { foodPlacePrompt, isFoodDistrictShorthand, isFoodQuestion } from '../foodscape/query';
import { broadbandExample, equityBroadband } from '../neighborhood-data/broadband-query';
import { internetPrivacyQuestion, internetPrivacySources } from '../neighborhood-data/internet-privacy';
import { atlasDataTool, atlasMethodology, isNeighborhoodDataQuestion, neighborhoodDataComposer, rateExample, thresholdExample, workforceExample, workforceUrl } from '../neighborhood-data/query';
import { schoolFundingExample, schoolFundingNearbyExample, schoolFundingReport } from '../neighborhood-data/school-funding';
import { placementComparison, placementExample, placementSource } from '../neighborhood-data/workforce-placements';
import { isNeighborhoodQuestion, neighborhoodExamples } from '../neighborhood/lookup';
import { isPlaygroundQuestion, playgroundPrompt, playgroundRestroomFilter } from '../playgrounds/query';
import { isRainGardenLegalQuestion } from '../rain-gardens/query';
import { specifiesPublicRestroomSearch } from '../restrooms/query';
import { parseCitationLookup, requestedCitationQuery } from '../search/citations';
import { elevatorStatus, isStepFreeQuestion, railwayExample, stationAddressPrompt, stationDataset, stationDirectory, stationQuestion, stationsExample } from '../step-free/query';
import { cityStormwaterMap, isStormwaterQuestion, stormwaterAddressPrompt, stormwaterDataset, stormwaterQuestion } from '../stormwater/query';
import { isStreetTreeQuestion, streetTreePrompt } from '../street-trees/query';
import { isIndoorOrLegalHeatQuestion, isOutdoorHeatQuestion, isOutdoorWeatherQuestion, isOutsideHeatCoverage, outdoorHeatPlace } from '../urban-heat/query';
import { isSnapshotMapArea, snapshotMapTools, type SnapshotMapArea, type SnapshotMapTool } from './snapshot-map-tools';

export type LawCapabilityId = 'law.search' | 'law.rule_summary';
export type MapCapabilityId = 'geography.districts' | 'neighborhood.records' | 'after_hours.permits' | 'building_records.hpd' | 'stormwater.depth_bands' | 'mta.step_free_stations' | 'heat.outdoor_exposure' | 'bikestat.summonses' | 'foodscape.nearby' | 'street_trees.nearby' | 'playgrounds.nearby' | 'neighborhood_data.lookup' | SnapshotMapTool['id'];
type BoardStatCapabilityId = 'boardstat.monthly_requests';
type CommunityBudgetCapabilityId = 'budget.community_board_adopted';
export type CapabilityId = LawCapabilityId | MapCapabilityId | BoardStatCapabilityId | CommunityBudgetCapabilityId;
export type MapArea = 'neighborhood' | 'after-hours' | 'building-records' | 'stormwater' | 'step-free' | 'boundaries' | 'urban-heat' | 'bikestat' | 'foodscape' | 'street-trees' | 'playgrounds' | 'neighborhood-data' | SnapshotMapArea;
export type SearchArea = 'laws' | MapArea;

type LawInvocation = { id: LawCapabilityId; parameters: { question: string } };
type MapInvocation = { id: MapCapabilityId; parameters: { question: string; location?: MapLocation } };
type BoardStatInvocation = { id: BoardStatCapabilityId; parameters: { question: string } };
type CommunityBudgetInvocation = { id: CommunityBudgetCapabilityId; parameters: { question: string } };
export type CapabilityInvocation = LawInvocation | MapInvocation | BoardStatInvocation | CommunityBudgetInvocation;
export type CapabilitySelection = { kind: 'ready'; invocation: CapabilityInvocation; basis?: 'selected-area' | 'law-fallback' }
  | { kind: 'choose'; prompt: string; choices: CapabilityInvocation[] }
  | { kind: 'missing'; invocation: MapInvocation; prompt: string }
  | { kind: 'invalid' };

type Executors = {
  law: (question: string, id: LawCapabilityId) => void;
  map: (area: MapArea, question: string, location?: MapLocation) => void;
  boardstat: (question: string) => void;
  budget: (question: string) => void;
};

export type CapabilityExample = { label: string; invocation: CapabilityInvocation };
type QuestionExample = CapabilityExample & { id: string; question: string };
type DataSource = { label: string; url: string };
type Capability = {
  id: CapabilityId;
  area: SearchArea | 'boardstat' | 'community-budget';
  label: string;
  readiness: 'available';
  coverage: string;
  currency: DataSource;
  sources: readonly DataSource[];
  requiredFacts: readonly { fact: string; prompt: string }[];
  resultKinds: readonly string[];
  templates: readonly CapabilityExample[];
  alternatePhrasings: readonly string[];
  execute: (question: string, executors: Executors, location?: MapLocation) => void;
};

export function lawInvocation(id: LawCapabilityId, question: string): LawInvocation {
  return { id, parameters: { question } };
}

const mapCapabilities: Record<Exclude<MapArea, SnapshotMapArea>, MapCapabilityId> = {
  boundaries: 'geography.districts',
  neighborhood: 'neighborhood.records',
  'after-hours': 'after_hours.permits',
  'building-records': 'building_records.hpd',
  stormwater: 'stormwater.depth_bands',
  'step-free': 'mta.step_free_stations',
  'urban-heat': 'heat.outdoor_exposure',
  bikestat: 'bikestat.summonses',
  foodscape: 'foodscape.nearby',
  'street-trees': 'street_trees.nearby',
  playgrounds: 'playgrounds.nearby',
  'neighborhood-data': 'neighborhood_data.lookup',
};

export function mapInvocation(area: MapArea, question: string, location?: MapLocation): MapInvocation {
  return { id: mapCapabilityId(area), parameters: { question, ...(location ? { location } : {}) } };
}

function mapCapabilityId(area: MapArea) {
  return isSnapshotMapArea(area) ? snapshotMapTools[area].id : mapCapabilities[area];
}

function snapshotCapability<T extends SnapshotMapTool>(tool: T) {
  const { id, area, label, coverage, currency, sources, requiredFacts, resultKind, examples, alternatePhrasings } = tool;
  return { id, area, label, readiness: 'available' as const, coverage, currency, sources, requiredFacts, alternatePhrasings,
    resultKinds: [resultKind, 'clarify', 'unsupported', 'error'],
    templates: examples.map(question => ({ label: question, invocation: mapInvocation(area, question) })),
    execute: (question: string, executors: Executors, location?: MapLocation) => executors.map(area, question, location),
  };
}

function boardStatInvocation(question: string): BoardStatInvocation {
  return { id: 'boardstat.monthly_requests', parameters: { question } };
}

function communityBudgetInvocation(question: string): CommunityBudgetInvocation {
  return { id: 'budget.community_board_adopted', parameters: { question } };
}

function questionExample(id: string, question: string, capability: LawCapabilityId = 'law.search'): QuestionExample {
  return { id, label: question, question, invocation: lawInvocation(capability, question) };
}

const featured = ['Q14', 'Q15', 'Q10'];
const benchmark = [
  ...featured.flatMap(id => benchmarkQuestions.filter(question => question.id === id)),
  ...benchmarkQuestions.filter(question => !featured.includes(question.id)),
].map(({ id, question }) => questionExample(id, question));

const boardStatQuestion = 'How many 311 requests were made in Brooklyn Community District 4 in October 2026?';
const boardStatExample: QuestionExample = { id: 'boardstat', label: boardStatQuestion, question: boardStatQuestion,
  invocation: boardStatInvocation(boardStatQuestion) };
const budgetQuestion = 'What was Brooklyn Community Board 4’s adopted budget for FY2027?';
const budgetExample: QuestionExample = { id: 'community-budget', label: budgetQuestion, question: budgetQuestion,
  invocation: communityBudgetInvocation(budgetQuestion) };
const heatQuestion = 'How does summer heat around 350 5 Ave, Manhattan compare with the rest of NYC?';
const heatExample: QuestionExample = { id: 'urban-heat', label: heatQuestion, question: heatQuestion,
  invocation: mapInvocation('urban-heat', heatQuestion) };
const bikeQuestion = 'How many e-bike summonses were reported in Brooklyn Community District 4 in 2025?';
const bikeExample: QuestionExample = { id: 'bikestat', label: bikeQuestion, question: bikeQuestion,
  invocation: mapInvocation('bikestat', bikeQuestion) };
const foodQuestion = 'Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays?';
const foodExample: QuestionExample = { id: 'foodscape', label: foodQuestion, question: foodQuestion,
  invocation: mapInvocation('foodscape', foodQuestion) };
const treeQuestion = 'What street trees are near 360 Adams St, Brooklyn?';
const treeExample: QuestionExample = { id: 'street-trees', label: treeQuestion, question: treeQuestion,
  invocation: mapInvocation('street-trees', treeQuestion) };

const playgroundQuestion = 'Which wheelchair-accessible playgrounds with accessible restrooms are near 360 Adams St, Brooklyn?';
const playgroundExample: QuestionExample = { id: 'playgrounds', label: playgroundQuestion, question: playgroundQuestion,
  invocation: mapInvocation('playgrounds', playgroundQuestion) };
const afterHoursQuestion = 'Were there after-hours construction permits near 360 Adams St, Brooklyn on November 28, 2026?';

const neighborhoodDataExamples = [rateExample, thresholdExample, workforceExample, broadbandExample, placementExample, placementComparison,
  schoolFundingExample, schoolFundingNearbyExample, internetPrivacyQuestion].map((question, index): QuestionExample => ({
  id: `neighborhood-data-${index}`, label: question, question, invocation: mapInvocation('neighborhood-data', question),
}));

const everyday = [
  'Q14',
  questionExample('dogs', 'When are dogs allowed off leash in NYC parks?', 'law.rule_summary'),
  boardStatExample,
  budgetExample,
  heatExample,
  bikeExample,
  foodExample,
  treeExample,
  playgroundExample,
  neighborhoodDataExamples[0],
  'Q15',
  questionExample('snow', 'How soon do I have to shovel my sidewalk after it snows?', 'law.rule_summary'),
  questionExample('window-guards', 'Can I ask for window guards if I don’t have kids?', 'law.rule_summary'),
  questionExample('hot-water', 'How hot does the water in my apartment have to be?', 'law.rule_summary'),
  'Q13',
  questionExample('bedbugs', 'I’m signing a vacancy lease. Does my landlord have to disclose past bedbugs?', 'law.rule_summary'),
  'Q10',
  questionExample('landlord-entry', 'Can my landlord enter my apartment to make legally required repairs?', 'law.rule_summary'),
  questionExample('cash-at-stores', 'Can a NYC store refuse to take cash at the counter?', 'law.rule_summary'),
  questionExample('construction-hours', 'What hours is construction allowed in NYC?', 'law.rule_summary'),
  questionExample('sidewalk-bikes', 'Can you ride a regular bike on the sidewalk in NYC?', 'law.rule_summary'),
  questionExample('freelance-contracts', 'When does a freelance client have to give me a written contract?', 'law.rule_summary'),
  questionExample('sick-leave-care', "Can I use sick time to take my child to a doctor's appointment?", 'law.rule_summary'),
  questionExample('park-events', 'Do I need a permit for a birthday party with 30 people in a city park?', 'law.rule_summary'),
  questionExample('barking-dogs', 'How long can a neighbor’s dog bark before it breaks the noise rule?', 'law.rule_summary'),
  questionExample('curbside-compost', 'Does NYC require curbside collection of food scraps citywide?', 'law.rule_summary'),
  questionExample('vending', 'Do I need a license to sell goods on the sidewalk?', 'law.rule_summary'),
  questionExample('camping', 'Can I camp in an NYC park without a permit?', 'law.rule_summary'),
].flatMap(entry => {
  if (typeof entry !== 'string') return [entry];
  const selected = benchmark.find(row => row.id === entry);
  if (!selected) return [];
  return questionExample(selected.id, selected.question, 'law.rule_summary');
});

export const questionCollections = { everyday, benchmark };
const benchmarkIds = new Set(benchmark.map(({ id }) => id));

const lawData = {
  coverage: 'Selected sections of the NYC Charter, Administrative Code, and Rules of the City of New York.',
  currency: { label: 'Local legal snapshot manifest', url: '/data/manifest.json' },
  sources: [{ label: 'Legal publishers and provenance', url: '/data/BETANYC-DATA-SOURCES.json' }],
} satisfies Pick<Capability, 'coverage' | 'currency' | 'sources'>;
const districtPrompt = 'Which NYC address or district would you like to map?';
const neighborhoodPrompt = 'What NYC street address or covered community district should I look around?';
const heatPrompt = 'Which NYC street address or neighborhood should I check for outdoor heat exposure?';

export const capabilities = {
  'law.search': {
    id: 'law.search', area: 'laws', label: 'Find legal sources', readiness: 'available', ...lawData,
    requiredFacts: [{ fact: 'A legal topic or citation', prompt: 'What NYC law or citation would you like to find?' }],
    resultKinds: ['citation', 'location', 'sources', 'answer', 'clarify', 'unsupported', 'error'],
    templates: [...everyday.filter(({ id, invocation }) => invocation.id === 'law.search' && !benchmarkIds.has(id)), ...benchmark],
    alternatePhrasings: ['NYC Administrative Code § 27-2029', 'Find the Open Data Law in the NYC Administrative Code'],
    execute: (question, executors) => executors.law(question, 'law.search'),
  },
  'law.rule_summary': {
    id: 'law.rule_summary', area: 'laws', label: 'Rule summary', readiness: 'available', ...lawData,
    coverage: 'Reviewed rule summaries and clarifications supported by the local legal snapshot.',
    requiredFacts: [{ fact: 'The facts the cited rule requires', prompt: 'A verified follow-up asks for the specific fact that changes the result.' }],
    resultKinds: ['answer', 'clarify', 'sources', 'unsupported', 'error'],
    templates: everyday.filter(({ invocation }) => invocation.id === 'law.rule_summary'),
    alternatePhrasings: ['Can I let my dog off the leash in NYC parks?', 'How warm must my NYC apartment be overnight?'],
    execute: (question, executors) => executors.law(question, 'law.rule_summary'),
  },
  'geography.districts': {
    id: 'geography.districts', area: 'boundaries', label: 'District maps', readiness: 'available',
    coverage: 'NYC citywide borough, community board, council, police precinct and school district boundaries.',
    currency: { label: 'Boundary snapshot provenance', url: '/boundaries/PROVENANCE.json' },
    sources: [{ label: 'NYC Planning district data', url: 'https://www.nyc.gov/site/planning/data-maps/open-data.page' }],
    requiredFacts: [{ fact: 'An address, district name or number, or a map layer', prompt: districtPrompt }],
    resultKinds: ['address', 'region', 'overview', 'ambiguous', 'unmatched', 'error'],
    templates: boundaryExamples.map(({ label, query }) => ({ label, invocation: mapInvocation('boundaries', query) })),
    alternatePhrasings: ['What City Council district is 375 Greenwich St in?', 'Map Brooklyn Community District 4'],
    execute: (question, executors, location) => executors.map('boundaries', question, location),
  },
  'neighborhood.records': {
    id: 'neighborhood.records', area: 'neighborhood', label: 'Nearby public records', readiness: 'available',
    coverage: 'City business and outdoor dining licenses at resolved NYC addresses, plus SLAM liquor, cannabis and street events in six districts.',
    currency: { label: 'SLAM snapshot provenance', url: '/neighborhood/SLAM-PROVENANCE.json' },
    sources: [{ label: 'Street License and Activity Map', url: 'https://slam.beta.nyc/' },
      { label: 'NYC Open Data license snapshot', url: '/neighborhood/CITY-LICENSES-PROVENANCE.json' }],
    requiredFacts: [{ fact: 'An address or covered community district', prompt: neighborhoodPrompt }],
    resultKinds: ['address', 'district', 'ambiguous', 'outside', 'uncertain', 'empty', 'unmatched', 'error'],
    templates: neighborhoodExamples.map(({ label, query }) => ({ label, invocation: mapInvocation('neighborhood', query) })),
    alternatePhrasings: ['Show pending liquor applications near 375 Greenwich St', 'What permits are around 375 Greenwich St?'],
    execute: (question, executors, location) => executors.map('neighborhood', question, location),
  },
  'after_hours.permits': {
    id: 'after_hours.permits', area: 'after-hours', label: 'After-hours construction', readiness: 'available',
    coverage: 'Dated DOB NOW snapshot of issued after-hours variance windows at mapped sites across all five boroughs.',
    currency: { label: 'DOB permit snapshot', url: '/after-hours/PROVENANCE.json' },
    sources: [{ label: 'NYC Open Data permits', url: 'https://data.cityofnewyork.us/d/g76y-dcqj' },
      { label: 'DOB live variance map', url: 'https://www.nyc.gov/assets/buildings/html/active-after-hour-variance.html' }],
    requiredFacts: [{ fact: 'NYC street address', prompt: afterHoursAddressPrompt }, { fact: 'Work date', prompt: afterHoursDatePrompt }],
    resultKinds: ['permits', 'outside-window', 'clarify', 'unsupported', 'error'],
    templates: [{ label: afterHoursQuestion, invocation: mapInvocation('after-hours', afterHoursQuestion) }],
    alternatePhrasings: ['Show after-hours variances near 360 Adams St, Brooklyn on 2026-11-28.'],
    execute: (question, executors, location) => executors.map('after-hours', question, location),
  },
  'building_records.hpd': {
    id: 'building_records.hpd', area: 'building-records', label: 'Building records', readiness: 'available',
    coverage: 'Citywide snapshots of construction, housing and rent-stabilization records, plus a contract timeline for the HRA office lease at 375 Pearl St in Manhattan.',
    currency: { label: 'HPD building snapshot', url: '/building-records/PROVENANCE.json' },
    sources: [{ label: 'HPD violations', url: 'https://data.cityofnewyork.us/d/wvxf-dwi5' },
      { label: 'HPD Online', url: 'https://hpdonline.nyc.gov/hpdonline/' },
      { label: 'Rent-stabilized building lists', url: rentListingsUrl },
      { label: 'DOB NOW permits', url: dobNowDataset }, { label: 'BIS issuance', url: bisDataset },
      { label: 'Permit history coverage', url: permitProvenance }, { label: 'Checkbook HRA lease capture', url: contractEvidenceUrl }],
    requiredFacts: [{ fact: 'NYC street address', prompt: buildingAddressPrompt }],
    resultKinds: ['building', 'ambiguous', 'unmatched', 'rent-listed', 'rent-unverified', 'housing', 'permits', 'contract-timeline', 'clarify', 'unsupported', 'error'],
    templates: [buildingQuestion, rentQuestion, housingExample, permitExample, contractTimelineQuestion].map(question => ({ label: question, invocation: mapInvocation('building-records', question) })),
    alternatePhrasings: ['Check open HPD violations at 101 Post Ave, Manhattan.'],
    execute: (question, executors, location) => executors.map('building-records', question, location),
  },
  'stormwater.depth_bands': {
    id: 'stormwater.depth_bands', area: 'stormwater', label: 'Stormwater flooding', readiness: 'available',
    coverage: 'Citywide modeled depth bands for moderate rainfall at current sea levels.',
    currency: { label: 'Stormwater snapshot provenance', url: '/stormwater/PROVENANCE.json' },
    sources: [{ label: 'NYC DEP stormwater map', url: cityStormwaterMap }, { label: 'NYC Open Data', url: stormwaterDataset }],
    requiredFacts: [{ fact: 'NYC street address', prompt: stormwaterAddressPrompt }],
    resultKinds: ['flood', 'clarify', 'unsupported', 'error'],
    templates: [{ label: stormwaterQuestion, invocation: mapInvocation('stormwater', stormwaterQuestion) }],
    alternatePhrasings: ['Show the stormwater flooding map near 360 Adams St, Brooklyn.'],
    execute: (question, executors, location) => executors.map('stormwater', question, location),
  },
  [snapshotMapTools['bus-performance'].id]: { ...snapshotCapability(snapshotMapTools['bus-performance']),
    resultKinds: ['bus-monthly', 'bus-corridor', 'bus-timepoint-download', 'bus-timepoint-picker', 'bus-timepoint-result', 'bus-timepoint-unavailable', 'clarify', 'unsupported', 'error'] },
  [snapshotMapTools['free-wifi'].id]: snapshotCapability(snapshotMapTools['free-wifi']),
  'mta.step_free_stations': {
    id: 'mta.step_free_stations', area: 'step-free', label: 'Find step-free stations', readiness: 'available',
    coverage: 'Published step-free subway and Staten Island Railway station access across all five boroughs.',
    currency: { label: 'MTA station snapshot provenance', url: '/step-free/PROVENANCE.json' },
    sources: [{ label: 'MTA station data', url: stationDataset }, { label: 'Accessible stations', url: stationDirectory },
      { label: 'MTA elevator status', url: elevatorStatus }],
    requiredFacts: [{ fact: 'NYC street address', prompt: stationAddressPrompt }],
    resultKinds: ['stations', 'clarify', 'unsupported', 'error'],
    templates: [stationsExample, railwayExample, stationQuestion('360 Adams St, Brooklyn', { includeAmenities: true })]
      .map(question => ({ label: question, invocation: mapInvocation('step-free', question) })),
    alternatePhrasings: ['Find wheelchair-accessible subway stations near 360 Adams St, Brooklyn.'],
    execute: (question, executors, location) => executors.map('step-free', question, location),
  },
  [snapshotMapTools['traffic-crashes'].id]: snapshotCapability(snapshotMapTools['traffic-crashes']),
  [snapshotMapTools.restrooms.id]: snapshotCapability(snapshotMapTools.restrooms),
  [snapshotMapTools['public-computers'].id]: snapshotCapability(snapshotMapTools['public-computers']),
  [snapshotMapTools['public-seating'].id]: snapshotCapability(snapshotMapTools['public-seating']),
  [snapshotMapTools['park-projects'].id]: snapshotCapability(snapshotMapTools['park-projects']),
  [snapshotMapTools['trash-pickup'].id]: snapshotCapability(snapshotMapTools['trash-pickup']),
  [snapshotMapTools['alternate-parking'].id]: { ...snapshotCapability(snapshotMapTools['alternate-parking']),
    resultKinds: ['parking-calendar', 'parking-block', 'clarify', 'unsupported', 'error'] },
  [snapshotMapTools['rain-gardens'].id]: snapshotCapability(snapshotMapTools['rain-gardens']),
  [snapshotMapTools['open-streets'].id]: snapshotCapability(snapshotMapTools['open-streets']),
  [snapshotMapTools['council-bills'].id]: snapshotCapability(snapshotMapTools['council-bills']),
  [snapshotMapTools['city-contracts'].id]: snapshotCapability(snapshotMapTools['city-contracts']),
  [snapshotMapTools['city-awards'].id]: snapshotCapability(snapshotMapTools['city-awards']),
  [snapshotMapTools['capital-funding'].id]: snapshotCapability(snapshotMapTools['capital-funding']),
  [snapshotMapTools['capital-timeline'].id]: snapshotCapability(snapshotMapTools['capital-timeline']),
  [snapshotMapTools['capital-spending'].id]: { ...snapshotCapability(snapshotMapTools['capital-spending']),
    resultKinds: ['capital-spending', 'spending-choices', 'clarify', 'unsupported', 'error'] },
  [snapshotMapTools.accountability.id]: snapshotCapability(snapshotMapTools.accountability),
  [snapshotMapTools['public-hearings'].id]: snapshotCapability(snapshotMapTools['public-hearings']),
  [snapshotMapTools['council-funding'].id]: snapshotCapability(snapshotMapTools['council-funding']),
  [snapshotMapTools.restaurants.id]: snapshotCapability(snapshotMapTools.restaurants),
  'heat.outdoor_exposure': {
    id: 'heat.outdoor_exposure', area: 'urban-heat', label: 'Outdoor heat exposure', readiness: 'available',
    coverage: 'Historical outdoor heat exposure scores for 195 NYC neighborhoods. Search by street address or published neighborhood name.',
    currency: { label: 'Outdoor heat snapshot', url: '/urban-heat/PROVENANCE.json' },
    sources: [{ label: 'NYC Urban Heat Portal', url: 'https://urbanheat.nyc/' }],
    requiredFacts: [{ fact: 'A NYC street address or neighborhood', prompt: heatPrompt }],
    resultKinds: ['heat', 'unavailable', 'error'],
    templates: [heatExample],
    alternatePhrasings: ['How hot is it outside near 375 Greenwich St in summer?', 'Compare heat exposure at the same address.'],
    execute: (question, executors, location) => executors.map('urban-heat', question, location),
  },
  'bikestat.summonses': {
    id: 'bikestat.summonses', area: 'bikestat', label: 'BikeStat summonses', readiness: 'available',
    coverage: 'Mapped NYPD moving-violation summonses in the 59 regular NYC community districts, January 2018 through September 2026. Vehicle coverage varies.',
    currency: { label: 'BikeStat snapshot provenance', url: '/bikestat/PROVENANCE.json' },
    sources: [{ label: 'BetaNYC BikeStat', url: 'https://bikestat.beta.nyc/' },
      { label: 'NYPD historic summonses', url: 'https://data.cityofnewyork.us/d/bme5-7ty4' },
      { label: 'NYPD year-to-date summonses', url: 'https://data.cityofnewyork.us/d/57p3-pdcj' }],
    requiredFacts: [{ fact: 'NYC address, neighborhood, or community district', prompt: bikeDistrictPrompt },
      { fact: 'Calendar month or year', prompt: bikePeriodPrompt }],
    resultKinds: ['count', 'map', 'clarify', 'unavailable', 'unsupported', 'error'],
    templates: [bikeExample],
    alternatePhrasings: ['Map e-bike tickets near 375 Greenwich St in 2025', 'BikeStat e-scooter tickets in Queens CD 9 in March 2026'],
    execute: (question, executors, location) => executors.map('bikestat', question, location),
  },
  'foodscape.nearby': {
    id: 'foodscape.nearby', area: 'foodscape', label: 'Find food near you', readiness: 'available',
    coverage: 'Published food pantry and community kitchen locations and weekly schedules across the five boroughs.',
    currency: { label: 'Food directory provenance', url: '/foodscape/PROVENANCE.json' },
    sources: [{ label: 'Food Help NYC', url: 'https://finder.nyc.gov/foodhelp/?mView=map' },
      { label: 'BetaNYC Foodscape', url: 'https://github.com/BetaNYC/nyc-foodscape-mcp' }],
    requiredFacts: [{ fact: 'A NYC address or community district', prompt: foodPlacePrompt }],
    resultKinds: ['sites', 'detail', 'error'],
    templates: [foodExample],
    alternatePhrasings: ['Find a community kitchen in Queens CD 9', 'Where can I get free groceries near the same address?'],
    execute: (question, executors, location) => executors.map('foodscape', question, location),
  },
  'street_trees.nearby': {
    id: 'street_trees.nearby', area: 'street-trees', label: 'Street trees near you', readiness: 'available',
    coverage: 'NYC Parks street-tree records within 500 feet of an address in any of the five boroughs.',
    currency: { label: 'Street tree snapshot provenance', url: '/street-trees/PROVENANCE.json' },
    sources: [{ label: 'NYC Parks Tree Points', url: 'https://data.cityofnewyork.us/d/hn5i-inap' },
      { label: 'NYC Parks Planting Spaces', url: 'https://data.cityofnewyork.us/d/82zj-84is' }],
    requiredFacts: [{ fact: 'NYC street address', prompt: streetTreePrompt }],
    resultKinds: ['trees', 'clarify', 'unsupported', 'error'],
    templates: [treeExample],
    alternatePhrasings: ['How many trees are around 360 Adams St, Brooklyn?', 'Map the street trees near the same address.'],
    execute: (question, executors, location) => executors.map('street-trees', question, location),
  },
  'playgrounds.nearby': {
    id: 'playgrounds.nearby', area: 'playgrounds', label: 'Playgrounds near you', readiness: 'available',
    coverage: 'NYC Parks playgrounds and published accessibility features near addresses and mapped neighborhoods across all five boroughs.',
    currency: { label: 'Playground snapshot provenance', url: '/playgrounds/PROVENANCE.json' },
    sources: [{ label: 'NYC Parks playground directory', url: 'https://www.nycgovparks.org/facilities/playgrounds' }],
    requiredFacts: [{ fact: 'NYC street address or neighborhood', prompt: playgroundPrompt }],
    resultKinds: ['playgrounds', 'clarify', 'unsupported', 'error'],
    templates: [playgroundExample],
    alternatePhrasings: ['Find playgrounds with accessible bathrooms near 360 Adams St', 'Show inclusive playgrounds near the same address.'],
    execute: (question, executors, location) => executors.map('playgrounds', question, location),
  },
  'neighborhood_data.lookup': {
    id: 'neighborhood_data.lookup', area: 'neighborhood-data', label: neighborhoodDataComposer.label, readiness: 'available',
    coverage: 'NYC Poverty Atlas rates and the 2024 family threshold, 2024 household broadband rates, Neighborhood Internet privacy contacts, six workforce industry splits, 2024–25 public school funding, and the Jobs NYC Workforce1 program.',
    currency: { label: 'Poverty Atlas data tool', url: atlasDataTool },
    sources: [{ label: 'Poverty Atlas methodology', url: atlasMethodology }, { label: 'EquityNYC broadband', url: equityBroadband },
      { label: 'Jobs NYC Workforce1', url: workforceUrl }, { label: 'Workforce Data Portal industry placements', url: placementSource },
      { label: 'NYC Public Schools Fair Student Funding', url: schoolFundingReport }, ...internetPrivacySources],
    requiredFacts: [{ fact: 'Location for a local comparison', prompt: 'Which NYC address or area should I check?' }],
    resultKinds: ['rates', 'threshold', 'workforce', 'internet-privacy', 'broadband', 'broadband-unavailable', 'placements', 'placements-unavailable',
      'school-funding', 'school-funding-choices', 'school-funding-nearby', 'school-funding-unavailable', 'clarify', 'unavailable', 'unsupported', 'error'],
    templates: neighborhoodDataExamples,
    alternatePhrasings: ['What was the poverty rate in Queens in 2024?', 'What was the 2024 NYC poverty rate in all five boroughs?'],
    execute: (question, executors, location) => executors.map('neighborhood-data', question, location),
  },
  'boardstat.monthly_requests': {
    id: 'boardstat.monthly_requests', area: 'boardstat', label: 'Monthly 311 requests', readiness: 'available',
    coverage: 'Requests BoardStat placed in one NYC community district, counted by creation month.',
    currency: { label: 'BoardStat snapshot', url: '/boardstat/monthly-311.json' },
    sources: [{ label: 'BetaNYC BoardStat', url: 'https://www.beta.nyc/boardstat/' },
      { label: 'NYC Open Data', url: 'https://data.cityofnewyork.us/d/erm2-nwe9' }],
    requiredFacts: [{ fact: 'Community district', prompt: 'Which NYC community district? Include the borough and district number.' },
      { fact: 'Completed calendar month', prompt: 'Which month and year should I check?' }],
    resultKinds: ['count', 'clarify', 'unavailable', 'unsupported', 'error'],
    templates: [boardStatExample],
    alternatePhrasings: ['Count 311 service requests in Queens Community Board 2 in 2026-10.'],
    execute: (question, executors) => executors.boardstat(question),
  },
  'budget.community_board_adopted': {
    id: 'budget.community_board_adopted', area: 'community-budget', label: 'Community board budget', readiness: 'available',
    coverage: 'Adopted NYC expense budgets by community board and fiscal year.',
    currency: { label: 'Community budget snapshot', url: '/community-budget/adopted.json' },
    sources: [{ label: 'BetaNYC’s Community Board Budget Explorer', url: 'https://betanyc.github.io/New-York-City-Budget/agencies/boards.html' },
      { label: 'NYC Open Data Expense Budget', url: 'https://data.cityofnewyork.us/d/mwzb-yiwb' }],
    requiredFacts: [{ fact: 'Community board', prompt: 'Which NYC community board? Include the borough and board number.' },
      { fact: 'Fiscal year', prompt: 'Which fiscal year should I check?' }],
    resultKinds: ['budget', 'clarify', 'unavailable', 'unsupported', 'error'],
    templates: [budgetExample],
    alternatePhrasings: ['Show the adopted FY2027 budget for Brooklyn CB 4.'],
    execute: (question, executors) => executors.budget(question),
  },
} satisfies Record<CapabilityId, Capability>;

export function mapCapabilityExamples(area: MapArea): readonly CapabilityExample[] {
  return capabilities[mapCapabilityId(area)].templates;
}

const explicitLegalSource = /\b(?:(?:nyc|city|the) charter(?!\s+(?:st(?:reet)?|av(?:e(?:nue)?)?|pl(?:ace)?|way|r(?:oa)?d))|charter\s+section|administrative code|rules of the city of new york|rcny|legal text|find (?:the )?law)\b/i;
const locationReference = /\b(?:near me|nearby|(?:my|this|the same|same) (?:address|location|block)|where I live|around me)\b/i;
const recordRequestWithoutPlace = /^(?:(?:please )?(?:find|show|search for|list)\s+(?:(?:me|the)\s+)?)?(?:nearby (?:public )?records|(?:liquor|cannabis|outdoor dining|street[- ]event) (?:licenses?|permits?|applications?|records?))\s*[.!?]*$/i;
const bareCoordinate = /^\d{2}\.\d{3,}\s*,\s*-\d{2}\.\d{3,}\s*[?!.]*$/;
const namedCommunityDistrict = /\b(?:manhattan|brooklyn|(?:the )?bronx|queens|staten island)\s+(?:community\s+(?:district|board)|district|cd|cb)\s*#?\s*\d{1,2}\b/i;
const bareBorough = /^(?:manhattan|brooklyn|(?:the )?bronx|queens|staten island)\s*[?!.]*$/i;
const streetNumberLead = /^\d+[a-z]?(?:[-–]\d+[a-z]?)?\s/i;
const questionJoin = /\b(?:and|or)\s+(?=(?:which|what|where|show|list|find|map)\b)/i;

export function restroomSearchArea(question: string, area: Capability['area']) {
  const term = civicPlaceTerms.restroom.exec(question);
  if (!term || explicitLegalSource.test(question) || parseCitationLookup(question)) return;
  const playground = isPlaygroundQuestion(question);
  const restroom = snapshotMapTools.restrooms.matches(question,
    area === 'restrooms' || area === 'playgrounds' || term[0] === question.trim());
  if (!restroom) return playground ? 'playgrounds' : undefined;
  if (playgroundRestroomFilter(question)) return 'playgrounds';
  if (specifiesPublicRestroomSearch(question)) return 'restrooms';
  if (playground || area === 'playgrounds') return 'playgrounds';
  // A direct request to locate a bathroom is specific. Keep the two options for shorthand.
  if (/\b(?:where (?:can|could|do) (?:i|we) (?:find|use)|where['’]s (?:the )?(?:nearest|closest))\b/i.test(question)) return 'restrooms';
  if ((area === 'neighborhood' || area === 'laws') && civicPlaceTerms.wheelchairAccess.test(question)) return 'choose';
  return 'restrooms';
}

export function resolveCapability(input: string, options: {
  area: SearchArea;
  hasAddressFragment?: boolean;
  location?: MapLocation;
  assumePlaceLookup?: boolean;
}): CapabilitySelection {
  const question = input.trim();
  if (!question || question.length > 500) return { kind: 'invalid' };
  if (snapshotMapTools.accountability.matches(question)
    || options.area === 'accountability' && /^(?:§|(?:charter|admin(?:istrative)? code)\s*§?|\d{1,2}-\d{3})/i.test(question)) {
    return { kind: 'ready', invocation: mapInvocation('accountability', question) };
  }
  if (snapshotMapTools['council-bills'].matches(question)) {
    return { kind: 'ready', invocation: mapInvocation('council-bills', question) };
  }
  if ((snapshotMapTools['city-awards'].matches(question) || options.area === 'city-awards' && isBareAwardKey(question))
    && !explicitLegalSource.test(question) && !requestedCitationQuery(question)) {
    return { kind: 'ready', invocation: mapInvocation('city-awards', question) };
  }
  if (snapshotMapTools['city-contracts'].matches(question) && !explicitLegalSource.test(question) && !requestedCitationQuery(question)) {
    return { kind: 'ready', invocation: mapInvocation('city-contracts', question) };
  }
  if (parseCitationLookup(question) || requestedCitationQuery(question) || explicitLegalSource.test(question) || isRainGardenLegalQuestion(question)) {
    return { kind: 'ready', invocation: lawInvocation('law.search', question) };
  }
  if (isBroadbandPlanLawQuestion(question)) {
    return { kind: 'ready', invocation: lawInvocation('law.rule_summary', question) };
  }
  if (snapshotMapTools['bus-performance'].matches(question)) return { kind: 'ready', invocation: mapInvocation('bus-performance', question) };
  if (snapshotMapTools['capital-spending'].matches(question)) return { kind: 'ready', invocation: mapInvocation('capital-spending', question, options.location) };
  if (snapshotMapTools['capital-timeline'].matches(question)) return { kind: 'ready', invocation: mapInvocation('capital-timeline', question, options.location) };
  if (snapshotMapTools['capital-funding'].matches(question)) return { kind: 'ready', invocation: mapInvocation('capital-funding', question, options.location) };
  if (snapshotMapTools['council-funding'].matches(question)) {
    return { kind: 'ready', invocation: mapInvocation('council-funding', question, options.location) };
  }
  if (isNeighborhoodDataQuestion(question)) return { kind: 'ready', invocation: mapInvocation('neighborhood-data', question, options.location) };
  if (isCommunityBudgetQuestion(question)) return { kind: 'ready', invocation: communityBudgetInvocation(question) };
  if (isBoardStatQuestion(question)) return { kind: 'ready', invocation: boardStatInvocation(question) };
  if (isBikeStatQuestion(question)) return { kind: 'ready', invocation: mapInvocation('bikestat', question, options.location) };
  if (isAfterHoursConstructionQuestion(question)) return { kind: 'ready', invocation: mapInvocation('after-hours', question, options.location) };
  if (snapshotMapTools['public-hearings'].matches(question)) return { kind: 'ready', invocation: mapInvocation('public-hearings', question, options.location) };
  if (isBuildingRecordsQuestion(question)) return { kind: 'ready', invocation: mapInvocation('building-records', question, options.location) };
  if (isStormwaterQuestion(question)) return { kind: 'ready', invocation: mapInvocation('stormwater', question, options.location) };
  if (snapshotMapTools['alternate-parking'].matches(question)) return { kind: 'ready', invocation: mapInvocation('alternate-parking', question, options.location) };
  if (snapshotMapTools['trash-pickup'].matches(question)) return { kind: 'ready', invocation: mapInvocation('trash-pickup', question, options.location) };
  if (snapshotMapTools['rain-gardens'].matches(question)) return { kind: 'ready', invocation: mapInvocation('rain-gardens', question, options.location) };
  if (snapshotMapTools['park-projects'].matches(question)) return { kind: 'ready', invocation: mapInvocation('park-projects', question, options.location) };
  if (snapshotMapTools['public-computers'].matches(question)) {
    return { kind: 'ready', invocation: mapInvocation('public-computers', question, options.location) };
  }
  if (snapshotMapTools['free-wifi'].matches(question, options.area === 'free-wifi')) {
    return { kind: 'ready', invocation: mapInvocation('free-wifi', question, options.location) };
  }
  if (isStepFreeQuestion(question)) return { kind: 'ready', invocation: mapInvocation('step-free', question, options.location) };
  if (snapshotMapTools['traffic-crashes'].matches(question)) return { kind: 'ready', invocation: mapInvocation('traffic-crashes', question, options.location) };
  if (snapshotMapTools['open-streets'].matches(question)) return { kind: 'ready', invocation: mapInvocation('open-streets', question, options.location) };
  if (snapshotMapTools.restaurants.matches(question)) return { kind: 'ready', invocation: mapInvocation('restaurants', question, options.location) };
  if (isFoodQuestion(question)) return { kind: 'ready', invocation: mapInvocation('foodscape', question, options.location) };
  if (statutoryTopic(question) || reviewedRule(question, [])) {
    return { kind: 'ready', invocation: lawInvocation('law.rule_summary', question) };
  }
  const restroomArea = restroomSearchArea(question, options.area);
  if (restroomArea === 'choose') {
    return { kind: 'choose', prompt: 'Do you want playgrounds with accessible restrooms or any accessible public restroom?',
      choices: [mapInvocation('playgrounds', question, options.location), mapInvocation('restrooms', question, options.location)] };
  }
  if (restroomArea) return { kind: 'ready', invocation: mapInvocation(restroomArea, question, options.location) };
  if (snapshotMapTools['public-seating'].matches(question)) {
    return { kind: 'ready', invocation: mapInvocation('public-seating', question, options.location) };
  }

  const { area, hasAddressFragment, location } = options;
  if (area === 'council-bills' || area === 'city-contracts' || area === 'city-awards' || area === 'capital-funding' || area === 'capital-timeline' || area === 'capital-spending'
    || area === 'accountability' || area === 'bus-performance' || area === 'alternate-parking' || area === 'public-hearings' || area === 'council-funding'
    || area === 'neighborhood-data' || area === 'restaurants') {
    return { kind: 'ready', invocation: mapInvocation(area, question, location), basis: 'selected-area' };
  }
  const bikeMode = area === 'bikestat' && isBikeStatQuestion(question, true);
  if (bikeMode && parseBikeStatQuestion(question, { address: location }).kind !== 'unsupported') {
    return { kind: 'ready', invocation: mapInvocation('bikestat', question, location) };
  }
  const completedAddress = findAddressSpan(question, question.length, true);
  const address = hasAddressFragment || Boolean(completedAddress);
  const suppliedAddress = Boolean(location ?? (address && streetNumberLead.test(question)));
  const addressOnly = address && streetNumberLead.test(question)
    && (!completedAddress || /^[.,!?]*$/.test(question.slice(completedAddress.end).trim()));
  if ((area === 'open-streets' || area === 'traffic-crashes' || area === 'restrooms' || area === 'rain-gardens' || area === 'public-computers' || area === 'public-seating' || area === 'park-projects' || area === 'trash-pickup') && suppliedAddress) {
    return { kind: 'ready', invocation: mapInvocation(area, question, location) };
  }
  if (area === 'after-hours' && (addressOnly || address && streetNumberLead.test(question))) {
    return { kind: 'ready', invocation: mapInvocation('after-hours', question, location) };
  }
  if (area === 'building-records' && (addressOnly || location)) {
    return { kind: 'ready', invocation: mapInvocation('building-records', question, location) };
  }
  if (area === 'stormwater' && (addressOnly || location || /\b(?:storm[ -]?water|flood|flooding|rainfall)\b/i.test(question))) {
    return { kind: 'ready', invocation: mapInvocation('stormwater', question, location) };
  }
  if (area === 'free-wifi' && (addressOnly || address && streetNumberLead.test(question) || location)) {
    return { kind: 'ready', invocation: mapInvocation('free-wifi', question, location) };
  }
  if (area === 'step-free' && (addressOnly || location || /\b(?:subway|train|railway|station|elevator)\b/i.test(question))) {
    return { kind: 'ready', invocation: mapInvocation('step-free', question, location) };
  }
  const foodMode = area === 'foodscape' && isFoodQuestion(question, true);
  function selectHeat(): CapabilitySelection {
    const invocation = mapInvocation('urban-heat', question, location);
    return location || address || isOutdoorWeatherQuestion(question) || isOutsideHeatCoverage(question) || outdoorHeatPlace(question) ? { kind: 'ready', invocation }
      : { kind: 'missing', invocation, prompt: heatPrompt };
  }
  if (isOutdoorHeatQuestion(question) || (area === 'urban-heat' && addressOnly)) return selectHeat();
  if (isPlaygroundQuestion(question) || (area === 'playgrounds' && addressOnly)) {
    return { kind: 'ready', invocation: mapInvocation('playgrounds', question, location) };
  }
  if (isStreetTreeQuestion(question) || (area === 'street-trees' && addressOnly)) {
    return { kind: 'ready', invocation: mapInvocation('street-trees', question, location) };
  }
  if (foodMode && (addressOnly || isFoodDistrictShorthand(question))) {
    return { kind: 'ready', invocation: mapInvocation('foodscape', question, location) };
  }
  const referencesPlace = !location && !address && !namedCommunityDistrict.test(question) && locationReference.test(question);
  const phrases = question.split(questionJoin);
  const placeCue = address || referencesPlace || Boolean(location);
  const district = phrases.some(phrase => isBoundaryQuestion(phrase, placeCue, options.assumePlaceLookup))
    || bareCoordinate.test(question) || (area === 'boundaries' && bareBorough.test(question));
  const records = phrases.some(phrase => isNeighborhoodQuestion(phrase.replace(/\bnearby\b/gi, 'near'), placeCue, options.assumePlaceLookup)
    || recordRequestWithoutPlace.test(phrase.trim()));
  if (district && records && area === 'laws') {
    return { kind: 'choose', prompt: 'Do you want the district map or nearby public records?',
      choices: [mapInvocation('boundaries', question, location), mapInvocation('neighborhood', question, location)] };
  }
  const prefersDistrictMap = area === 'boundaries' && (district || suppliedAddress);
  const mapArea = (district && !records) || prefersDistrictMap ? 'boundaries'
    : records || (suppliedAddress && area === 'neighborhood' && options.assumePlaceLookup !== false) ? 'neighborhood' : undefined;
  if (mapArea) {
    const invocation = mapInvocation(mapArea, question, location);
    if (referencesPlace || (mapArea === 'neighborhood' && !location && !address && recordRequestWithoutPlace.test(question))) {
      return { kind: 'missing', invocation, prompt: capabilities[invocation.id].requiredFacts[0].prompt };
    }
    return { kind: 'ready', invocation };
  }
  if (area === 'building-records' && /^(?:open|hpd|building(?: records?)?|housing|violations?)\b/i.test(question)) {
    return { kind: 'ready', invocation: mapInvocation('building-records', question, location) };
  }
  if (area === 'urban-heat' && !isIndoorOrLegalHeatQuestion(question)) return selectHeat();
  if (bikeMode) {
    return { kind: 'ready', invocation: mapInvocation('bikestat', question, location) };
  }
  if (foodMode) {
    return { kind: 'ready', invocation: mapInvocation('foodscape', question, location) };
  }
  if (area === 'playgrounds' && isPlaygroundQuestion(question, true)) {
    return { kind: 'ready', invocation: mapInvocation('playgrounds', question, location) };
  }
  if (area === 'street-trees' && isStreetTreeQuestion(question, true)) {
    return { kind: 'ready', invocation: mapInvocation('street-trees', question, location) };
  }
  return { kind: 'ready', invocation: lawInvocation('law.search', question), basis: 'law-fallback' };
}

export function executeCapability({ id, parameters }: CapabilityInvocation, executors: Executors) {
  const question = parameters.question.trim();
  if (!question || question.length > 500) return false;
  const location = 'location' in parameters ? parameters.location : undefined;
  if (location) {
    const [longitude, latitude] = location.point;
    if (!location.label.trim() || !Number.isFinite(longitude) || !Number.isFinite(latitude)
      || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return false;
  }
  capabilities[id].execute(question, executors, location);
  return true;
}
