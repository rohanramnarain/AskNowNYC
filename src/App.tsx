import { releaseDecodedSnapshots } from './search/snapshot-assets';
import { activateWorker, forgetWorker, idleWorker, releaseIdleWorkers } from './search/worker-lifetime';
import { ArrowUp, Bike, BookOpen, Bookmark, Building2, ChevronDown, CircleHelp, Info, LoaderCircle, Map, MapPin, MessageSquareText, Search, ThermometerSun, ToyBrick, Trees, Utensils, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import metadata from 'virtual:corpus-metadata';
import { AboutDetails, CoverageDetails } from './AboutDetails';
import { ComposerSuggestionList } from './ComposerSuggestionList';
import { ConversationReply } from './ConversationReply';
import { ToolDirectory, aroundBlockTools } from './ToolDirectory';
import { PhoneComposerInputs } from './PhoneComposerInputs';
import { PhoneToolDirectory } from './PhoneToolDirectory';
import { ExampleQuestions } from './ExampleQuestions';
import { findAddressSpan, hasOutsideNYCAddress } from './addresses/address-span';
import { AddressSuggestions } from './addresses/AddressSuggestions';
import { resolveAddresses, suggestAddresses } from './addresses/client';
import type { AddressMatch, MapLocation } from './addresses/types';
import { useAddressAutocomplete } from './addresses/useAddressAutocomplete';
import { AfterHoursReply } from './after-hours/AfterHoursReply';
import { searchAfterHours } from './after-hours/data';
import { parseAfterHoursQuestion } from './after-hours/query';
import { BikeStatReply } from './bikestat/BikeStatReply';
import { wantsBikeSavedPlace } from './bikestat/query';
import { useBikeStatLookup } from './bikestat/useBikeStatLookup';
import { BoardStatReply } from './boardstat/BoardStatReply';
import type { BoardStatQueryContext } from './boardstat/types';
import { BuildingRecordsReply } from './building-records/BuildingRecordsReply';
import { isContractTimelineQuestion } from './building-records/contract-timeline';
import { WatchlistDialog } from './building-records/BuildingWatchlist';
import { searchBuildingRecords } from './building-records/client';
import { buildingQuestionDraft, housingDraft, isHousingOverviewQuestion, isRentStabilizationQuestion, isTenantTopic,
  isPermitHistoryQuestion, parseBuildingRecordsQuestion, permitDraft, rentQuestionDraft, wantsHousingSavedPlace, type HousingDestination } from './building-records/query';
import { isBareBusRoute, isBusArrivalQuestion, isBusFollowUp, isBusPerformanceQuestion } from './bus-performance/query';
import { useBoardStatLookup } from './boardstat/useBoardStatLookup';
import { BoundaryResults } from './boundaries/BoundaryResults';
import { useBoundaryLookup } from './boundaries/useBoundaryLookup';
import { capabilities, executeCapability, lawInvocation, mapCapabilityExamples, mapInvocation,
  type CapabilityId, type CapabilityInvocation, type MapArea, type SearchArea } from './capabilities/registry';
import { resolveComposerCapability, shouldPreviewTool, unmatchedQuestion, type ComposerSelection } from './capabilities/composer-routing';
import { ComposerGuidance, composerGuidance } from './capabilities/ComposerGuidance';
import { addressSlot } from './capabilities/question-suggestions';
import { getSnapshotMapTool, isSnapshotMapArea, snapshotMapTools } from './capabilities/snapshot-map-tools';
import { parseParkingQuestion } from './alternate-parking/query';
import { useQuestionAutocomplete } from './capabilities/useQuestionAutocomplete';
import { SnapshotMapToolReply, useSnapshotMapTool } from './capabilities/useSnapshotMapTool';
import { CommunityBudgetReply } from './community-budget/CommunityBudgetReply';
import type { CommunityBudgetContext } from './community-budget/types';
import { useCommunityBudgetLookup } from './community-budget/useCommunityBudgetLookup';
import { FoodReply } from './foodscape/FoodReply';
import { FoodSourceDetails } from './foodscape/FoodSourceDetails';
import { wantsFoodSavedPlace } from './foodscape/query';
import { useFoodLookup } from './foodscape/useFoodLookup';
import { inheritNeighborhoodFilters, lastCalendarYear, placeFollowUp } from './locations/place-context';
import { isMobilityArea, mobilityQuestion, type MobilityArea } from './locations/MobilityLinks';
import { PlaceContextBar } from './locations/PlaceContextBar';
import { usePlaceContext } from './locations/usePlaceContext';
import { lookupNeighborhoodData } from './neighborhood-data/data';
import { NeighborhoodDataReply } from './neighborhood-data/NeighborhoodDataReply';
import { internetPrivacyComposer, isInternetPrivacyQuestion } from './neighborhood-data/internet-privacy';
import { neighborhoodDataComposer, parseNeighborhoodDataQuestion } from './neighborhood-data/query';
import { isWorkforcePlacementQuestion } from './neighborhood-data/workforce-placements';
import { NeighborhoodResults } from './neighborhood/NeighborhoodResults';
import type { NeighborhoodRequestFilters } from './neighborhood/types';
import { useNeighborhoodLookup } from './neighborhood/useNeighborhoodLookup';
import { isSharedQuestionHash, readSharedQuestion, type SharedQuestion } from './shared-question';
import { isCouncilBillQuestion } from './council-bills/query';
import { readBillRecordHash } from './council-bills/record-link';
import { readContractRecordHash } from './city-contracts/record-link';
import { readAwardRecordHash, type AwardTarget } from './city-awards/record-link';
import { readCapitalRecordHash } from './capital-funding/record-link';
import { readTimelineRecordHash, type TimelineTarget } from './capital-timeline/record-link';
import { readSpendingRecordHash, type SpendingTarget } from './capital-spending/record-link';
import { readRecordHash } from './accountability/record-link';
import { readPermitHash } from './building-records/permit-record';
import { searchPlaygrounds } from './playgrounds/data';
import { PlaygroundReply } from './playgrounds/PlaygroundReply';
import { parsePlaygroundQuestion, wantsPlaygroundSavedPlace } from './playgrounds/query';
import { isCitationLookup, requestedCitationQuery } from './search/citations';
import { lawResult, type ConditionContinuation, type SearchRun } from './search/law-result';
import type { SearchEvent, SearchRequest } from './search/types';
import { SiteHeader } from './SiteHeader';
import { searchStepFree } from './step-free/data';
import { parseStepFreeQuestion, stationsDraft } from './step-free/query';
import { StepFreeReply } from './step-free/StepFreeReply';
import { searchStreetTrees } from './street-trees/client';
import { parseStreetTreeQuestion, wantsStreetTreeSavedPlace } from './street-trees/query';
import { searchStormwater } from './stormwater/client';
import { parseStormwaterQuestion, stormwaterDraft } from './stormwater/query';
import { StormwaterReply } from './stormwater/StormwaterReply';
import { StreetTreeReply } from './street-trees/StreetTreeReply';
import { isOutdoorHeatQuestion, isOutdoorWeatherQuestion } from './urban-heat/query';
import { UrbanHeatReply } from './urban-heat/UrbanHeatReply';
import { useUrbanHeatLookup } from './urban-heat/useUrbanHeatLookup';
import { useSnapshotLookup } from './useSnapshotLookup';
import { performancePagePath, usesBundledSnapshots } from './platform';

function sharedNeighborhoodFilters(link: Extract<SharedQuestion, { area: 'neighborhood' }>): NeighborhoodRequestFilters {
  return { districtId: link.district, year: link.year, inherited: {
    categories: { value: link.categories ?? [], origin: link.categories ? 'inherited' : 'default' },
    liquor: { value: link.liquor ?? 'all', origin: link.liquor ? 'inherited' : 'default' },
  } };
}

export function App() {
  const [question, setQuestion] = useState('');
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [run, setRun] = useState<SearchRun>();
  const [searchArea, setSearchArea] = useState<SearchArea>('neighborhood');
  const [selectedArea, setSelectedArea] = useState<SearchArea>();
  const [intent, setIntent] = useState<Extract<ComposerSelection, { kind: 'choose' | 'missing' | 'unmatched' }>>();
  const choicePrompt = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (intent?.kind === 'choose') choicePrompt.current?.focus();
  }, [intent]);
  const [sharedView, setSharedView] = useState<SharedQuestion>();
  const [sharedNotice, setSharedNotice] = useState<string>();
  const sharedFollowUp = useRef<{ id: number; detail: string }>(undefined);
  const neighborhood = useNeighborhoodLookup();
  const boundaries = useBoundaryLookup();
  const urbanHeat = useUrbanHeatLookup();
  const bikeStat = useBikeStatLookup();
  const food = useFoodLookup();
  const streetTrees = useSnapshotLookup({ parse: parseStreetTreeQuestion, lookup: searchStreetTrees,
    loadError: 'The street-tree snapshot couldn’t load.' });
  const playgrounds = useSnapshotLookup({ parse: parsePlaygroundQuestion, lookup: searchPlaygrounds,
    loadError: 'The NYC Parks playground snapshot couldn’t load.' });
  const afterHours = useSnapshotLookup({ parse: parseAfterHoursQuestion, lookup: searchAfterHours,
    loadError: 'The DOB permit snapshot couldn’t load.' });
  const buildingRecords = useSnapshotLookup({ parse: parseBuildingRecordsQuestion, lookup: searchBuildingRecords,
    loadError: context => context.permitRecord ? 'The permit catalog couldn’t be verified. Reconnect and retry to open the shared record.'
      : 'The building records snapshot couldn’t load.' });
  const stormwater = useSnapshotLookup({ parse: parseStormwaterQuestion, lookup: searchStormwater,
    loadError: 'The City’s stormwater snapshot couldn’t load.' });
  const stepFree = useSnapshotLookup({ parse: parseStepFreeQuestion, lookup: searchStepFree,
    loadError: 'The MTA station snapshot couldn’t load.' });
  const snapshotMapTool = useSnapshotMapTool();
  const neighborhoodData = useSnapshotLookup({ parse: parseNeighborhoodDataQuestion, lookup: lookupNeighborhoodData,
    loadError: 'The local neighborhood data couldn’t load. Try again when you’re connected.' });
  const boardstat = useBoardStatLookup();
  const communityBudget = useCommunityBudgetLookup();
  const snapshotRun = communityBudget.run ?? boardstat.run;
  const { place, remember, rememberHeatLocation, acceptBoundary, acceptNeighborhood, rememberCategory, clear: clearPlace } = usePlaceContext();
  const readyDistrict = boundaries.run?.state === 'ready' ? boundaries.run.result : undefined;
  const readyRecords = neighborhood.run?.state === 'ready' ? neighborhood.run.result : undefined;
  useEffect(() => { if (readyDistrict) acceptBoundary(readyDistrict); }, [readyDistrict, acceptBoundary]);
  useEffect(() => { if (readyRecords) acceptNeighborhood(readyRecords); }, [readyRecords, acceptNeighborhood]);
  const outcome = useMemo(() => run && lawResult(run), [run]);
  const worker = useRef<Worker | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const searchInput = useRef<HTMLTextAreaElement>(null);
  const [dictating, setDictating] = useState(false);
  const allowKeyboardLineBreak = useRef(false);
  const addressLookup = useRef<AbortController | undefined>(undefined);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [composingQuestion, setComposingQuestion] = useState(false);
  const [typingFromTool, setTypingFromTool] = useState<string>();
  const toolPreviewTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(toolPreviewTimer.current), []);
  const internetPrivacy = isInternetPrivacyQuestion(question);
  const contractTimeline = isContractTimelineQuestion(question);
  const busIntent = isBusPerformanceQuestion(question) || isBusArrivalQuestion(question) || selectedArea === 'bus-performance' && isBareBusRoute(question);
  const trackerIntent = snapshotMapTools.accountability.matches(question) || selectedArea === 'accountability'
    || isCouncilBillQuestion(question) || selectedArea === 'council-bills'
    || snapshotMapTools['city-contracts'].matches(question) || selectedArea === 'city-contracts'
    || snapshotMapTools['city-awards'].matches(question) || selectedArea === 'city-awards';
  const addressAutocomplete = useAddressAutocomplete(question, setQuestion, searchInput, !internetPrivacy && !contractTimeline && !busIntent && !trackerIntent);
  const searchSequence = useRef(0);
  const dialogHeading = useId();

  function getWorker() {
    if (worker.current) return worker.current;
    const instance = new Worker(new URL('./search/search.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-search' });
    worker.current = instance;
    instance.onmessage = ({ data }: MessageEvent<SearchEvent>) => {
      if (worker.current !== instance || !('id' in data)) return;
      if (data.id === searchSequence.current && (data.type === 'error' || data.done)) idleWorker(instance);
      setRun((current) => {
        if (current?.id !== data.id) return current;
        if (data.type === 'error') return { ...current, phase: 'error', notice: data.message };
        return { ...current, hits: data.hits, related: data.related, references: data.references,
          phase: data.done ? 'done' : 'semantic', mode: data.mode, notice: data.notice };
      });
    };
    instance.onerror = instance.onmessageerror = () => {
      forgetWorker(instance);
      instance.terminate();
      if (worker.current !== instance) return;
      worker.current = undefined;
      setRun((current) => current && { ...current, phase: 'error', notice: 'Search could not start. Please try again.' });
    };
    return instance;
  }

  useEffect(() => {
    try { localStorage.removeItem('asknownyc.search-mode'); } catch { /* Storage can be disabled. */ }
    return () => {
      if (worker.current) {
        forgetWorker(worker.current);
        worker.current.terminate();
        worker.current = undefined;
      }
      addressLookup.current?.abort();
      releaseIdleWorkers();
    };
  }, []);

  useEffect(() => {
    function openLink() {
      const hash = window.location.hash;
      if (!isSharedQuestionHash(hash)) return;
      setSelectedArea(undefined);
      const awardTarget = readAwardRecordHash(hash);
      if (awardTarget) {
        openCityAward(awardTarget, 'Show this shared City Record award result.');
        return;
      }
      const spendingKey = readSpendingRecordHash(hash);
      if (spendingKey) {
        openCapitalSpending({ kind: 'record', key: spendingKey }, 'Show this shared capital project spending record.');
        return;
      }
      const timelineTarget = readTimelineRecordHash(hash);
      if (timelineTarget) {
        openCapitalTimeline(timelineTarget, 'Show this shared capital funding timeline.');
        return;
      }
      const capitalKey = readCapitalRecordHash(hash);
      if (capitalKey) {
        const input = 'Show this shared City capital funding record.';
        prepareSnapshotQuestion(input);
        clearPlace();
        setSharedView(undefined);
        setSharedNotice(undefined);
        sharedFollowUp.current = undefined;
        setSearchArea('capital-funding');
        snapshotMapTool.search(input, { area: 'capital-funding', capitalKey });
        return;
      }
      const contractId = readContractRecordHash(hash);
      if (contractId) {
        const input = 'Show this shared City Record solicitation.';
        prepareSnapshotQuestion(input);
        clearPlace();
        setSharedView(undefined);
        setSharedNotice(undefined);
        sharedFollowUp.current = undefined;
        setSearchArea('city-contracts');
        snapshotMapTool.search(input, { area: 'city-contracts', noticeId: contractId });
        return;
      }
      const billId = readBillRecordHash(hash);
      if (billId !== undefined) {
        const input = 'Show this shared Council bill.';
        prepareSnapshotQuestion(input);
        clearPlace();
        setSharedView(undefined);
        setSharedNotice(undefined);
        sharedFollowUp.current = undefined;
        setSearchArea('council-bills');
        snapshotMapTool.search(input, { area: 'council-bills', billId });
        return;
      }
      const recordId = readRecordHash(hash);
      if (recordId) {
        const input = 'Show this shared RABRC record.';
        prepareSnapshotQuestion(input);
        clearPlace();
        setSharedView(undefined);
        setSharedNotice(undefined);
        sharedFollowUp.current = undefined;
        setSearchArea('accountability');
        snapshotMapTool.search(input, { area: 'accountability', recordId });
        return;
      }
      const permitRecord = readPermitHash(hash);
      if (permitRecord) {
        const input = 'What changed since this construction permit was shared?';
        prepareSnapshotQuestion(input);
        clearPlace();
        setSharedView(undefined);
        setSharedNotice(undefined);
        sharedFollowUp.current = undefined;
        setSearchArea('building-records');
        buildingRecords.search(input, { permitRecord });
        return;
      }
      const link = readSharedQuestion(hash);
      if (!link) {
        prepareSnapshotQuestion('');
        clearPlace();
        setSharedView(undefined);
        sharedFollowUp.current = undefined;
        setSharedNotice('This result link is invalid or uses a version this site can’t open. You can start a search below.');
        return;
      }
      restoreSharedQuestion(link);
    }
    // Let worker setup and its Strict Mode cleanup finish before starting the replay.
    const frame = requestAnimationFrame(openLink);
    window.addEventListener('hashchange', openLink);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('hashchange', openLink); };
  }, []);

  useEffect(() => {
    const pending = sharedFollowUp.current;
    if (!pending || pending.id !== run?.id || !outcome || outcome.kind === 'pending') return;
    sharedFollowUp.current = undefined;
    if (outcome.kind === 'clarify' && outcome.condition) {
      search(`${run.question}\n${pending.detail}`, { question: run.question, option: outcome.condition, detail: pending.detail, bound: outcome.bound });
    }
  }, [run, outcome]);

  function search(input: string, continuation?: ConditionContinuation, housing?: { location?: MapLocation }) {
    const query = input.trim();
    if (!query || query.length > 500) return;
    cancelAddressLookup();
    setIntent(undefined);
    addressAutocomplete.reset();
    setSearchArea('laws');
    clearSnapshotReplies();
    clearMapReplies('laws');
    setQuestion(query);
    const id = ++searchSequence.current;
    const workerQuery = continuation ? query : requestedCitationQuery(query) ?? query;
    setRun({ id, question: query, lookup: isCitationLookup(workerQuery), hits: [], phase: 'searching', continuation, housing });
    try {
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      const request: SearchRequest = { type: 'search', id, query: workerQuery };
      if (housing) request.keywordOnly = true;
      if (connection?.saveData) request.saveData = true;
      if (continuation) request.followUpSourceIds = continuation.bound?.sourceIds ?? [continuation.option.sourceId];
      const instance = getWorker();
      activateWorker(instance, 'laws', () => { worker.current = undefined; });
      instance.postMessage(request);
    } catch {
      if (worker.current) idleWorker(worker.current);
      setRun(current => current && { ...current, phase: 'error', notice: 'This browser could not start the search worker. Try a browser with web worker support.' });
    }
    return id;
  }

  function cancelAddressLookup() {
    addressLookup.current?.abort();
    addressLookup.current = undefined;
    setResolvingAddress(false);
  }

  function clearSnapshotReplies() {
    boardstat.clear();
    communityBudget.clear();
  }

  function clearMapReplies(nextArea?: string) {
    boundaries.clear();
    neighborhood.clear();
    urbanHeat.clear();
    bikeStat.clear();
    food.clear();
    streetTrees.clear();
    playgrounds.clear();
    afterHours.clear();
    buildingRecords.clear();
    stormwater.clear();
    stepFree.clear();
    snapshotMapTool.clear();
    neighborhoodData.clear();
    // No consumer remains for an abandoned law search. Stop even a pending
    // semantic download. Keep the offline worker until it is safe to restart.
    if (nextArea !== 'laws' && worker.current && navigator.onLine !== false) {
      forgetWorker(worker.current);
      worker.current.terminate();
      worker.current = undefined;
    }
    releaseIdleWorkers(nextArea);
    if (nextArea !== searchArea) releaseDecodedSnapshots();
  }

  function searchLocalMap(input: string, area: MapArea, address?: MapLocation, filters?: NeighborhoodRequestFilters, shared?: SharedQuestion) {
    const query = input.trim();
    if (!query || query.length > 500) return;
    const busContext = area === 'bus-performance' && isBusFollowUp(query) ? activeBusQuery : undefined;
    cancelAddressLookup();
    addressAutocomplete.dismiss();
    setIntent(undefined);
    setSearchArea(area);
    setQuestion(query);
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies(area);
    if (area === 'boundaries') {
      boundaries.search(query, address);
    } else if (area === 'urban-heat') {
      if (address) rememberHeatLocation(address);
      urbanHeat.search(query, address);
    } else if (area === 'bikestat') {
      const lastDistrict = bikeStat.run?.state === 'ready' && bikeStat.run.result.kind === 'district' ? bikeStat.run.result.region.id : undefined;
      const districtId = lastDistrict ?? place?.districts.find(district => district.layer === 'community' && district.source === 'boundaries')?.id;
      const detail = shared?.area === 'bikestat' ? { district: address ? undefined : shared.district, period: shared.period } : undefined;
      bikeStat.search(query, { address, districtId: shared?.area === 'bikestat' ? shared.district : districtId, detail });
    } else if (area === 'foodscape') {
      const districtId = place?.districts.find(district => district.layer === 'community' && district.source === 'boundaries')?.id;
      food.search(query, address, shared?.area === 'foodscape' ? shared.district : districtId, shared?.area === 'foodscape' ? shared.asOf : undefined);
    } else if (area === 'street-trees') {
      streetTrees.search(query, address);
    } else if (area === 'playgrounds') {
      playgrounds.search(query, address);
    } else if (area === 'after-hours') {
      afterHours.search(query, { address, date: shared?.area === 'after-hours' ? shared.date : undefined,
        time: shared?.area === 'after-hours' ? shared.time : undefined });
    } else if (area === 'building-records') {
      buildingRecords.search(query, { address, buildingId: shared?.area === 'building-records' ? shared.buildingId : undefined });
    } else if (area === 'stormwater') {
      stormwater.search(query, { address });
    } else if (area === 'step-free') {
      stepFree.search(query, address);
    } else if (area === 'neighborhood-data') {
      neighborhoodData.search(query, address);
    } else if (isSnapshotMapArea(area)) {
      snapshotMapTool.search(query, { area, address, previousBus: busContext,
        date: shared?.area === 'open-streets' || shared?.area === 'public-hearings' ? shared.date : undefined,
        noticeId: shared?.area === 'public-hearings' ? shared.noticeId : undefined });
    } else {
      neighborhood.search(query, address, filters);
    }
  }

  function exploreMobility(area: MobilityArea, location: MapLocation) {
    runCapability(mapInvocation(area, mobilityQuestion(area, location.label), location));
  }

  function exploreHousing(destination: HousingDestination, location: MapLocation) {
    if (typeof destination === 'object') {
      forgetSharedQuestion();
      questionAutocomplete.dismiss();
      search(destination.question, undefined, { location });
      return;
    }
    const draft = destination === 'permits' ? permitDraft : destination === 'overview' ? housingDraft : destination === 'rent' ? rentQuestionDraft : buildingQuestionDraft;
    runCapability(mapInvocation('building-records', draft.replace(addressSlot, location.label), location));
  }

  function showMapAt(area: 'boundaries' | 'neighborhood' | 'urban-heat' | 'stormwater', location: MapLocation) {
    const question = area === 'boundaries' ? `Which districts cover ${location.label}?`
      : area === 'urban-heat' ? `How does summer heat around ${location.label} compare with the rest of NYC?`
      : area === 'stormwater' ? stormwaterDraft.replace(addressSlot, location.label)
      : `What’s licensed or permitted near ${location.label}?`;
    runCapability(mapInvocation(area, question, location), area === 'neighborhood' ? { inherited: inheritNeighborhoodFilters(place, location) } : undefined);
  }

  function runCapability(invocation: CapabilityInvocation, filters?: NeighborhoodRequestFilters) {
    questionAutocomplete.dismiss();
    const area = capabilities[invocation.id].area;
    const draft = sharedView?.edit && sharedView.area === area ? sharedView : undefined;
    forgetSharedQuestion();
    if (draft) setSharedView({ ...draft, edit: undefined });
    executeCapability(invocation, {
      law: input => search(input),
      map: (area, input, address) => { void submitMapQuestion(input, area, address,
        draft?.area === 'neighborhood' ? sharedNeighborhoodFilters(draft) : filters, draft); },
      boardstat: input => searchBoardStat(input),
      budget: input => searchCommunityBudget(input),
    });
  }

  function prepareSnapshotQuestion(input: string) {
    cancelAddressLookup();
    addressAutocomplete.reset();
    setIntent(undefined);
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies();
    setSearchArea('laws');
    setQuestion(input);
  }

  function openCapitalTimeline(target: TimelineTarget, input: string) {
    prepareSnapshotQuestion(input);
    clearPlace();
    setSharedView(undefined);
    setSharedNotice(undefined);
    sharedFollowUp.current = undefined;
    setSearchArea('capital-timeline');
    snapshotMapTool.search(input, { area: 'capital-timeline', timelineTarget: target });
  }

  function openCapitalSpending(target: SpendingTarget, input: string) {
    prepareSnapshotQuestion(input);
    clearPlace();
    setSharedView(undefined);
    setSharedNotice(undefined);
    sharedFollowUp.current = undefined;
    setSearchArea('capital-spending');
    snapshotMapTool.search(input, { area: 'capital-spending', spendingTarget: target });
  }

  function openCityAward(target: AwardTarget, input: string) {
    prepareSnapshotQuestion(input);
    setSelectedArea(undefined);
    clearPlace();
    setSharedView(undefined);
    setSharedNotice(undefined);
    sharedFollowUp.current = undefined;
    setSearchArea('city-awards');
    snapshotMapTool.search(input, { area: 'city-awards', awardTarget: target });
  }

  function searchBoardStat(input: string, context?: BoardStatQueryContext) {
    prepareSnapshotQuestion(input);
    const districtId = place?.districts.find(district => district.layer === 'community' && district.source === 'boundaries')?.id;
    boardstat.search(input, context ?? { districtId });
  }

  function searchCommunityBudget(input: string, context?: CommunityBudgetContext) {
    const districtId = (boardstat.run?.outcome.kind === 'count' ? boardstat.run.parameters?.districtId : undefined)
      ?? (communityBudget.run?.outcome.kind === 'budget' ? communityBudget.run.parameters?.boardId : undefined)
      ?? place?.districts.find(district => district.layer === 'community' && district.source === 'boundaries')?.id;
    prepareSnapshotQuestion(input);
    communityBudget.search(input, context ?? { districtId });
  }

  function forgetSharedQuestion() {
    setSharedView(undefined);
    setSharedNotice(undefined);
    sharedFollowUp.current = undefined;
    if (isSharedQuestionHash(window.location.hash)) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }

  function restoreSharedQuestion(link: SharedQuestion) {
    setSharedView(link);
    sharedFollowUp.current = undefined;
    clearPlace();
    const input = link.question;
    if (link.edit) {
      prepareSnapshotQuestion(input);
      if (link.area !== 'laws' && link.area !== 'boardstat' && link.area !== 'community-budget') setSearchArea(link.area);
      setSharedNotice(link.area === 'laws' ? 'The shared link omitted private details. Edit the question to run your own search.'
        : link.area === 'foodscape' && link.sourceRecord?.language === 'es'
          ? 'El enlace no incluye la ubicación exacta. Sustituye [NYC address] por un lugar para hacer tu propia búsqueda.'
          : 'The shared link omitted the exact location. Replace [NYC address] with a location to run your own search.');
    } else {
      setSharedNotice(undefined);
      switch (link.area) {
        case 'laws': {
          if (link.place) remember(link.place, 'resolved');
          const id = search(input, undefined, isTenantTopic(input) && !link.detail ? { location: link.place } : undefined);
          if (link.detail && id !== undefined) sharedFollowUp.current = { id, detail: link.detail };
          break;
        }
        case 'boardstat':
          prepareSnapshotQuestion(input);
          boardstat.search(input, {}, { districtId: link.district, month: link.month });
          break;
        case 'community-budget':
          prepareSnapshotQuestion(input);
          communityBudget.search(input, {}, { boardId: link.district, fiscalYear: link.year });
          break;
        default:
          if (link.place) remember(link.place, 'resolved');
          searchLocalMap(input, link.area, link.place, link.area === 'neighborhood' ? sharedNeighborhoodFilters(link) : undefined, link);
      }
    }
  }

  async function submitMapQuestion(input: string, area: MapArea, address?: MapLocation, filters?: NeighborhoodRequestFilters, shared?: SharedQuestion) {
    if (area === 'bus-performance' || area === 'accountability' || area === 'council-bills' || area === 'city-contracts' || area === 'city-awards') {
      clearPlace();
      searchLocalMap(input, area);
      return;
    }
    if (area === 'building-records' && isContractTimelineQuestion(input)) {
      clearPlace();
      searchLocalMap(input, area, address);
      return;
    }
    if (area === 'alternate-parking') {
      const request = parseParkingQuestion(input, address);
      if (request.kind === 'unsupported' || request.kind === 'clarify' && request.missing === 'date'
        || request.kind === 'ready' && request.parameters.kind !== 'address') {
        searchLocalMap(input, area);
        return;
      }
    }
    if (area === 'neighborhood-data' && (isWorkforcePlacementQuestion(input) || isInternetPrivacyQuestion(input))) {
      searchLocalMap(input, area);
      return;
    }
    if (area === 'urban-heat' && isOutdoorWeatherQuestion(input)) {
      searchLocalMap(input, area);
      return;
    }
    if (area === 'stormwater' && parseStormwaterQuestion(input, {}).kind === 'unsupported') {
      searchLocalMap(input, area);
      return;
    }
    const currentDraft = question.trim() === input ? question : undefined;
    const draft = currentDraft ?? input;
    const selected = currentDraft ? addressAutocomplete.confirmedAddress : undefined;
    const confirmed = address ?? selected;
    const completed = findAddressSpan(draft, draft.length, true);
    const span = completed ?? (currentDraft ? addressAutocomplete.span : undefined) ?? findAddressSpan(draft, draft.length);
    if (confirmed || !span) {
      if (selected && !address) remember(selected, 'selected');
      if (!confirmed && !filters?.districtId && area !== 'bikestat' && area !== 'foodscape') clearPlace();
      searchLocalMap(input, area, confirmed, filters, shared);
      return;
    }
    addressAutocomplete.dismiss();
    cancelAddressLookup();
    clearPlace();
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies(area);
    const controller = new AbortController();
    addressLookup.current = controller;
    setResolvingAddress(true);
    let matches: AddressMatch[];
    try {
      const search = completed ? resolveAddresses : suggestAddresses;
      matches = await search(span.text, controller.signal);
    } catch {
      matches = []; // The existing map lookups still work if the optional index is unavailable.
    }
    if (controller.signal.aborted) return;
    addressLookup.current = undefined;
    setResolvingAddress(false);
    if ((matches.length > 1 || (!completed && matches.length > 0)) && currentDraft) {
      addressAutocomplete.showMatches(span, matches);
      return;
    }
    const resolved = matches.length === 1 && completed ? matches[0] : undefined;
    if (resolved) remember(resolved, 'resolved');
    searchLocalMap(input, area, resolved, filters, shared);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addressSlotStart >= 0) {
      searchInput.current?.focus();
      searchInput.current?.setSelectionRange(addressSlotStart, addressSlotStart + addressSlot.length);
      return;
    }
    if (buttonBusy || dictating || composingQuestion || resolvedSelection.kind === 'invalid') return;
    if (usesBundledSnapshots()) searchInput.current?.blur();
    settleToolPreview();
    questionAutocomplete.dismiss();
    const tracker = snapshotMapTool.run;
    if (tracker && (tracker.context.recordId || tracker.context.timelineTarget || tracker.context.spendingTarget || tracker.context.awardTarget)
      && tracker.question === question.trim()) {
      snapshotMapTool.search(tracker.question, tracker.context);
      return;
    }
    const active = buildingRecords.run;
    if (active?.context.permitRecord && active.question === question.trim()) {
      buildingRecords.search(active.question, active.context);
      return;
    }
    if (resolvedSelection.kind === 'ready') {
      runCapability(resolvedSelection.invocation, requestFilters(resolvedSelection.invocation));
      return;
    }
    cancelAddressLookup();
    addressAutocomplete.dismiss();
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies();
    const replyGuidance = composerGuidance(question, resolvedSelection, addressSpan);
    setIntent(resolvedSelection.kind === 'unmatched' && replyGuidance?.kind === 'address'
      ? { ...resolvedSelection, prompt: replyGuidance.text } : resolvedSelection);
  }

  function settleToolPreview() {
    window.clearTimeout(toolPreviewTimer.current);
    setTypingFromTool(undefined);
  }

  function waitForToolPreview(event: InputEvent, nextLength: number) {
    const singleKey = event.inputType === 'insertText' && Array.from(event.data ?? '').length === 1;
    const deletion = event.inputType?.startsWith('delete') && question.length - nextLength === 1;
    const replacement = event.inputType === 'insertReplacementText';
    if (selectedArea || (!singleKey && !deletion && !replacement)) {
      settleToolPreview();
      return;
    }
    window.clearTimeout(toolPreviewTimer.current);
    setTypingFromTool(waitingOnTool ? '' : proposedTool);
    toolPreviewTimer.current = window.setTimeout(settleToolPreview, 360);
  }

  function clearQuestion() {
    if (usesBundledSnapshots()) setSearchArea('neighborhood');
    resetQuestion(true);
  }

  function resetQuestion(focus: boolean) {
    settleToolPreview();
    forgetSharedQuestion();
    questionAutocomplete.reset();
    cancelAddressLookup();
    addressAutocomplete.reset();
    setQuestion('');
    setSelectedArea(undefined);
    setIntent(undefined);
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies();
    if (!focus) { searchInput.current?.blur(); return; }
    const input = searchInput.current;
    input?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (input && document.activeElement === input) input.form?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    });
  }

  function changePlace() {
    clearPlace();
    clearQuestion();
    if (run?.housing?.location || buildingRecords.run) {
      const previous = buildingRecords.run?.question;
      const draft = !previous || isHousingOverviewQuestion(previous) ? housingDraft
        : isPermitHistoryQuestion(previous) ? permitDraft : isRentStabilizationQuestion(previous) ? rentQuestionDraft : buildingQuestionDraft;
      setSearchArea('building-records');
      setQuestion(draft);
      requestAnimationFrame(() => {
        const start = draft.indexOf(addressSlot);
        if (searchInput.current?.value === draft) searchInput.current.setSelectionRange(start, start + addressSlot.length);
      });
    } else if (searchArea === 'laws') setSearchArea('boundaries');
  }

  function chooseSearchArea(next: SearchArea) {
    settleToolPreview();
    setSelectedArea(next);
    if (next === searchArea && !snapshotRun && !intent) return;
    forgetSharedQuestion();
    questionAutocomplete.reset();
    const submitted = question.trim();
    if (next === 'building-records' && run?.housing?.location && submitted === run.question) {
      exploreHousing('overview', run.housing.location);
      return;
    }
    const neighborhoodResult = neighborhood.run?.state === 'ready' && neighborhood.run.question === submitted ? neighborhood.run.result : undefined;
    const boundaryResult = boundaries.run?.state === 'ready' && boundaries.run.question === submitted ? boundaries.run.result : undefined;
    const heatLocation = urbanHeat.run?.state === 'ready' && urbanHeat.run.result.kind === 'heat'
      && urbanHeat.run.question === submitted ? place?.location : undefined;
    if (isMobilityArea(next)) {
      const previous = stepFree.run ?? snapshotMapTool.run;
      const result = previous?.outcome;
      if (previous?.question === submitted && result && (result.kind === 'stations' || result.kind === 'restrooms' || result.kind === 'public-seating')) {
        exploreMobility(next, result.request.location);
        return;
      }
    }
    const gardenResult = snapshotMapTool.run?.question === submitted && snapshotMapTool.run.outcome.kind === 'rain-gardens'
      ? snapshotMapTool.run.outcome : undefined;
    if (next === 'stormwater' && gardenResult) {
      showMapAt(next, gardenResult.request.location);
      return;
    }
    if (next === 'boundaries' && neighborhoodResult?.location) {
      showMapAt(next, neighborhoodResult.location);
      return;
    }
    if (next === 'neighborhood' && boundaryResult?.point) {
      showMapAt(next, { label: boundaryResult.title, point: boundaryResult.point });
      return;
    }
    if (next === 'urban-heat') {
      const location = neighborhoodResult?.location
        ?? (boundaryResult?.point ? { label: boundaryResult.title, point: boundaryResult.point } : undefined);
      if (location) { showMapAt(next, location); return; }
    }
    if ((next === 'boundaries' || next === 'neighborhood') && heatLocation) {
      showMapAt(next, heatLocation);
      return;
    }
    cancelAddressLookup();
    addressAutocomplete.dismiss();
    setSearchArea(next);
    setIntent(undefined);
    setRun(undefined);
    clearSnapshotReplies();
    clearMapReplies(next);
    if ([run?.question, neighborhood.run?.question, boundaries.run?.question, urbanHeat.run?.question, bikeStat.run?.question, food.run?.question,
      streetTrees.run?.question, playgrounds.run?.question, afterHours.run?.question, buildingRecords.run?.question, stormwater.run?.question,
      stepFree.run?.question, snapshotMapTool.run?.question, neighborhoodData.run?.question, snapshotRun?.question].includes(submitted)) {
      addressAutocomplete.reset();
      setQuestion('');
    }
  }

  const followUp = placeFollowUp(question);
  const addressSlotStart = question.indexOf(addressSlot);
  const addressSpan = busIntent || trackerIntent ? undefined
    : addressAutocomplete.span ?? findAddressSpan(question, question.length) ?? findAddressSpan(question, question.length, true);
  const incompatiblePlace = /\b(?:district|precinct|community board|cd|cb)\s*#?\s*\d+\b|\b\d{2}\.\d{3,}\s*,\s*-\d{2}\.\d{3,}\b/i.test(question)
    || hasOutsideNYCAddress(question);
  const heatAtSavedPlace = isOutdoorHeatQuestion(question) && /\b(?:my|this|that) (?:address|block)\b/i.test(question);
  const foodAtSavedPlace = wantsFoodSavedPlace(question, searchArea === 'foodscape');
  const treesAtSavedPlace = wantsStreetTreeSavedPlace(question, searchArea === 'street-trees');
  const playgroundsAtSavedPlace = wantsPlaygroundSavedPlace(question, searchArea === 'playgrounds');
  const wantsCurrentLocation = usesBundledSnapshots() && place?.origin === 'device'
    && /\b(?:near me|around me|nearby|my (?:current )?location|where i am)\b/i.test(question);
  const inheritedAddress = !addressSpan && !incompatiblePlace && (wantsCurrentLocation || followUp.reusePlace || followUp.bare && followUp.lastYear || heatAtSavedPlace
    || wantsHousingSavedPlace(question) || wantsBikeSavedPlace(question) || foodAtSavedPlace || treesAtSavedPlace || playgroundsAtSavedPlace)
    ? place?.location : undefined;
  const hasAddressFragment = Boolean(addressSpan) || addressSlotStart >= 0;
  const selection = useMemo(() => resolveComposerCapability(question, { selectedArea, hasAddressFragment, location: inheritedAddress }),
    [question, selectedArea, hasAddressFragment, inheritedAddress]);
  const bareArea = followUp.lastYear ? 'neighborhood' : searchArea === 'street-trees' || searchArea === 'playgrounds' || searchArea === 'after-hours' || searchArea === 'building-records' || searchArea === 'stormwater' || searchArea === 'step-free' || isSnapshotMapArea(searchArea) ? searchArea
    : place?.area ?? (searchArea !== 'laws' ? searchArea : 'boundaries');
  const barePlace = Boolean(inheritedAddress || followUp.lastYear && place?.neighborhoodDistrictId);
  const activeBusRun = snapshotMapTool.run;
  const activeBusQuery = activeBusRun?.parameters?.area === 'bus-performance' ? activeBusRun.parameters.query
    : activeBusRun?.context.previousBus;
  const busFollowUp = (!selectedArea || selectedArea === 'bus-performance') && activeBusQuery && isBusFollowUp(question);
  const busRouteReply = activeBusRun?.context.area === 'bus-performance' && activeBusRun.outcome.kind === 'clarify'
    && activeBusRun.outcome.missing === 'bus-route' && isBareBusRoute(question)
    ? `${activeBusRun.question.replace(/[?.!]+$/, '')} for ${question.trim()}` : undefined;
  const resolvedSelection: ComposerSelection = busRouteReply
    ? { kind: 'ready', invocation: mapInvocation('bus-performance', busRouteReply) }
    : busFollowUp
    ? { kind: 'ready', invocation: mapInvocation('bus-performance', question.trim()) }
    : followUp.bare
    ? barePlace ? { kind: 'ready', invocation: mapInvocation(bareArea, question, inheritedAddress) }
      : { kind: 'missing', invocation: mapInvocation(bareArea, question), prompt: capabilities[mapInvocation(bareArea, question).id].requiredFacts[0].prompt }
    : selection;
  const buildingTool = contractTimeline ? 'contract' : isPermitHistoryQuestion(question) ? 'permits'
    : isHousingOverviewQuestion(question) ? 'housing' : isRentStabilizationQuestion(question) ? 'rent' : 'building-records';
  const proposedTool = resolvedSelection.kind === 'ready' || resolvedSelection.kind === 'missing'
    ? resolvedSelection.invocation.id === 'building_records.hpd' ? buildingTool : resolvedSelection.invocation.id
    : resolvedSelection.kind === 'choose' ? resolvedSelection.choices.map(({ id }) => id).join(',') : '';
  const needsPreviewEvidence = !busFollowUp && !busRouteReply && !shouldPreviewTool(question, resolvedSelection, selectedArea);
  const waitingOnTool = needsPreviewEvidence
    || Boolean(proposedTool && !selectedArea && (composingQuestion || typingFromTool !== undefined && typingFromTool !== proposedTool));
  const currentSelection: ComposerSelection = waitingOnTool ? unmatchedQuestion : resolvedSelection;

  function requestFilters(invocation: CapabilityInvocation): NeighborhoodRequestFilters | undefined {
    if (invocation.id !== 'neighborhood.records') return;
    const year = followUp.lastYear ? lastCalendarYear() : undefined;
    const inherited = (followUp.reusePlace || followUp.bare) && !addressSpan && !incompatiblePlace ? inheritNeighborhoodFilters(place, inheritedAddress) : undefined;
    const districtId = followUp.bare && !inheritedAddress ? place?.neighborhoodDistrictId : undefined;
    return year || inherited || districtId ? { year, inherited, districtId } : undefined;
  }

  const sameQuestion = run?.question === question.trim();
  const isAfterHours = searchArea === 'after-hours';
  const isBuildingRecords = searchArea === 'building-records';
  const isStormwater = searchArea === 'stormwater';
  const isStepFree = searchArea === 'step-free';
  const selectedSnapshotMapTool = getSnapshotMapTool(searchArea);
  const isNeighborhood = aroundBlockTools.some(tool => tool.area === searchArea);
  const isBoundaries = searchArea === 'boundaries';
  const isUrbanHeat = searchArea === 'urban-heat';
  const isBikeStat = searchArea === 'bikestat';
  const isFood = searchArea === 'foodscape';
  const isStreetTrees = searchArea === 'street-trees';
  const isPlaygrounds = searchArea === 'playgrounds';
  const isMapSearch = searchArea !== 'laws';
  const mapRun = isBoundaries ? boundaries.run : isUrbanHeat ? urbanHeat.run : isBikeStat ? bikeStat.run : isFood ? food.run : neighborhood.run;
  const mapSnapshotRun = streetTrees.run ?? playgrounds.run ?? afterHours.run ?? buildingRecords.run ?? stormwater.run ?? stepFree.run ?? snapshotMapTool.run ?? neighborhoodData.run;
  const mapReply = mapSnapshotRun ?? mapRun;
  const mapLoading = mapSnapshotRun ? mapSnapshotRun.outcome.kind === 'loading' : mapRun?.state === 'loading';
  const hasReply = Boolean(intent || run || mapReply || snapshotRun);
  const canClearQuestion = Boolean(question.trim() && !resolvingAddress && !mapLoading
    && outcome?.kind !== 'pending' && snapshotRun?.outcome.kind !== 'loading');
  const snapshotPending = snapshotRun?.outcome.kind === 'loading' && snapshotRun.question === question.trim();
  const buttonBusy = resolvingAddress || snapshotPending || (isMapSearch ? mapLoading && mapReply?.question === question.trim()
    : sameQuestion && outcome?.kind === 'pending');
  const targetArea = currentSelection.kind === 'ready' || currentSelection.kind === 'missing'
    ? capabilities[currentSelection.invocation.id].area : !question.trim() ? searchArea : undefined;
  const suggestionArea = resolvedSelection.kind === 'ready' || resolvedSelection.kind === 'missing'
    ? capabilities[resolvedSelection.invocation.id].area : null;
  const questionAutocomplete = useQuestionAutocomplete(question, searchArea,
    addressAutocomplete.questionInputActive && !addressSpan && !buttonBusy, searchInput, suggestion => {
      settleToolPreview();
      cancelAddressLookup();
      setIntent(undefined);
      addressAutocomplete.reset();
      setSearchArea(suggestion.area === 'boardstat' || suggestion.area === 'community-budget' ? 'laws' : suggestion.area);
      setSelectedArea(suggestion.area === 'boardstat' || suggestion.area === 'community-budget' ? undefined : suggestion.area);
      setQuestion(suggestion.question);
    }, suggestionArea);
  const questionOptionsOpen = questionAutocomplete.options.length > 0;
  const composerAutocomplete = questionOptionsOpen ? {
    'aria-controls': questionAutocomplete.listId,
    'aria-activedescendant': questionAutocomplete.active < 0 ? undefined : questionAutocomplete.optionId(questionAutocomplete.active),
  } : addressAutocomplete.inputProps;
  const submitArea = targetArea && targetArea !== 'laws' && targetArea !== 'boardstat' && targetArea !== 'community-budget' ? targetArea : undefined;
  const snapshotComposer = submitArea === 'neighborhood-data'
    ? (internetPrivacy ? internetPrivacyComposer : neighborhoodDataComposer) : getSnapshotMapTool(submitArea)?.composer;
  const selectedComposer = searchArea === 'neighborhood-data' ? neighborhoodDataComposer : selectedSnapshotMapTool?.composer;
  const activeAroundBlockTool = aroundBlockTools.find(tool => tool.area === (submitArea ?? (question.trim() ? selectedArea : searchArea)));
  const autoAroundBlock = aroundBlockTools.some(tool => tool.area === targetArea);
  const buttonLabel = resolvingAddress ? 'Finding address…'
    : buildingRecords.run?.context.permitRecord && buildingRecords.run.question === question.trim()
      ? (buttonBusy ? 'Checking for changes…' : 'Check for changes')
    : snapshotComposer ? (buttonBusy ? snapshotComposer.pending : snapshotComposer.submit)
    : submitArea === 'boundaries' ? (buttonBusy ? 'Loading districts…' : 'Show districts')
    : submitArea === 'neighborhood' ? (buttonBusy ? 'Looking up records…' : 'Search nearby')
    : submitArea === 'stormwater' ? (buttonBusy ? 'Checking stormwater…' : 'Check stormwater map')
    : submitArea === 'step-free' ? (buttonBusy ? 'Checking station access…' : 'Find stations')
    : submitArea === 'building-records' && buildingTool === 'contract' ? (buttonBusy ? 'Checking contract…' : 'Check contract timeline')
    : submitArea === 'building-records' && buildingTool === 'permits' ? (buttonBusy ? 'Checking permits…' : 'Check permit history')
    : submitArea === 'building-records' && buildingTool === 'housing' ? (buttonBusy ? 'Checking housing…' : 'Check housing')
    : submitArea === 'building-records' ? (buildingTool === 'rent'
      ? (buttonBusy ? 'Checking rent stabilization…' : 'Check rent stabilization')
      : (buttonBusy ? 'Checking HPD records…' : 'Check building records'))
    : submitArea === 'after-hours' ? (buttonBusy ? 'Checking permits…' : 'Check permits')
    : submitArea === 'urban-heat' ? (buttonBusy ? 'Checking outdoor heat…' : 'Check outdoor heat')
    : submitArea === 'bikestat' ? (buttonBusy ? 'Checking BikeStat…' : 'Check BikeStat')
    : submitArea === 'foodscape' ? (buttonBusy ? 'Checking food sites…' : 'Find food sites')
    : submitArea === 'street-trees' ? (buttonBusy ? 'Checking street trees…' : 'Map street trees')
    : submitArea === 'playgrounds' ? (buttonBusy ? 'Checking playgrounds…' : 'Find playgrounds')
    : targetArea === 'boardstat' ? (buttonBusy ? 'Checking 311 data…' : 'Check 311 count')
    : targetArea === 'community-budget' ? (buttonBusy ? 'Checking budget…' : 'Check adopted budget')
    : currentSelection.kind === 'choose' ? 'Choose a tool'
      : currentSelection.kind === 'unmatched' ? 'Check question' : buttonBusy ? 'Searching…' : 'Search laws';
  const submittedDraft = sameQuestion || mapReply?.question === question.trim() || snapshotRun?.question === question.trim();
  const buildingToolLabel = submitArea === 'building-records' ? buttonLabel.replace(/^Check ([a-z])/, (_, letter: string) => letter.toUpperCase()) : undefined;
  const guidance = composingQuestion || submittedDraft || intent || buttonBusy || addressSlotStart >= 0 ? undefined
    : needsPreviewEvidence ? { kind: 'open' as const, text: 'Keep typing, or check the question as written.' }
    : waitingOnTool ? undefined : composerGuidance(question, currentSelection, addressSpan, buildingToolLabel);
  const activeMapExamples = searchArea !== 'laws' ? mapCapabilityExamples(searchArea) : [];
  const mapPlaceholder = selectedComposer ? selectedComposer.placeholder
    : isBoundaries ? 'Which City Council district covers this address?'
    : isUrbanHeat ? 'How hot does it get in Oakland Gardens, Queens?'
    : isBikeStat ? 'How many e-bike summonses were there near 360 Adams St in 2025?'
    : isFood ? 'Which food pantries near 360 Adams St serve on Saturdays?'
    : isPlaygrounds ? 'Which playgrounds with accessible restrooms are near this address?'
    : isStormwater ? 'Does the stormwater map show flooding around this address?'
    : isStepFree ? stationsDraft
    : isBuildingRecords ? 'Does my building have any open housing violations?'
    : isAfterHours ? 'Were there after-hours construction permits near 360 Adams St on November 28?'
    : isStreetTrees ? 'What street trees are near 360 Adams St, Brooklyn?'
    : 'What’s licensed near 375 Greenwich St, Manhattan?';
  const toolHelp = snapshotComposer?.help
    ?? (targetArea === 'community-budget' ? 'Enter a community board and a fiscal year to find its adopted budget.'
      : targetArea === 'boardstat' ? 'Enter a community district and a month to find its 311 request count.'
      : submitArea === 'bikestat' ? 'Enter an address, neighborhood, or community district and a month or year.'
      : submitArea === 'foodscape' ? 'Enter an address or community district. Add a weekday to check published hours.'
      : submitArea === 'street-trees' ? 'Enter an address to see street trees within 500 feet.'
      : submitArea === 'playgrounds' ? 'Enter a neighborhood or address. You can ask for wheelchair access, restrooms, or inclusive play.'
      : submitArea === 'stormwater' ? 'Enter an address to check modeled stormwater depth bands.'
      : submitArea === 'step-free' ? 'Enter an address. Add a subway line and direction to check step-free access.'
      : submitArea === 'building-records' && contractTimeline ? 'Search the verified HRA office lease by address, agency, vendor or FMS contract ID.'
      : submitArea === 'building-records' ? 'Enter an address for construction permits, HPD records, rent stabilization or the 375 Pearl St contract timeline.'
      : submitArea === 'after-hours' ? 'Enter an address and date to look up after-hours construction permits.'
      : submitArea === 'urban-heat' ? 'Enter a neighborhood name or address to compare historical outdoor heat.'
      : submitArea === 'boundaries' ? 'Search by district name, address, or coordinates.'
      : submitArea === 'neighborhood' ? 'Enter an address to find nearby business and dining licenses and other available records.'
      : targetArea === 'laws' ? 'Ask about a NYC law or enter a citation.'
      : 'Ask what you’d like to find in NYC, or pick a tool above.');
  const mobileApp = usesBundledSnapshots();
  useEffect(() => {
    const field = searchInput.current;
    if (!mobileApp || !field) return;
    // A software return can arrive as a WebKit editing event with no keydown.
    // Read the committed text after that edit, including keyboards that report an empty inputType.
    function onEdit(event: Event) {
      const edit = event as InputEvent;
      if (!field || allowKeyboardLineBreak.current || edit.inputType?.startsWith('insertFrom') || !field.value.endsWith('\n')) return;
      const draft = field.value.replace(/\n+$/, '');
      if (!draft.trim()) return;
      const form = field.form;
      requestAnimationFrame(() => {
        setQuestion(draft);
        setComposingQuestion(false);
        field.blur();
        requestAnimationFrame(() => form?.requestSubmit());
      });
    }
    field.addEventListener('input', onEdit, true);
    return () => field.removeEventListener('input', onEdit, true);
  }, [mobileApp]);
  const mobileTool = selectedArea && Object.values(capabilities).find(tool => tool.area === selectedArea);
  const phoneSuggestion = mobileTool
    ? mobileTool.templates[0].invocation.parameters.question
    : place?.origin === 'device' ? 'Which playgrounds are near me?' : 'How warm does my landlord have to keep my apartment in winter?';
  const questionPlaceholder = mobileApp ? phoneSuggestion
    : !selectedArea && !hasReply && !place && searchArea === 'neighborhood' ? 'Ask a question about NYC or enter an address…'
    : isMapSearch ? mapPlaceholder : 'How warm does my apartment have to be?';
  function fillPhoneDraft(value: string) {
    cancelAddressLookup();
    addressAutocomplete.reset();
    questionAutocomplete.reset();
    setIntent(undefined);
    settleToolPreview();
    setQuestion(value);
  }
  function pickPhoneTool(id: CapabilityId) {
    const tool = capabilities[id];
    if (tool.area === 'boardstat' || tool.area === 'community-budget') {
      resetQuestion(false);
      setSearchArea('laws');
      setQuestion(tool.templates[0].invocation.parameters.question);
    } else {
      chooseSearchArea(tool.area);
    }
    searchInput.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  return (
    <>
      <a className="skip-link" href="#main">Skip to search</a>
      {!mobileApp && <SiteHeader>
        <button type="button" className="nav-text watch-nav" aria-label="My watchlist" title="My watchlist" aria-haspopup="dialog"
          onClick={() => setWatchlistOpen(true)}><Bookmark size={18} aria-hidden="true" /><span>Watchlist</span></button>
        <button type="button" className="nav-text" aria-label="About and coverage" onClick={() => dialog.current?.showModal()}><CircleHelp size={17} aria-hidden="true" /><span>About</span></button>
      </SiteHeader>}
      {watchlistOpen && <WatchlistDialog onClose={() => setWatchlistOpen(false)} onOpen={(entry, address) => {
        forgetSharedQuestion();
        clearPlace();
        questionAutocomplete.reset();
        const input = (entry.source === 'dob' ? permitDraft : buildingQuestionDraft).replace(addressSlot, address.label);
        prepareSnapshotQuestion(input);
        setSearchArea('building-records');
        buildingRecords.search(input, entry.source === 'dob' ? { address, permitBin: entry.bin } : { address, buildingId: entry.hpdId });
      }} />}
      <main id="main">
        <section className={hasReply ? 'hero home-hero chat-open' : 'hero home-hero'} aria-labelledby="hero-title">
          <div className="container home-hero-inner">
            <div className="hero-intro">
              {mobileApp ? <div className="ios-ask-heading">
                <h1 id="hero-title"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span>AskNowNYC</h1>
                <button type="button" className="icon-button" aria-label="My watchlist" aria-haspopup="dialog"
                  onClick={() => setWatchlistOpen(true)}><Bookmark size={20} aria-hidden="true" /></button></div>
                : <h1 id="hero-title">Ask about <span>NYC</span></h1>}
              <p className="hero-description">Explore your block, city services, and the laws that shape them.</p>
            </div>
            <div className="composer">
              {sharedNotice && <p className="shared-notice" role="status"
                lang={sharedView?.area === 'foodscape' ? sharedView.sourceRecord?.language : undefined}>{sharedNotice}</p>}
              {sharedView?.area === 'foodscape' && sharedView.sourceRecord && <FoodSourceDetails record={sharedView.sourceRecord} recipient
                currentVersion={food.run?.state === 'ready' ? food.run.result.directory.version : undefined} />}
              <form className="query" onSubmit={submit} aria-label={currentSelection.kind === 'unmatched' || currentSelection.kind === 'choose' ? 'Ask about NYC'
                : snapshotComposer ? snapshotComposer.label
                : targetArea === 'laws' ? 'Search New York City law'
                : targetArea === 'community-budget' ? 'Search community board budgets'
                : targetArea === 'boardstat' ? 'Search district 311 counts'
                : targetArea === 'bikestat' ? 'Search BikeStat summonses'
                : targetArea === 'foodscape' ? 'Search food help'
                : targetArea === 'street-trees' ? 'Search street trees'
                : targetArea === 'playgrounds' ? 'Search NYC playgrounds'
                : activeAroundBlockTool?.area === 'stormwater' ? 'Search NYC stormwater flooding'
                : activeAroundBlockTool?.area === 'step-free' ? 'Search for step-free stations'
                : activeAroundBlockTool?.area === 'building-records' ? 'Check permit history, HPD records and rent stabilization'
                : targetArea === 'after-hours' ? 'Search after-hours construction'
                : targetArea === 'urban-heat' || isUrbanHeat ? 'Search neighborhood outdoor heat'
                : isBoundaries ? 'Search NYC district maps' : isNeighborhood ? 'Search neighborhood public records' : 'Search New York City law'}>
                {!mobileApp && <div className="query-area" role="group" aria-label="What to search">
                  <button type="button" aria-pressed={autoAroundBlock || (!question.trim() && isNeighborhood)}
                    onClick={() => chooseSearchArea('neighborhood')}><MapPin aria-hidden="true" /><span>Around your block</span></button>
                  <button type="button" aria-pressed={targetArea === 'laws'} onClick={() => chooseSearchArea('laws')}><BookOpen aria-hidden="true" /><span>NYC laws</span></button>
                  <button type="button" aria-pressed={targetArea === 'boundaries'} onClick={() => chooseSearchArea('boundaries')}><Map aria-hidden="true" /><span>District maps</span></button>
                  <button type="button" aria-pressed={targetArea === 'urban-heat'} onClick={() => chooseSearchArea('urban-heat')}><ThermometerSun aria-hidden="true" /><span>Outdoor heat</span></button>
                  <button type="button" aria-pressed={targetArea === 'bikestat'} onClick={() => chooseSearchArea('bikestat')}><Bike aria-hidden="true" /><span>BikeStat</span></button>
                  <button type="button" aria-pressed={targetArea === 'foodscape'} onClick={() => chooseSearchArea('foodscape')}><Utensils aria-hidden="true" /><span>Find food</span></button>
                  <button type="button" aria-pressed={targetArea === 'street-trees'} onClick={() => chooseSearchArea('street-trees')}><Trees aria-hidden="true" /><span>Street trees</span></button>
                  <button type="button" aria-pressed={targetArea === 'playgrounds'} onClick={() => chooseSearchArea('playgrounds')}><ToyBrick aria-hidden="true" /><span>Playgrounds</span></button>
                </div>}
                {mobileApp && mobileTool && <p className="phone-selected-tool">{mobileTool.area === 'laws' ? 'NYC laws' : mobileTool.label}</p>}
                <label className="question-label" htmlFor="question">Your question</label>
                <div className="question-field">
                  <span className="question-measure" aria-hidden="true">{question || questionPlaceholder}{'\u200b'}</span>
                  <textarea {...addressAutocomplete.inputProps} aria-haspopup={mobileApp ? undefined : 'listbox'} aria-controls={composerAutocomplete['aria-controls']}
                    aria-describedby={addressSlotStart >= 0 ? 'address-slot-help' : undefined}
                    onCompositionStart={() => {
                      addressAutocomplete.inputProps.onCompositionStart();
                      setComposingQuestion(true);
                    }} onCompositionEnd={event => {
                      addressAutocomplete.inputProps.onCompositionEnd(event);
                      setComposingQuestion(false);
                      settleToolPreview();
                    }}
                    aria-activedescendant={composerAutocomplete['aria-activedescendant']} id="question" ref={searchInput} value={question} onChange={event => {
                    const edit = event.nativeEvent as InputEvent;
                    waitForToolPreview(edit, event.currentTarget.value.length);
                    cancelAddressLookup();
                    setIntent(undefined);
                    setQuestion(event.target.value);
                    questionAutocomplete.reset();
                    addressAutocomplete.onEdit(event.currentTarget);
                  }} enterKeyHint={mobileApp ? 'send' : undefined} onKeyUp={() => { allowKeyboardLineBreak.current = false; }} maxLength={500} rows={2} autoComplete="off" spellCheck={false} translate="no" readOnly={dictating} placeholder={questionPlaceholder} onKeyDown={(event) => {
                    allowKeyboardLineBreak.current = event.key === 'Enter' && event.shiftKey;
                    if (addressAutocomplete.onKeyDown(event) || questionAutocomplete.onKeyDown(event)) return;
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }} />
                  {canClearQuestion && <button type="button" className="icon-button clear-question" aria-label="Clear question" title="Start a new question"
                    data-phone-clear={mobileApp || undefined} onBlur={mobileApp ? event => addressAutocomplete.leaveAutocomplete(event.relatedTarget) : undefined}
                    onClick={clearQuestion}><X size={19} aria-hidden="true" /></button>}
                </div>
                <AddressSuggestions autocomplete={addressAutocomplete} />
                <ComposerSuggestionList label={questionAutocomplete.label} listId={questionAutocomplete.listId} optionId={questionAutocomplete.optionId}
                  active={questionAutocomplete.active} choose={questionAutocomplete.choose} onLeave={addressAutocomplete.leaveAutocomplete}
                  announcement={`${questionAutocomplete.options.length} question suggestions.`}
                  options={questionAutocomplete.options.map(({ question, label }) => ({ key: question, content: <>
                    <MessageSquareText size={18} aria-hidden="true" /><strong>{label ?? question}</strong>
                  </> }))} />
                {mobileApp && <PhoneComposerInputs question={question} suggestion={phoneSuggestion} hasPlace={place?.origin === 'device'}
                  onDraft={fillPhoneDraft} onLocation={value => remember(value, 'device')} onRecording={setDictating} />}
                <div className="query-tools">
                  <details className="search-help"
                    onBlur={event => {
                      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Escape') event.currentTarget.open = false;
                    }}>
                    <summary aria-label="Search help and privacy" title="Search help and privacy"><Info size={19} aria-hidden="true" /></summary>
                    <div className="search-help-panel">
                      <p>{toolHelp}</p>
                      <p>Search runs in your browser. Your questions and addresses stay on this device.</p>
                    </div>
                  </details>
                  {addressSlotStart >= 0 && <p id="address-slot-help" className="address-slot-help">Replace [NYC address] with the street address you want to look up.</p>}
                  <ComposerGuidance draft={question} guidance={guidance} />
                  <button type="submit" className="search-button" disabled={!question.trim() || buttonBusy || dictating} onMouseDown={event => {
                    // Keep the in-flow suggestions from moving this button before the click lands.
                    if (questionOptionsOpen || addressAutocomplete.addresses.length || addressAutocomplete.state === 'loading' || addressAutocomplete.state === 'error') event.preventDefault();
                  }}>{buttonBusy ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : mobileApp ? <ArrowUp size={18} aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}{mobileApp ? (buttonBusy ? 'Looking up…' : 'Ask') : buttonLabel}</button>
                </div>
                {!mobileApp && (isNeighborhood || autoAroundBlock) && <ToolDirectory hasReply={hasReply} active={activeAroundBlockTool?.area}
                  onChoose={area => {
                    chooseSearchArea(area);
                    if (!hasReply) searchInput.current?.focus();
                  }} />}
              </form>
              {place && <PlaceContextBar place={place} onClear={() => { clearPlace(); clearQuestion(); }} onChange={changePlace} />}
              {intent ? <section className="conversation-reply" aria-label="One more detail">
                <h2>One more detail</h2>
                {intent.kind === 'choose'
                  ? <p ref={choicePrompt} tabIndex={-1}>{intent.prompt}</p>
                  : <p role="status">{intent.prompt}</p>}
                {intent.kind === 'unmatched' && intent.source && <p><a href={intent.source.url} target="_blank" rel="noreferrer">{intent.source.label}</a></p>}
                {intent.kind === 'choose' ? <div className="neighborhood-examples">{intent.choices.map(choice =>
                  <button key={choice.id} type="button" onClick={() => runCapability(choice, requestFilters(choice))}>{capabilities[choice.id].label}</button>)}</div>
                  : <button type="button" className="text-button" onClick={() => {
                    if (intent.kind === 'missing') setSearchArea(capabilities[intent.invocation.id].area);
                    searchInput.current?.focus();
                    if (intent.kind === 'missing') searchInput.current?.select();
                  }}>{intent.kind === 'missing' ? 'Enter a place' : 'Edit question'}</button>}
              </section>
              : neighborhoodData.run ? <NeighborhoodDataReply key={neighborhoodData.run.id} outcome={neighborhoodData.run.outcome}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onChooseSchool={value => searchLocalMap(value, 'neighborhood-data')}
                onRetry={() => { if (neighborhoodData.run) neighborhoodData.search(neighborhoodData.run.question, neighborhoodData.run.context); }} />
              : communityBudget.run ? <CommunityBudgetReply key={communityBudget.run.id} question={communityBudget.run.question} editedQuestion={question}
                outcome={communityBudget.run.outcome} parameters={communityBudget.run.parameters} onNewQuestion={clearQuestion}
                onRetry={() => { if (communityBudget.run) communityBudget.search(communityBudget.run.question, communityBudget.run.context, communityBudget.run.parameters); }}
                onClarify={detail => {
                  if (communityBudget.run?.outcome.kind !== 'clarify') return;
                  const { context, question, outcome } = communityBudget.run;
                  searchCommunityBudget(question, { ...context, detail: { ...context.detail, [outcome.missing]: detail } });
                }} />
              : boardstat.run ? <BoardStatReply key={boardstat.run.id} question={boardstat.run.question} editedQuestion={question}
                outcome={boardstat.run.outcome} parameters={boardstat.run.parameters} onNewQuestion={clearQuestion}
                onRetry={() => { if (boardstat.run) boardstat.search(boardstat.run.question, boardstat.run.context, boardstat.run.parameters); }}
                onClarify={detail => {
                  if (boardstat.run?.outcome.kind !== 'clarify') return;
                  const { context, question, outcome } = boardstat.run;
                  searchBoardStat(question, { ...context, detail: { ...context.detail, [outcome.missing]: detail } });
                }} />
              : boundaries.run ? <BoundaryResults key={boundaries.run.id} run={boundaries.run} onNewQuestion={clearQuestion}
                initialView={sharedView?.area === 'boundaries' ? sharedView : undefined}
                onSelect={input => runCapability(mapInvocation('boundaries', input))} onRetry={boundaries.retry} onNearbyRecords={location => showMapAt('neighborhood', location)} />
              : neighborhood.run ? <NeighborhoodResults key={neighborhood.run.id} run={neighborhood.run} onNewQuestion={clearQuestion}
                initialView={sharedView?.area === 'neighborhood' ? sharedView : undefined}
                onSelect={input => runCapability(mapInvocation('neighborhood', input), placeFollowUp(input).lastYear ? { year: lastCalendarYear() } : undefined)}
                onRetry={neighborhood.retry} onDistrictMap={location => showMapAt('boundaries', location)} onFilter={rememberCategory} />
              : urbanHeat.run ? <UrbanHeatReply key={urbanHeat.run.id} run={urbanHeat.run} editedQuestion={question}
                onNewQuestion={clearQuestion} onRetry={urbanHeat.retry}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }} />
              : bikeStat.run ? <BikeStatReply key={bikeStat.run.id} run={bikeStat.run} editedQuestion={question}
                initialVehicle={sharedView?.area === 'bikestat' ? sharedView.vehicle : undefined}
                onNewQuestion={clearQuestion} onRetry={bikeStat.retry} onClarify={bikeStat.clarify} />
              : food.run ? <FoodReply key={food.run.id} run={food.run} question={question} onNewQuestion={clearQuestion}
                onRetry={food.retry} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }} />
              : streetTrees.run ? <StreetTreeReply key={streetTrees.run.id} question={streetTrees.run.question} editedQuestion={question}
                outcome={streetTrees.run.outcome} onNewQuestion={clearQuestion}
                onRetry={() => { if (streetTrees.run) streetTrees.search(streetTrees.run.question, streetTrees.run.context); }}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }} />
              : playgrounds.run ? <PlaygroundReply key={playgrounds.run.id} question={playgrounds.run.question} editedQuestion={question}
                initialView={sharedView?.area === 'playgrounds' ? sharedView : undefined}
                outcome={playgrounds.run.outcome} onNewQuestion={clearQuestion}
                onRetry={() => { if (playgrounds.run) playgrounds.search(playgrounds.run.question, playgrounds.run.context); }}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }} />
              : afterHours.run ? <AfterHoursReply key={afterHours.run.id} question={afterHours.run.question} outcome={afterHours.run.outcome}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onRetry={() => { if (afterHours.run) afterHours.search(afterHours.run.question, afterHours.run.context); }}
                onClarify={(fact, detail) => {
                  if (afterHours.run) afterHours.search(afterHours.run.question, { ...afterHours.run.context, [fact]: detail });
                }} />
              : buildingRecords.run ? <BuildingRecordsReply key={buildingRecords.run.id} outcome={buildingRecords.run.outcome}
                onManage={() => setWatchlistOpen(true)}
                contractLookup={isContractTimelineQuestion(buildingRecords.run.question)}
                rentLookup={isRentStabilizationQuestion(buildingRecords.run.question)}
                permitLookup={isPermitHistoryQuestion(buildingRecords.run.question)}
                onChoosePermit={permitBin => {
                  if (buildingRecords.run) buildingRecords.search(buildingRecords.run.question, { ...buildingRecords.run.context, permitBin });
                }}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onRetry={() => { if (buildingRecords.run) buildingRecords.search(buildingRecords.run.question, buildingRecords.run.context); }}
                onExplore={exploreHousing}
                onChoose={buildingId => {
                  if (buildingRecords.run) buildingRecords.search(buildingRecords.run.question, { ...buildingRecords.run.context, buildingId });
                }} />
              : stormwater.run ? <StormwaterReply key={stormwater.run.id} outcome={stormwater.run.outcome}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onRetry={() => { if (stormwater.run) stormwater.search(stormwater.run.question, stormwater.run.context); }} />
              : stepFree.run ? <StepFreeReply onExplore={exploreMobility} key={stepFree.run.id} outcome={stepFree.run.outcome}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onRetry={() => { if (stepFree.run) stepFree.search(stepFree.run.question, stepFree.run.context, stepFree.run.parameters); }}
                onDirection={direction => {
                  const active = stepFree.run;
                  if (!active?.parameters) return;
                  stepFree.search(active.question, active.parameters.location, { ...active.parameters, direction });
                }} />
              : snapshotMapTool.run ? <SnapshotMapToolReply onExplore={exploreMobility} key={snapshotMapTool.run.id} run={snapshotMapTool.run}
                onNewQuestion={clearQuestion} onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onRetry={() => { if (snapshotMapTool.run) snapshotMapTool.search(snapshotMapTool.run.question, snapshotMapTool.run.context); }}
                onStormwater={location => showMapAt('stormwater', location)}
                onBusRefine={input => runCapability(mapInvocation('bus-performance', input))}
                onCapitalRefine={input => runCapability(mapInvocation('capital-funding', input))}
                onTimelinePick={target => {
                  forgetSharedQuestion();
                  openCapitalTimeline(target, 'Show the capital funding timeline for this record.');
                }}
                onSpendingHandoff={planningId => {
                  forgetSharedQuestion();
                  openCapitalSpending({ kind: 'planning', id: planningId }, 'Show reported capital spending for this project.');
                }}
                onSpendingPick={key => {
                  forgetSharedQuestion();
                  const input = snapshotMapTool.run?.question ?? question;
                  openCapitalSpending({ kind: 'record', key }, input);
                }}
                onCapitalPick={(capitalKey, year) => {
                  forgetSharedQuestion();
                  const input = `Show this FY${year} City capital funding record.`;
                  prepareSnapshotQuestion(input);
                  clearPlace();
                  setSearchArea('capital-funding');
                  snapshotMapTool.search(input, { area: 'capital-funding', capitalKey });
                }}
                onContractPick={noticeId => {
                  forgetSharedQuestion();
                  const input = `Show City Record solicitation notice ${noticeId}.`;
                  prepareSnapshotQuestion(input);
                  setSearchArea('city-contracts');
                  snapshotMapTool.search(input, { area: 'city-contracts', noticeId });
                }}
                onAwardPick={target => {
                  forgetSharedQuestion();
                  openCityAward(target, target.kind === 'bid' ? 'Show published awards for this City bid.' : 'Show this City Record award notice.');
                }}
                onBillPick={bill => {
                  forgetSharedQuestion();
                  prepareSnapshotQuestion(bill.file);
                  setSearchArea('council-bills');
                  snapshotMapTool.search(bill.file, { area: 'council-bills', billId: bill.id });
                }}
                onReadBillLaw={() => runCapability(lawInvocation('law.search', 'NYC Administrative Code § 23-314'))}
                onDate={date => { if (snapshotMapTool.run && (snapshotMapTool.run.context.area === 'open-streets'
                  || snapshotMapTool.run.context.area === 'public-hearings' || snapshotMapTool.run.context.area === 'alternate-parking')) {
                  snapshotMapTool.search(snapshotMapTool.run.question, { ...snapshotMapTool.run.context, date });
                } }} />
              : isMapSearch && mobileApp && (!selectedArea || question.trim()) ? null
              : isMapSearch ? <div className="neighborhood-examples" role="group" aria-label={selectedComposer ? selectedComposer.examplesLabel : isBoundaries ? 'Suggested district maps' : isUrbanHeat ? 'Suggested outdoor heat question' : isBikeStat ? 'Suggested BikeStat question' : isFood ? 'Suggested food help question' : isStreetTrees ? 'Suggested street tree question' : isPlaygrounds ? 'Suggested playground question' : isAfterHours ? 'Suggested permit question' : isBuildingRecords ? 'Suggested building records question' : isStormwater ? 'Suggested stormwater question' : isStepFree ? 'Suggested step-free station questions' : 'Suggested locations'}>
                {activeMapExamples.map(example => <button key={example.invocation.parameters.question} type="button" onClick={() => runCapability(example.invocation)}><MapPin size={14} aria-hidden="true" />{example.label}</button>)}
              </div>
              : run && outcome ? <ConversationReply key={run.id} run={run} outcome={outcome}
                editedQuestion={question} onNewQuestion={canClearQuestion ? clearQuestion : undefined}
                onExploreHousing={exploreHousing}
                onRetry={() => search(run.question, run.continuation, run.housing)}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onClarify={detail => {
                  if (outcome.kind !== 'clarify') return;
                  const continuation = outcome.condition
                    ? { question: run.question, option: outcome.condition, detail, bound: outcome.bound } : undefined;
                  search(`${run.question}\n${detail}`, continuation);
                }}
              /> : <p className="citation-hint">Know the citation? Try <button type="button" onClick={() => runCapability(lawInvocation('law.search', '§ 27-2029'))}>§ 27-2029</button></p>}
            </div>
          </div>
        </section>
        <div className={hasReply ? 'container content-layout chat-end' : 'container content-layout'}>
          {mobileApp ? <PhoneToolDirectory choose={pickPhoneTool} />
            : <ExampleQuestions onSelect={runCapability} />}
          <aside className="corpus-summary" aria-labelledby="corpus-title">
            <Building2 size={22} aria-hidden="true" />
            <div><h2 id="corpus-title">Legal collection</h2>
              <p>{metadata.sectionCount.toLocaleString()} selected sections · Snapshot {metadata.versionDate}</p>
            </div>
            <button type="button" id="coverage-toggle" className="text-button coverage-toggle" aria-expanded={coverageOpen} aria-controls="coverage-details" onClick={() => setCoverageOpen(open => !open)}>
              Sources &amp; coverage<ChevronDown size={16} aria-hidden="true" />
            </button>
            <div id="coverage-details" className="coverage-details" role="region" aria-labelledby="coverage-toggle" hidden={!coverageOpen}>
              <CoverageDetails metadata={metadata} base={import.meta.env.BASE_URL} />
            </div>
          </aside>
        </div>
      </main>
      {mobileApp ? <footer className="ios-resources"><a href={performancePagePath()}>Search Performance</a>
        <button onClick={() => dialog.current?.showModal()}>Privacy &amp; credits</button></footer> : <footer className="footer"><div className="container footer-inner"><p>AskNowNYC is an independent experimental prototype, unaffiliated with BetaNYC or the City of New York. It does not provide legal advice.</p><button type="button" className="text-button" onClick={() => dialog.current?.showModal()}>Privacy &amp; credits</button></div></footer>}
      <dialog ref={dialog} aria-labelledby={dialogHeading} className="about-dialog" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className="dialog-content">
          <div className="dialog-top"><h2 id={dialogHeading}>About AskNowNYC</h2><button type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label="Close about"><X size={21} aria-hidden="true" /></button></div>
          <AboutDetails metadata={metadata} base={import.meta.env.BASE_URL} benchmarkHref={`${performancePagePath()}#questions`} />
        </div>
      </dialog>
    </>
  );
}
