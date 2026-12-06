import { Building2, ChevronDown, CircleHelp, LoaderCircle, LockKeyhole, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ConversationReply, type Answer, type SearchRun } from './ConversationReply';
import { ExampleQuestions } from './ExampleQuestions';
import { answerScope } from './ai/answer-plan';
import { resolveConditionDetail } from './ai/condition-resolution';
import { conditionMatchesSource, type ConditionOption } from './ai/conditional-evidence';
import { claimMatchesSources, type GroundedClaim } from './ai/grounding';
import { findLawLocation, lawLocationMatchesSources } from './ai/law-location';
import { reviewedRule } from './ai/reviewed-rules';
import { statutoryAnswer, statutoryTopic } from './ai/statutory-answers';
import { sourceExcerptMatches } from './ai/source-answer';
import { useLocalModel } from './ai/useLocalModel';
import { isCitationLookup, readMode, rememberMode, type SearchMode } from './ai/search-mode';
import { ModePicker } from './ai/SearchControls';
import cornerPrint from './assets/corner-print.webp';
import type { CorpusMetadata, SearchEvent, SearchRequest } from './search/types';
import { SiteHeader } from './SiteHeader';

type ConditionContinuation = { option: ConditionOption; detail: string };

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
  const passages = mode === 'ai' && scope?.kind === 'passages' ? scope.passages : undefined;
  const continuation = run?.continuation;
  const resolved = continuation && passages && (answerAllowed || run?.disposition?.kind === 'partial')
    ? resolveConditionDetail(continuation.option, continuation.detail, passages) : undefined;
  const conditionChecked = resolved !== undefined;
  const sourcePassages = answerAllowed ? passages : undefined;
  const ruleTopic = sourcePassages && run && (reviewed?.status === 'answered' || statutoryTopic(run.question));
  const rule = !conditionChecked && sourcePassages && run && ruleTopic
    ? (reviewed?.status === 'answered' ? reviewed : statutoryAnswer(run.question, sourcePassages)) : undefined;
  const location = !conditionChecked && sourcePassages && run && !ruleTopic && !reviewed ? findLawLocation(run.question, sourcePassages) : null;
  const wantsAnswer = Boolean(sourcePassages && !conditionChecked && !reviewed && !ruleTopic && !location && run?.canAnswer !== false);
  const { state: model, retry } = useLocalModel(wantsAnswer || (mode === 'ai' && keepModelReady));
  const engine = model.status === 'ready' ? model.engine : undefined;
  const visibleAnswer: Answer | undefined = reviewedCondition ? { status: 'clarify', condition: reviewedCondition, claims: [] }
    : conditionChecked ? (resolved ? { status: 'answered', claims: [resolved] } : { status: 'unresolved', claims: [] })
    : rule ? { ...rule, claims: rule.status === 'answered' ? rule.claims : [] }
      : location ? { status: 'answered', claims: [location] } : answer;
  const worker = useRef<Worker | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLTextAreaElement>(null);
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
    return () => { worker.current?.terminate(); worker.current = undefined; };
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
      getWorker().postMessage(request);
    } catch {
      setRun(current => current && { ...current, phase: 'error', notice: 'This browser could not start the search worker. Try a browser with web worker support.' });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (buttonBusy) return;
    search(question);
  }

  function clearQuestion() {
    ++answerSequence.current;
    engine?.interrupt();
    setKeepModelReady(Boolean(engine && answer?.status !== 'error'));
    setQuestion('');
    setRun(undefined);
    setAnswer(undefined);
    const input = searchInput.current;
    input?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (input && document.activeElement === input) input.form?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    });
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
  const buttonBusy = sameQuestion && (model.status === 'loading' || reading || run?.phase === 'searching' || run?.phase === 'semantic');
  const buttonLabel = !buttonBusy ? 'Search laws' : model.status === 'loading' ? 'Loading local AI…' : reading ? 'Reading sources…' : 'Searching…';
  return (
    <>
      <a className="skip-link" href="#main">Skip to search</a>
      <SiteHeader>
        <button type="button" className="nav-text" aria-label="About and coverage" onClick={() => dialog.current?.showModal()}><CircleHelp size={17} aria-hidden="true" /><span>About</span></button>
        <a className="ai-indicator" href="#local-ai"><span className={`status-dot state-${model.status}`} />{aiLabel}</a>
      </SiteHeader>
      <main id="main">
        <section className={run ? 'hero home-hero chat-open' : 'hero home-hero'} aria-labelledby="hero-title">
          <div className="container home-hero-inner">
            <div className="hero-intro">
              <p className="hero-kicker"><LockKeyhole size={14} aria-hidden="true" /> No Data Centers Used in this Project</p>
              <h1 id="hero-title">Ask about <span>NYC</span></h1>
            </div>
            <p className="hero-description">Get plain-English answers with citations. Search and AI run in your browser. The site and model files download from servers.</p>
            <div className="hero-print" aria-hidden="true"><img src={cornerPrint} width={928} height={619} alt="" fetchPriority="high" /></div>
            <div className="composer">
              <form className="query" onSubmit={submit} aria-label="Search New York City law">
                <label className="question-label" htmlFor="question">Your question</label>
                <div className="question-field">
                  <textarea id="question" ref={searchInput} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={500} rows={2} autoComplete="off" spellCheck={false} translate="no" placeholder="How warm does my apartment have to be?" onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }} />
                  {canClearQuestion && <button type="button" className="icon-button clear-question" aria-label="Clear question" title="Start a new question" onClick={clearQuestion}><X size={19} aria-hidden="true" /></button>}
                </div>
                <div className="query-tools">
                  <ModePicker mode={selectedMode} unavailable={model.status === 'unavailable'} onChange={changeMode} />
                  <button type="submit" className="search-button" aria-describedby="mode-help" disabled={!question.trim() || buttonBusy}>{buttonBusy ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}{buttonLabel}</button>
                </div>
                <p id="mode-help" className="mode-help">{modeHelp}</p>
              </form>
              {run ? <ConversationReply key={run.id} run={run} answer={visibleAnswer} ruleSummary={Boolean(ruleTopic || conditionChecked)} model={model} mode={selectedMode}
                editedQuestion={question} onUseSources={() => changeMode('sources')}
                onNewQuestion={canClearQuestion ? clearQuestion : undefined}
                onRetry={() => { setAnswer(undefined); retry(); }}
                onStop={() => { ++answerSequence.current; engine?.interrupt(); setAnswer({ status: 'stopped', claims: [] }); }}
                onEdit={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                onClarify={detail => {
                  const option = answer?.status === 'clarify' ? answer.condition : undefined;
                  const more = option && /^(?:yes|no)[.!]?$/i.test(detail) ? `${option.question} ${detail}` : detail;
                  search(`${run.question}\n${more}`, option ? { option, detail } : undefined);
                }}
              /> : <p className="citation-hint">Know the citation? Try <button type="button" onClick={() => search('§ 27-2029')}>§ 27-2029</button></p>}
            </div>
          </div>
        </section>
        <div className={run ? 'container content-layout chat-end' : 'container content-layout'}>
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
          <p>Questions are processed in browser workers. No accounts, analytics, or question history. The site downloads a search index from its host and a small semantic-search model from Hugging Face. Enabling local AI also downloads its model weights and runtime. Asset hosts receive download requests. Your questions stay in the browser.</p>
          <h3>Legal notice</h3>
          <p>This independent experimental prototype is not an official NYC service and does not provide legal advice. Check the linked legal publication for the full, current text.</p>
        </div>
      </dialog>
    </>
  );
}
