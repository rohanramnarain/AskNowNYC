import { BookOpen, Building2, ChevronDown, CircleHelp, LoaderCircle, LockKeyhole, Map, MapPin, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ConversationReply, type Answer, type SearchRun } from './ConversationReply';
import { ExampleQuestions } from './ExampleQuestions';
import { findAddressSpan } from './addresses/address-span';
import { AddressSuggestions } from './addresses/AddressSuggestions';
import { resolveAddresses, suggestAddresses } from './addresses/client';
import type { AddressMatch, MapLocation } from './addresses/types';
import { useAddressAutocomplete } from './addresses/useAddressAutocomplete';
import { answerScope } from './ai/answer-plan';
import { resolveConditionDetail, resolveVerifiedFact } from './ai/condition-resolution';
import { conditionMatchesSource, type ConditionOption } from './ai/conditional-evidence';
import { claimMatchesSources, type GroundedClaim } from './ai/grounding';
import { findLawLocation, lawLocationMatchesSources } from './ai/law-location';
import { reviewedRule } from './ai/reviewed-rules';
import { applySourceFollowUp, findSourceFollowUp, followUpEvidence, matchesSourceFollowUp } from './ai/source-follow-up';
import { statutoryAnswer, statutoryTopic } from './ai/statutory-answers';
import { sourceExcerptMatches } from './ai/source-answer';
import { useLocalModel } from './ai/useLocalModel';
import { isCitationLookup, readMode, rememberMode, type SearchMode } from './ai/search-mode';
import { ModePicker } from './ai/SearchControls';
import cornerPrint from './assets/corner-print.webp';
import { BoundaryResults } from './boundaries/BoundaryResults';
import { boundaryExamples, isBoundaryQuestion } from './boundaries/lookup';
import { useBoundaryLookup } from './boundaries/useBoundaryLookup';
import { isNeighborhoodQuestion, neighborhoodExamples } from './neighborhood/lookup';
import { NeighborhoodResults } from './neighborhood/NeighborhoodResults';
import { useNeighborhoodLookup } from './neighborhood/useNeighborhoodLookup';
import type { CorpusMetadata, SearchEvent, SearchRequest } from './search/types';
import { SiteHeader } from './SiteHeader';

type ConditionContinuation = { option: ConditionOption; detail: string; bound?: { question: string; sourceIds: string[] } };
type MapArea = 'neighborhood' | 'boundaries';
type SearchArea = 'laws' | MapArea;

function CoverageDetails({ metadata }: { metadata?: CorpusMetadata }) {
  return (
    <>
      <p>The prototype covers selected portions of the NYC Charter, Administrative Code, and Rules of the City of New York, including housing, parks, sanitation, traffic, noise, city government, and business. The collection is a snapshot and may omit laws, amendments, definitions, or exceptions relevant to a particular question.</p>
      {metadata && <p>{metadata.sectionCount.toLocaleString()} sections with full text across {metadata.passageCount.toLocaleString()} passages. Snapshot dated {metadata.versionDate}. Index version <code>{metadata.version}</code>.</p>}
      {metadata?.catalogCount ? <p>The separate citation catalog links to {metadata.catalogCount.toLocaleString()} sections and headings at the publisher, including entries outside the full-text selection.</p> : null}
      {metadata && <ul className="corpus-list">{metadata.corpora.map((corpus) => <li key={corpus.id}>
        <strong>{corpus.name}</strong> · {corpus.selectedSections.toLocaleString()}{corpus.eligibleSections === undefined ? '' : ` of ${corpus.eligibleSections.toLocaleString()}`} sections with full text. {corpus.currentThrough.replace(/,$/, '.')}
      </li>)}</ul>}
      <p>Source data by <a href="https://github.com/BetaNYC/nyc-charter-laws-rules" target="_blank" rel="noreferrer">BetaNYC</a>, based on the city’s law publications from <a href="https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview" target="_blank" rel="noreferrer">American Legal Publishing</a>.</p>
      <p>BetaNYC converted the publisher’s XML and derived citations from headings. AskNowNYC independently selected and split these sections for search. Answer tests cover a sample of questions. For a decision, verify the cited law and check for changes since the snapshot.</p>
      <p><a href={`${import.meta.env.BASE_URL}data/BETANYC-DATA-SOURCES.json`} target="_blank" rel="noreferrer">Upstream provenance and data-use notices</a> · <a href={`${import.meta.env.BASE_URL}data/BETANYC-LICENSE.txt`} target="_blank" rel="noreferrer">Upstream software license</a></p>
    </>
  );
}

export function App() {
  const [question, setQuestion] = useState('');
  const [metadata, setMetadata] = useState<CorpusMetadata>();
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [run, setRun] = useState<SearchRun & { continuation?: ConditionContinuation }>();
  const [searchArea, setSearchArea] = useState<SearchArea>('laws');
  const neighborhood = useNeighborhoodLookup();
  const boundaries = useBoundaryLookup();
  const [mode, setMode] = useState<SearchMode>(readMode);
  const [keepModelReady, setKeepModelReady] = useState(false);
  const answerAllowed = !run?.disposition || run.disposition.kind === 'answer';
  const [answer, setAnswer] = useState<Answer>();
  const scope = useMemo(() => run?.phase === 'done' && !run.lookup
    ? answerScope(run.question, [...run.hits.map(hit => hit.passage), ...(run.related ?? [])]) : undefined, [run]);
  const reviewed = useMemo(() => run && scope?.kind === 'passages'
    ? reviewedRule(run.question, scope.passages) : undefined, [run, scope]);
  const reviewedCondition = reviewed?.status === 'clarify' && run?.disposition?.kind === 'clarify'
    && run.disposition.question === reviewed.condition.question ? reviewed.condition : undefined;
  const sourceFollowUp = useMemo(() => run?.disposition?.kind === 'clarify' && scope?.kind === 'passages'
    ? findSourceFollowUp(run.question, scope.passages) : undefined, [run, scope]);
  const sourceCondition = sourceFollowUp?.option.question === (run?.disposition?.kind === 'clarify' ? run.disposition.question : undefined)
    ? sourceFollowUp?.option : undefined;
  const passages = mode === 'ai' && scope?.kind === 'passages' ? scope.passages : undefined;
  const continuation = run?.continuation;
  const bound = continuation?.bound;
  const completedFollowUp = bound && passages && run?.phase === 'done' && run.disposition?.kind !== 'clarify';
  const boundClaims = useMemo(() => {
    if (!completedFollowUp || !bound || !continuation) return;
    const sources = bound.sourceIds.flatMap(id => {
      const passage = passages?.find(source => source.id === id);
      return passage ? [passage] : [];
    });
    if (sources.length !== bound.sourceIds.length) return;
    const followUp = findSourceFollowUp(bound.question, sources);
    if (followUp && matchesSourceFollowUp(continuation.option, followUp.option)) {
      return applySourceFollowUp(followUp, bound.question, continuation.detail);
    }
  }, [completedFollowUp, bound, continuation, passages]);
  const reviewedResolution = continuation && !bound && passages && (answerAllowed || run?.disposition?.kind === 'partial')
    ? resolveConditionDetail(continuation.option, continuation.detail, passages) : undefined;
  const resolved = reviewedResolution !== undefined ? reviewedResolution
    : continuation && !bound && passages && (answerAllowed || run?.disposition?.kind === 'partial')
      ? resolveVerifiedFact(continuation.option, continuation.detail, passages) : undefined;
  const conditionChecked = resolved !== undefined || Boolean(completedFollowUp);
  const sourcePassages = answerAllowed ? passages : undefined;
  const ruleTopic = sourcePassages && run && (reviewed?.status === 'answered' || statutoryTopic(run.question));
  const rule = !conditionChecked && sourcePassages && run && ruleTopic
    ? (reviewed?.status === 'answered' ? reviewed : statutoryAnswer(run.question, sourcePassages)) : undefined;
  const location = !conditionChecked && sourcePassages && run && !ruleTopic && !reviewed ? findLawLocation(run.question, sourcePassages) : null;
  const wantsAnswer = Boolean(sourcePassages && !conditionChecked && !reviewed && !ruleTopic && !location && run?.canAnswer !== false);
  const { state: model, retry } = useLocalModel(wantsAnswer || (mode === 'ai' && keepModelReady));
  const engine = model.status === 'ready' ? model.engine : undefined;
  const condition = reviewedCondition ?? sourceCondition;
  const claims = boundClaims ?? (resolved ? [resolved] : undefined);
  const visibleAnswer: Answer | undefined = condition ? { status: 'clarify', condition, claims: [] }
    : conditionChecked ? (claims ? { status: 'answered', claims } : { status: 'unresolved', claims: [] })
    : rule ? { ...rule, claims: rule.status === 'answered' ? rule.claims : [] }
      : location ? { status: 'answered', claims: [location] } : answer;
  const worker = useRef<Worker | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLTextAreaElement>(null);
  const addressLookup = useRef<AbortController | undefined>(undefined);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const addressAutocomplete = useAddressAutocomplete(question, setQuestion, searchInput);
  const searchSequence = useRef(0);
  const answerSequence = useRef(0);
  const dialogHeading = useId();

  function getWorker() {
    if (worker.current) return worker.current;
    const instance = new Worker(new URL('./search/search.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-search' });
    worker.current = instance;
    instance.onmessage = ({ data }: MessageEvent<SearchEvent>) => {
      if (data.type === 'metadata') {
        setMetadata(data.metadata);
        return;
      }
      if (data.type === 'metadata-error') return;
      setRun((current) => {
        if (current?.id !== data.id) return current;
        if (data.type === 'error') return { ...current, phase: 'error', notice: data.message };
        return { ...current, hits: data.hits, related: data.related, references: data.references, canAnswer: data.canAnswer,
          phase: data.done ? 'done' : 'semantic', mode: data.mode, evidence: data.evidence, notice: data.notice, disposition: data.disposition };
      });
    };
    instance.onerror = () => {
      instance.terminate();
      worker.current = undefined;
      setRun((current) => current && { ...current, phase: 'error', notice: 'Search could not start. Please try again.' });
    };
    return instance;
  }

  useEffect(() => {
    try { getWorker().postMessage({ type: 'metadata' }); } catch { /* A search can retry initialization. */ }
    return () => { worker.current?.terminate(); worker.current = undefined; addressLookup.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!run || !sourcePassages || !engine || !wantsAnswer) return;
    if (!run.evidence) {
      setAnswer({ status: 'insufficient', claims: [] });
      return;
    }
    const sequence = ++answerSequence.current;
    setAnswer({ status: 'streaming', claims: [] });
    const supported = (claim: GroundedClaim) => claim.kind === 'location'
      ? lawLocationMatchesSources(claim, run.question, sourcePassages)
      : claim.kind === 'excerpt' ? sourceExcerptMatches(claim, sourcePassages) : claimMatchesSources(claim, sourcePassages);
    void engine.answer(run.question, sourcePassages, (claim) => {
      if (sequence !== answerSequence.current || !supported(claim)) return;
      setAnswer((current) => current?.status === 'streaming' ? { ...current, claims: [...current.claims, claim] } : current);
    }).then((result) => {
      if (sequence !== answerSequence.current) return;
      if (result.status === 'answered') {
        const verified = result.claims.length > 0 && result.claims.every(supported);
        setAnswer(verified ? result : { status: 'invalid', claims: [] });
      } else if (result.status === 'clarify') {
        setAnswer(conditionMatchesSource(result.condition, sourcePassages)
          ? { ...result, claims: [] } : { status: 'invalid', claims: [] });
      } else setAnswer({ status: result.status, claims: [] });
    }).catch(() => {
      if (sequence === answerSequence.current) setAnswer({ status: 'error', claims: [] });
    });
    return () => {
      ++answerSequence.current;
      engine.interrupt();
    };
  }, [run, engine, wantsAnswer, sourcePassages]);

  function search(input: string, continuation?: ConditionContinuation) {
    const query = input.trim();
    if (!query || query.length > 500) return;
    cancelAddressLookup();
    addressAutocomplete.reset();
    setSearchArea('laws');
    neighborhood.clear();
    boundaries.clear();
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(Boolean(engine && answer?.status !== 'error'));
    if (model.status === 'error') retry();
    setQuestion(query);
    setAnswer(undefined);
    const id = ++searchSequence.current;
    setRun({ id, question: query, lookup: isCitationLookup(query), hits: [], phase: 'searching', continuation });
    try {
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      const request: SearchRequest = { type: 'search', id, query };
      if (connection?.saveData) request.saveData = true;
      if (continuation?.bound) request.followUpSourceIds = continuation.bound.sourceIds;
      getWorker().postMessage(request);
    } catch {
      setRun(current => current && { ...current, phase: 'error', notice: 'This browser could not start the search worker. Try a browser with web worker support.' });
    }
  }

  function cancelAddressLookup() {
    addressLookup.current?.abort();
    addressLookup.current = undefined;
    setResolvingAddress(false);
  }

  function searchLocalMap(input: string, area: MapArea, address?: MapLocation) {
    const query = input.trim();
    if (!query || query.length > 500) return;
    cancelAddressLookup();
    addressAutocomplete.dismiss();
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(false);
    setSearchArea(area);
    setQuestion(query);
    setRun(undefined);
    setAnswer(undefined);
    const useBoundaries = area === 'boundaries';
    (useBoundaries ? neighborhood : boundaries).clear();
    (useBoundaries ? boundaries : neighborhood).search(query, address);
  }

  const searchNeighborhood = (input: string) => searchLocalMap(input, 'neighborhood');
  const searchBoundaries = (input: string) => searchLocalMap(input, 'boundaries');

  function showMapAt(area: MapArea, location: MapLocation) {
    const question = area === 'boundaries' ? `Which districts cover ${location.label}?`
      : `What’s licensed or permitted near ${location.label}?`;
    searchLocalMap(question, area, location);
  }

  function mapAreaFor(input: string): MapArea | undefined {
    const hasAddressFragment = Boolean(addressAutocomplete.span ?? findAddressSpan(input, input.length));
    const district = isBoundaryQuestion(input, hasAddressFragment);
    const publicRecords = isNeighborhoodQuestion(input, hasAddressFragment);
    if (district && (!publicRecords || searchArea !== 'neighborhood')) return 'boundaries';
    if (publicRecords) return 'neighborhood';
    return searchArea === 'laws' ? undefined : searchArea;
  }

  async function submitMapQuestion(input: string, area: MapArea) {
    const confirmed = addressAutocomplete.confirmedAddress;
    const completed = findAddressSpan(input, input.length, true);
    const span = completed ?? addressAutocomplete.span ?? findAddressSpan(input, input.length);
    if (confirmed || !span) {
      searchLocalMap(input, area, confirmed);
      return;
    }
    addressAutocomplete.dismiss();
    cancelAddressLookup();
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
    if (matches.length > 1 || (!completed && matches.length > 0)) {
      addressAutocomplete.showMatches(span, matches);
      return;
    }
    searchLocalMap(input, area, matches[0]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (buttonBusy) return;
    const area = mapAreaFor(question);
    if (area) void submitMapQuestion(question, area);
    else search(question);
  }

  function clearQuestion() {
    cancelAddressLookup();
    addressAutocomplete.reset();
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(Boolean(engine && answer?.status !== 'error'));
    setQuestion('');
    setRun(undefined);
    setAnswer(undefined);
    neighborhood.clear();
    boundaries.clear();
    const input = searchInput.current;
    input?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (input && document.activeElement === input) input.form?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    });
  }

  function chooseSearchArea(next: SearchArea) {
    if (next === searchArea) return;
    const submitted = question.trim();
    const neighborhoodResult = neighborhood.run?.state === 'ready' && neighborhood.run.question === submitted ? neighborhood.run.result : undefined;
    const boundaryResult = boundaries.run?.state === 'ready' && boundaries.run.question === submitted ? boundaries.run.result : undefined;
    if (next === 'boundaries' && neighborhoodResult?.location) {
      showMapAt(next, neighborhoodResult.location);
      return;
    }
    if (next === 'neighborhood' && boundaryResult?.point) {
      showMapAt(next, { label: boundaryResult.title, point: boundaryResult.point });
      return;
    }
    cancelAddressLookup();
    addressAutocomplete.dismiss();
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(false);
    setSearchArea(next);
    setRun(undefined);
    setAnswer(undefined);
    neighborhood.clear();
    boundaries.clear();
    if ([run?.question, neighborhood.run?.question, boundaries.run?.question].includes(submitted)) {
      addressAutocomplete.reset();
      setQuestion('');
    }
  }

  function changeMode(next: SearchMode) {
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(false);
    setAnswer(undefined);
    setMode(next);
    rememberMode(next);
  }

  const selectedMode = model.status === 'unavailable' ? 'sources' : mode;
  const aiLabel = { checking: 'Checking AI', idle: selectedMode === 'ai' ? 'Local AI' : 'Sources only', unavailable: 'AI unavailable', loading: 'Loading local AI', ready: 'AI ready', error: 'AI unavailable' }[model.status];
  const modeHelp = ruleTopic || location || resolved ? 'This reply comes directly from the legal text.'
    : conditionChecked ? 'You can edit the question or start a new one.'
    : run?.disposition?.kind === 'clarify' || answer?.status === 'clarify' ? 'Add a detail to narrow down which rule applies.'
    : run?.disposition?.kind === 'insufficient' ? 'You can edit the question or start a new one.'
    : !run?.lookup && run?.canAnswer === false ? 'Read the matching sources for this question.'
    : model.status === 'unavailable' ? model.reason + ' You can search the sources here.'
    : selectedMode === 'sources' ? 'Search the legal text without loading the AI model.'
    : model.status === 'loading' ? 'Loading local AI on this device.'
    : model.status === 'ready' ? 'Local AI is ready on this device.'
    : model.status === 'error' ? 'The local model could not load. You can retry or use sources only.'
    : 'First use downloads about 900 MB. Your browser caches the model for next time.';
  const sameQuestion = run?.question === question.trim();
  const preparingAnswer = wantsAnswer && model.status === 'ready' && run?.phase === 'done' && !answer;
  const reading = preparingAnswer || answer?.status === 'streaming';
  const canClearQuestion = run?.phase === 'error' || (run?.phase === 'done'
    && (run.lookup || run.canAnswer === false || selectedMode === 'sources' || model.status === 'error' || (visibleAnswer && visibleAnswer.status !== 'streaming')));
  const isNeighborhood = searchArea === 'neighborhood';
  const isBoundaries = searchArea === 'boundaries';
  const isMapSearch = searchArea !== 'laws';
  const mapRun = isBoundaries ? boundaries.run : neighborhood.run;
  const hasReply = Boolean(run || neighborhood.run || boundaries.run);
  const buttonBusy = resolvingAddress || (isMapSearch ? mapRun?.state === 'loading' && mapRun.question === question.trim()
    : sameQuestion && (model.status === 'loading' || reading || run?.phase === 'searching' || run?.phase === 'semantic'));
  const submitArea = mapAreaFor(question);
  const showsMapControls = Boolean(submitArea);
  const buttonLabel = resolvingAddress ? 'Finding address…'
    : submitArea === 'boundaries' ? (buttonBusy ? 'Loading districts…' : 'Show districts')
    : submitArea === 'neighborhood' ? (buttonBusy ? 'Looking up records…' : 'Search nearby')
    : !buttonBusy ? 'Search laws' : model.status === 'loading' ? 'Loading local AI…' : reading ? 'Reading sources…' : 'Searching…';
  const activeMapExamples = isBoundaries ? boundaryExamples : neighborhoodExamples;
  const mapPlaceholder = isBoundaries ? 'Which City Council district covers this address?' : 'What’s licensed near 375 Greenwich St, Manhattan?';
  const mapHelp = isBoundaries ? 'Search by district name, NYC address, or coordinates. The map runs on this device.'
    : 'Search a NYC address or community district. SLAM records cover six districts.';
  return (
    <>
      <a className="skip-link" href="#main">Skip to search</a>
      <SiteHeader>
        <button type="button" className="nav-text" aria-label="About and coverage" onClick={() => dialog.current?.showModal()}><CircleHelp size={17} aria-hidden="true" /><span>About</span></button>
        <a className="ai-indicator" href={isMapSearch ? '#mode-help' : '#local-ai'}><span className={`status-dot state-${isMapSearch ? 'ready' : model.status}`} />{isMapSearch ? 'Local lookup' : aiLabel}</a>
      </SiteHeader>
      <main id="main">
        <section className={hasReply ? 'hero home-hero chat-open' : 'hero home-hero'} aria-labelledby="hero-title">
          <div className="container home-hero-inner">
            <div className="hero-intro">
              <p className="hero-kicker"><LockKeyhole size={14} aria-hidden="true" /> No Data Centers Used in this Project</p>
              <h1 id="hero-title">Ask about <span>NYC</span></h1>
            </div>
            <p className="hero-description">Get answers about city laws, find what’s licensed around your block, or see where your district begins and ends. Your searches stay in your browser.</p>
            <div className="hero-print" aria-hidden="true"><img src={cornerPrint} width={928} height={619} alt="" fetchPriority="high" /></div>
            <div className="composer">
              <form className="query" onSubmit={submit} aria-label={isBoundaries ? 'Search NYC district maps' : isNeighborhood ? 'Search neighborhood public records' : 'Search New York City law'}>
                <div className="query-area" role="group" aria-label="What to search">
                  <button type="button" aria-pressed={!isMapSearch} onClick={() => chooseSearchArea('laws')}><BookOpen size={16} aria-hidden="true" />NYC laws</button>
                  <button type="button" aria-pressed={isNeighborhood} onClick={() => chooseSearchArea('neighborhood')}><MapPin size={16} aria-hidden="true" />Around your block</button>
                  <button type="button" aria-pressed={isBoundaries} onClick={() => chooseSearchArea('boundaries')}><Map size={16} aria-hidden="true" />District maps</button>
                </div>
                <label className="question-label" htmlFor="question">Your question</label>
                <div className="question-field">
                  <textarea {...addressAutocomplete.inputProps} id="question" ref={searchInput} value={question} onChange={event => {
                    cancelAddressLookup();
                    setQuestion(event.target.value);
                    addressAutocomplete.onEdit(event.currentTarget);
                  }} maxLength={500} rows={2} autoComplete="off" spellCheck={false} translate="no" placeholder={isMapSearch ? mapPlaceholder : 'How warm does my apartment have to be?'} onKeyDown={(event) => {
                    if (addressAutocomplete.onKeyDown(event)) return;
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }} />
                  {(canClearQuestion || (mapRun && mapRun.state !== 'loading')) && <button type="button" className="icon-button clear-question" aria-label="Clear question" title="Start a new question" onClick={clearQuestion}><X size={19} aria-hidden="true" /></button>}
                </div>
                <AddressSuggestions autocomplete={addressAutocomplete} />
                <div className="query-tools">
                  {showsMapControls ? <span className="query-local"><LockKeyhole size={15} aria-hidden="true" />On-device lookup</span>
                    : <ModePicker mode={selectedMode} unavailable={model.status === 'unavailable'} onChange={changeMode} />}
                  <button type="submit" className="search-button" aria-describedby="mode-help" disabled={!question.trim() || buttonBusy} onMouseDown={event => {
                    // Keep the in-flow suggestions from moving this button before the click lands.
                    if (addressAutocomplete.addresses.length || addressAutocomplete.state === 'loading' || addressAutocomplete.state === 'error') event.preventDefault();
                  }}>{buttonBusy ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}{buttonLabel}</button>
                </div>
                <p id="mode-help" className="mode-help">{showsMapControls ? (isMapSearch ? mapHelp : 'Addresses and maps stay on this device.') : modeHelp}</p>
              </form>
              {boundaries.run ? <BoundaryResults key={boundaries.run.id} run={boundaries.run} onNewQuestion={clearQuestion}
                onSelect={searchBoundaries} onRetry={boundaries.retry} onNearbyRecords={location => showMapAt('neighborhood', location)} />
              : neighborhood.run ? <NeighborhoodResults key={neighborhood.run.id} run={neighborhood.run} onNewQuestion={clearQuestion}
                onSelect={searchNeighborhood} onRetry={neighborhood.retry} onDistrictMap={location => showMapAt('boundaries', location)} />
              : isMapSearch ? <div className="neighborhood-examples" role="group" aria-label={isBoundaries ? 'Suggested district maps' : 'Suggested locations'}>
                {activeMapExamples.map(example => <button key={example.query} type="button" onClick={() => searchLocalMap(example.query, isBoundaries ? 'boundaries' : 'neighborhood')}><MapPin size={14} aria-hidden="true" />{example.label}</button>)}
              </div>
              : run ? <ConversationReply key={run.id} run={run} answer={visibleAnswer} ruleSummary={Boolean(ruleTopic || conditionChecked)} model={model} mode={selectedMode}
                editedQuestion={question} onUseSources={() => changeMode('sources')}
                onNewQuestion={canClearQuestion ? clearQuestion : undefined}
                onRetry={() => { setAnswer(undefined); retry(); }}
                onStop={() => { ++answerSequence.current; engine?.interrupt(); setAnswer({ status: 'stopped', claims: [] }); }}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onClarify={detail => {
                  if (sourceCondition && sourceFollowUp) {
                    const sourceIds = [...new Set(followUpEvidence(sourceFollowUp).map(item => item.sourceId))];
                    search(`${run.question}\n${detail}`, { option: sourceCondition, detail, bound: { question: run.question, sourceIds } });
                    return;
                  }
                  const option = answer?.status === 'clarify' ? answer.condition : undefined;
                  const more = option && /^(?:yes|no)[.!]?$/i.test(detail) ? `${option.question} ${detail}` : detail;
                  search(`${run.question}\n${more}`, option ? { option, detail } : undefined);
                }}
              /> : <p className="citation-hint">Know the citation? Try <button type="button" onClick={() => search('§ 27-2029')}>§ 27-2029</button></p>}
            </div>
          </div>
        </section>
        <div className={hasReply ? 'container content-layout chat-end' : 'container content-layout'}>
          <ExampleQuestions onSelect={search} />
          <aside className="corpus-summary" aria-labelledby="corpus-title">
            <Building2 size={22} aria-hidden="true" />
            <div><h2 id="corpus-title">Inside the collection</h2>
              <p>{metadata ? `${metadata.sectionCount.toLocaleString()} selected sections · Snapshot ${metadata.versionDate}` : 'Selected sections from three NYC law books.'}</p>
              {run && <p>Housing, public spaces, city government, and business.</p>}
            </div>
            <button type="button" id="coverage-toggle" className="text-button coverage-toggle" aria-expanded={coverageOpen} aria-controls="coverage-details" onClick={() => setCoverageOpen(open => !open)}>
              Sources &amp; coverage<ChevronDown size={16} aria-hidden="true" />
            </button>
            <div id="coverage-details" className="coverage-details" role="region" aria-labelledby="coverage-toggle" hidden={!coverageOpen}>
              <CoverageDetails metadata={metadata} />
            </div>
          </aside>
        </div>
      </main>
      <footer className="footer"><div className="container footer-inner"><p>AskNowNYC is an independent experimental prototype, unaffiliated with BetaNYC or the City of New York. It does not provide legal advice.</p><button type="button" className="text-button" onClick={() => dialog.current?.showModal()}>Privacy &amp; credits</button></div></footer>
      <dialog ref={dialog} aria-labelledby={dialogHeading} className="about-dialog" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className="dialog-content">
          <div className="dialog-top"><h2 id={dialogHeading}>About AskNowNYC</h2><button type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label="Close about"><X size={21} aria-hidden="true" /></button></div>
          <h3>Models on your device</h3>
          <p><a href="https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC" target="_blank" rel="noreferrer">Qwen2.5-1.5B-Instruct</a> is a 1.5-billion-parameter language model trained to follow instructions. It writes answers from the passages search retrieves. This edition uses 4-bit weights and runs through WebLLM and WebGPU in your browser.</p>
          <p><a href="https://huggingface.co/Xenova/all-MiniLM-L6-v2" target="_blank" rel="noreferrer">MiniLM-L6-v2</a> helps find passages with similar meaning. AskNowNYC combines those matches with keyword results from MiniSearch.</p>
          <h3>Corpus and coverage</h3>
          <CoverageDetails metadata={metadata} />
          <h3>Privacy and downloads</h3>
          <p>Questions and addresses are processed in browser workers. No accounts, analytics, or question history. The site downloads fixed data files from its host. Law search can download model assets from Hugging Face. Your searches stay in the browser.</p>
          <h3>Neighborhood activity</h3>
          <p>Public records are from six community districts in <a href="https://slam.beta.nyc/about/" target="_blank" rel="noreferrer">BetaNYC’s Street License and Activity Map</a>. The dated snapshot covers active and pending liquor, cannabis, outdoor dining, and permitted street events. Check the linked public record for current status.</p>
          <h3>District maps</h3>
          <p>Explore five official NYC district layers in the browser. Inspired by <a href="https://boundaries.beta.nyc/" target="_blank" rel="noreferrer">BetaNYC’s Boundaries Map</a>.</p>
          <h3>Address suggestions</h3>
          <p>The first address lookup downloads a 7.3 MB citywide index from this site. Matching runs in your browser. Some new addresses and alternate street names may be missing. <a href={`${import.meta.env.BASE_URL}addresses/manifest.json`} target="_blank" rel="noreferrer">NYC AddressPoint source and coverage</a></p>
          <h3>Legal notice</h3>
          <p>This independent experimental prototype is not an official NYC service and does not provide legal advice. Check the linked legal publication for the full, current text.</p>
        </div>
      </dialog>
    </>
  );
}
