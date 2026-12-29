import { CouncilBillReply } from '../council-bills/CouncilBillReply';
import { CityContractsReply } from '../city-contracts/CityContractsReply';
import { searchCityContracts } from '../city-contracts/data';
import { CityAwardsReply } from '../city-awards/CityAwardsReply';
import { searchCityAwards } from '../city-awards/data';
import type { AwardTarget } from '../city-awards/record-link';
import { CapitalFundingReply } from '../capital-funding/CapitalFundingReply';
import { searchCapitalFunding } from '../capital-funding/data';
import { CapitalTimelineReply } from '../capital-timeline/CapitalTimelineReply';
import { searchCapitalTimeline } from '../capital-timeline/data';
import type { TimelineTarget } from '../capital-timeline/record-link';
import { CapitalSpendingReply } from '../capital-spending/CapitalSpendingReply';
import { searchCapitalSpending } from '../capital-spending/data';
import type { SpendingKey, SpendingTarget } from '../capital-spending/record-link';
import { searchCouncilBills, type CouncilBill } from '../council-bills/data';
import { AccountabilityReply } from '../accountability/AccountabilityReply';
import { searchAccountability } from '../accountability/data';
import { BusPerformanceReply } from '../bus-performance/BusPerformanceReply';
import { searchBusPerformance } from '../bus-performance/data';
import { parseBusQuestion, type BusQuery } from '../bus-performance/query';
import type { MapLocation } from '../addresses/types';
import { searchParking } from '../alternate-parking/client';
import { ParkingReply } from '../alternate-parking/ParkingReply';
import { parseParkingQuestion, type ParkingQuery } from '../alternate-parking/query';
import { searchCouncilFunding } from '../council-funding/data';
import { CouncilFundingReply } from '../council-funding/CouncilFundingReply';
import { parseCouncilFundingQuestion, type CouncilFundingQuery } from '../council-funding/query';
import { searchFreeWifi } from '../free-wifi/data';
import { FreeWifiReply } from '../free-wifi/FreeWifiReply';
import { parseFreeWifiQuestion } from '../free-wifi/query';
import { searchOpenStreets } from '../open-streets/data';
import { OpenStreetsReply } from '../open-streets/OpenStreetsReply';
import { parseOpenStreetsQuestion, type OpenStreetsQuery } from '../open-streets/query';
import { searchRestaurants } from '../restaurants/client';
import { parseRestaurantQuestion, type RestaurantQuery } from '../restaurants/query';
import { RestaurantReply } from '../restaurants/RestaurantReply';
import { searchRestrooms } from '../restrooms/data';
import { parseRestroomQuestion, type RestroomQuery } from '../restrooms/query';
import { searchRainGardens } from '../rain-gardens/data';
import { parseRainGardenQuestion, type RainGardenQuery } from '../rain-gardens/query';
import { RainGardensReply } from '../rain-gardens/RainGardensReply';
import type { ExploreMobility } from '../locations/MobilityLinks';
import { RestroomsReply } from '../restrooms/RestroomsReply';
import { searchPublicComputers } from '../public-computers/data';
import { parseComputerQuestion, type ComputerQuery } from '../public-computers/query';
import { PublicComputersReply } from '../public-computers/PublicComputersReply';
import { searchPublicSeating } from '../public-seating/data';
import { PublicSeatingReply } from '../public-seating/PublicSeatingReply';
import { parseSeatingQuestion, type SeatingQuery } from '../public-seating/query';
import { searchTrafficCrashes } from '../traffic-crashes/data';
import { parseTrafficCrashQuestion, type CrashQuery } from '../traffic-crashes/query';
import { TrafficCrashesReply } from '../traffic-crashes/TrafficCrashesReply';
import { searchParkProjects } from '../park-projects/data';
import { ParkProjectsReply } from '../park-projects/ParkProjectsReply';
import { parseParkProjectQuestion, type ParkProjectQuery } from '../park-projects/query';
import { searchPickup } from '../trash-pickup/data';
import { parsePickupQuestion, type PickupQuery } from '../trash-pickup/query';
import { TrashPickupReply } from '../trash-pickup/TrashPickupReply';
import { searchPublicHearings } from '../public-hearings/data';
import { PublicHearingsReply } from '../public-hearings/PublicHearingsReply';
import { parseHearingsQuestion, type HearingQuery } from '../public-hearings/query';
import { useSnapshotLookup } from '../useSnapshotLookup';
import { snapshotMapTools, type SnapshotMapArea } from './snapshot-map-tools';

type Context = { area: SnapshotMapArea; address?: MapLocation; date?: string; noticeId?: string; recordId?: string; billId?: number;
  capitalKey?: string; timelineTarget?: TimelineTarget; spendingTarget?: SpendingTarget; awardTarget?: AwardTarget; previousBus?: BusQuery };
type Parameters = { area: 'free-wifi'; address: MapLocation }
  | { area: 'accountability'; query: string; recordId?: string }
  | { area: 'council-bills'; query: string; billId?: number }
  | { area: 'city-contracts'; query: string; noticeId?: string }
  | { area: 'city-awards'; query: string; target?: AwardTarget }
  | { area: 'capital-funding'; query: string; address?: MapLocation; key?: string }
  | { area: 'capital-timeline'; query: string; address?: MapLocation; target?: TimelineTarget }
  | { area: 'capital-spending'; query: string; address?: MapLocation; target?: SpendingTarget }
  | { area: 'bus-performance'; query: BusQuery }
  | { area: 'alternate-parking'; query: ParkingQuery }
  | { area: 'restaurants'; query: RestaurantQuery } | { area: 'open-streets'; query: OpenStreetsQuery }
  | { area: 'traffic-crashes'; query: CrashQuery } | { area: 'restrooms'; query: RestroomQuery }
  | { area: 'rain-gardens'; query: RainGardenQuery } | { area: 'public-computers'; query: ComputerQuery }
  | { area: 'public-seating'; query: SeatingQuery }
  | { area: 'park-projects'; query: ParkProjectQuery } | { area: 'trash-pickup'; query: PickupQuery }
  | { area: 'public-hearings'; query: HearingQuery } | { area: 'council-funding'; query: CouncilFundingQuery };

function parse(question: string, { area, address, date, noticeId, recordId, billId, capitalKey, timelineTarget, spendingTarget, awardTarget, previousBus }: Context) {
  if (area === 'council-bills') return { kind: 'ready', parameters: { area, query: question, billId } } as const;
  if (area === 'city-contracts') return { kind: 'ready', parameters: { area, query: question, noticeId } } as const;
  if (area === 'city-awards') return { kind: 'ready', parameters: { area, query: question, target: awardTarget } } as const;
  if (area === 'capital-funding') return { kind: 'ready', parameters: { area, query: question, address, key: capitalKey } } as const;
  if (area === 'capital-timeline') return { kind: 'ready', parameters: { area, query: question, address, target: timelineTarget } } as const;
  if (area === 'capital-spending') return { kind: 'ready', parameters: { area, query: question, address, target: spendingTarget } } as const;
  if (area === 'accountability') return { kind: 'ready', parameters: { area, query: question, recordId } } as const;
  if (area === 'bus-performance') {
    const query = parseBusQuestion(question, previousBus);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'alternate-parking') {
    const query = parseParkingQuestion(question, address, date);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'council-funding') {
    const query = parseCouncilFundingQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'public-hearings') {
    const query = parseHearingsQuestion(question, address, date, noticeId);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'free-wifi') {
    const query = parseFreeWifiQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, address: query.parameters } } as const : query;
  }
  if (area === 'open-streets') {
    const query = parseOpenStreetsQuestion(question, address, date);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'traffic-crashes') {
    const query = parseTrafficCrashQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'restrooms') {
    const query = parseRestroomQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'rain-gardens') {
    const query = parseRainGardenQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'public-computers') {
    const query = parseComputerQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'public-seating') {
    const query = parseSeatingQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'park-projects') {
    const query = parseParkProjectQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  if (area === 'trash-pickup') {
    const query = parsePickupQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
  }
  const query = parseRestaurantQuestion(question, address);
  return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
}

async function lookup(params: Parameters) {
  switch (params.area) {
    case 'council-bills': return searchCouncilBills(params.query, params.billId);
    case 'city-contracts': return searchCityContracts(params.query, params.noticeId);
    case 'city-awards': return searchCityAwards(params.query, params.target);
    case 'capital-funding': return searchCapitalFunding(params.query, params);
    case 'capital-timeline': return searchCapitalTimeline(params.query, params);
    case 'capital-spending': return searchCapitalSpending(params.query, params);
    case 'accountability': return searchAccountability(params.query, params.recordId);
    case 'bus-performance': return searchBusPerformance(params.query);
    case 'alternate-parking': return searchParking(params.query);
    case 'free-wifi': return searchFreeWifi(params.address);
    case 'restaurants': return searchRestaurants(params.query);
    case 'traffic-crashes': return searchTrafficCrashes(params.query);
    case 'restrooms': return searchRestrooms(params.query);
    case 'rain-gardens': return searchRainGardens(params.query);
    case 'public-computers': return searchPublicComputers(params.query);
    case 'public-seating': return searchPublicSeating(params.query);
    case 'park-projects': return searchParkProjects(params.query);
    case 'trash-pickup': return searchPickup(params.query);
    case 'open-streets': return searchOpenStreets(params.query);
    case 'public-hearings': return searchPublicHearings(params.query);
    case 'council-funding': return searchCouncilFunding(params.query);
  }
}

export function useSnapshotMapTool() {
  return useSnapshotLookup({ parse, lookup, loadError: ({ area }) => snapshotMapTools[area].loadError });
}

export function SnapshotMapToolReply({ run, onNewQuestion, onEdit, onRetry, onDate, onStormwater, onExplore, onBusRefine, onBillPick, onReadBillLaw, onContractPick, onAwardPick, onCapitalPick, onCapitalRefine, onTimelinePick, onSpendingPick, onSpendingHandoff }: {
  run: NonNullable<ReturnType<typeof useSnapshotMapTool>['run']>;
  onNewQuestion: () => void; onEdit: () => void; onRetry: () => void; onDate: (date: string) => void;
  onBillPick: (bill: CouncilBill) => void; onReadBillLaw: () => void;
  onContractPick: (id: string) => void;
  onAwardPick: (target: AwardTarget) => void;
  onCapitalPick: (key: string, year: 2027 | 2028) => void;
  onCapitalRefine: (question: string) => void;
  onTimelinePick: (target: TimelineTarget) => void;
  onSpendingPick: (key: SpendingKey) => void;
  onSpendingHandoff: (planningId: string) => void;
  onExplore: ExploreMobility; onBusRefine: (question: string) => void;
  onStormwater: (location: MapLocation) => void;
}) {
  const { outcome, question, context } = run;
  const actions = { onNewQuestion, onEdit, onRetry };
  if (outcome.kind === 'capital-spending' || outcome.kind === 'spending-choices' || context.area === 'capital-spending' &&
    (outcome.kind === 'loading' || outcome.kind === 'error' || outcome.kind === 'unsupported')) {
    return <CapitalSpendingReply key={run.id} outcome={outcome} onPick={onSpendingPick} {...actions} />;
  }
  if (outcome.kind === 'capital-timeline' || outcome.kind === 'capital-timeline-choices' || context.area === 'capital-timeline' &&
    (outcome.kind === 'loading' || outcome.kind === 'error' || outcome.kind === 'unsupported')) {
    return <CapitalTimelineReply key={run.id} outcome={outcome} onPick={onTimelinePick} onSpending={onSpendingHandoff} {...actions} />;
  }
  if (outcome.kind === 'capital-funding' || context.area === 'capital-funding' &&
    (outcome.kind === 'loading' || outcome.kind === 'error' || outcome.kind === 'unsupported')) {
    return <CapitalFundingReply key={run.id} outcome={outcome} onPick={onCapitalPick} onRefine={onCapitalRefine}
      onTimeline={id => onTimelinePick({ kind: 'funding', id })} {...actions} />;
  }
  if (outcome.kind === 'city-contracts' || context.area === 'city-contracts' && (outcome.kind === 'loading' || outcome.kind === 'error')) {
    return <CityContractsReply key={run.id} outcome={outcome} onPick={onContractPick}
      onAwards={id => onAwardPick({ kind: 'bid', id })} {...actions} />;
  }
  if (outcome.kind === 'city-awards' || context.area === 'city-awards' && (outcome.kind === 'loading' || outcome.kind === 'error')) {
    return <CityAwardsReply key={run.id} outcome={outcome} onPick={onAwardPick} onBid={onContractPick} {...actions} />;
  }
  if (outcome.kind === 'council-bills' || context.area === 'council-bills' && (outcome.kind === 'loading' || outcome.kind === 'error')) {
    return <CouncilBillReply key={run.id} outcome={outcome} onPick={onBillPick} onReadLaw={onReadBillLaw} {...actions} />;
  }
  if (outcome.kind === 'accountability' || context.area === 'accountability' && (outcome.kind === 'loading' || outcome.kind === 'error')) {
    return <AccountabilityReply key={run.id} outcome={outcome} {...actions} />;
  }
  if (outcome.kind === 'bus-monthly' || outcome.kind === 'bus-corridor' || outcome.kind === 'bus-timepoint-download'
    || outcome.kind === 'bus-timepoint-picker' || outcome.kind === 'bus-timepoint-result' || outcome.kind === 'bus-timepoint-unavailable') {
    return <BusPerformanceReply outcome={outcome} onRefine={onBusRefine} {...actions} />;
  }
  if (outcome.kind === 'parking-calendar' || outcome.kind === 'parking-block') return <ParkingReply outcome={outcome} onDate={onDate} {...actions} />;
  if (outcome.kind === 'wifi') return <FreeWifiReply outcome={outcome} {...actions} />;
  if (outcome.kind === 'restaurants') return <RestaurantReply outcome={outcome} question={question} {...actions} />;
  if (outcome.kind === 'traffic-crashes') return <TrafficCrashesReply outcome={outcome} {...actions} />;
  if (outcome.kind === 'restrooms') return <RestroomsReply onExplore={onExplore} outcome={outcome} {...actions} />;
  if (outcome.kind === 'rain-gardens') return <RainGardensReply outcome={outcome} onStormwater={onStormwater} {...actions} />;
  if (outcome.kind === 'public-computers') return <PublicComputersReply outcome={outcome} {...actions} />;
  if (outcome.kind === 'public-seating') return <PublicSeatingReply onExplore={onExplore} outcome={outcome} {...actions} />;
  if (outcome.kind === 'park-projects') return <ParkProjectsReply outcome={outcome} {...actions} />;
  if (outcome.kind === 'trash-pickup') return <TrashPickupReply outcome={outcome} {...actions} />;
  if (outcome.kind === 'open-streets') return <OpenStreetsReply outcome={outcome} onDate={onDate} {...actions} />;
  if (outcome.kind === 'public-hearings') return <PublicHearingsReply outcome={outcome} onDate={onDate} {...actions} />;
  if (outcome.kind === 'council-funding' || outcome.kind === 'council-funding-place') return <CouncilFundingReply outcome={outcome} {...actions} />;
  if (context.area === 'bus-performance' && (outcome.kind === 'clarify' || outcome.kind === 'unsupported' || outcome.kind === 'loading' || outcome.kind === 'error')) {
    return <BusPerformanceReply outcome={outcome} onRefine={onBusRefine} {...actions} />;
  }
  if (context.area === 'free-wifi') return <FreeWifiReply outcome={outcome} {...actions} />;
  if (context.area === 'traffic-crashes') return <TrafficCrashesReply outcome={outcome} {...actions} />;
  if (context.area === 'restrooms') return <RestroomsReply onExplore={onExplore} outcome={outcome} {...actions} />;
  if (context.area === 'rain-gardens') return <RainGardensReply outcome={outcome} onStormwater={onStormwater} {...actions} />;
  if (context.area === 'public-computers') return <PublicComputersReply outcome={outcome} {...actions} />;
  if (context.area === 'public-seating') return <PublicSeatingReply onExplore={onExplore} outcome={outcome} {...actions} />;
  if (context.area === 'park-projects') return <ParkProjectsReply outcome={outcome} {...actions} />;
  if (context.area === 'trash-pickup') return <TrashPickupReply outcome={outcome} {...actions} />;
  if (context.area === 'alternate-parking') return <ParkingReply outcome={outcome} onDate={onDate} {...actions} />;
  if (context.area === 'open-streets') return <OpenStreetsReply outcome={outcome} onDate={onDate} {...actions} />;
  if (context.area === 'public-hearings') return <PublicHearingsReply outcome={outcome} onDate={onDate} {...actions} />;
  if (context.area === 'council-funding') return <CouncilFundingReply outcome={outcome} {...actions} />;
  return <RestaurantReply outcome={outcome} question={question} {...actions} />;
}
