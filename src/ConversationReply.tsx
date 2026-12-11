import { BookOpen, ChevronDown, FileSearch, Plus, Sparkles } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GroundedClaim } from './ai/client';
import type { ConditionOption } from './ai/conditional-evidence';
import { LoadingModel, PendingLine } from './ai/SearchControls';
import type { SearchMode } from './ai/search-mode';
import type { ModelState } from './ai/useLocalModel';
import { passageCitationSubdivision } from './search/passage-citation';
import type { RankedPassage } from './search/retrieval';
import type { AnswerDisposition, CatalogReference, Passage } from './search/types';

export type SearchRun = { id: number; question: string; lookup: boolean; hits: RankedPassage[]; related?: Passage[]; references?: CatalogReference[]; canAnswer?: boolean; phase: 'searching' | 'semantic' | 'done' | 'error'; mode?: 'hybrid' | 'keyword' | 'exact'; evidence?: boolean; notice?: string; disposition?: AnswerDisposition };
export type Answer = { status: 'streaming' | 'answered' | 'insufficient' | 'unresolved' | 'invalid' | 'stopped' | 'error'; claims: GroundedClaim[] }
  | { status: 'clarify'; condition: ConditionOption; claims: [] };
type CitationEvidence = Pick<GroundedClaim, 'sourceId' | 'quote' | 'kind'>;

function legalReference(passage: Passage, quote?: string) {
  const book = passage.titleNumber && passage.corpus === 'Rules of the City of New York' ? `${passage.titleNumber} RCNY`
    : passage.corpus === 'NYC Administrative Code' ? 'NYC Admin. Code' : passage.corpus;
  return [book, passage.citation, passageCitationSubdivision(passage, quote)].filter(Boolean).join(' ');
}

function SourceCard({ hit, index, evidence, onBack }: { hit: RankedPassage; index: number; evidence?: CitationEvidence; onBack: () => void }) {
  const { passage } = hit;
  const highlight = evidence?.quote;
  const subdivision = passageCitationSubdivision(passage, highlight);
  const offset = highlight ? passage.text.indexOf(highlight) : -1;
  return (
    <details className="source-card" id={`source-${passage.id}`}>
      <summary>
        <span className="source-index" aria-label={`Source ${index + 1}`}>{index + 1}</span>
        <span className="source-heading"><span className="source-citation">{legalReference(passage)}</span><strong>{passage.title}</strong></span>
        <ChevronDown size={18} className="source-chevron" aria-hidden="true" />
      </summary>
      <div className="source-body">
        {subdivision && <p className="source-subdivision">{subdivision}</p>}
        <p className="legal-text">{highlight && offset >= 0 ? <>{passage.text.slice(0, offset)}<mark>{highlight}</mark>{passage.text.slice(offset + highlight.length)}</> : passage.text}</p>
        <div className="source-foot">
          <span>{passage.versionDate ? `Snapshot ${passage.versionDate} · ` : ''}{passage.sourceId}</span>
          {highlight && <button type="button" className="text-button" onClick={onBack}>Back to answer</button>}
          <a href={passage.sourceUrl} target="_blank" rel="noreferrer">Open legal reference</a>
          {evidence?.kind === 'location' && passage.chapter && <a href={passage.chapter.sourceUrl} target="_blank" rel="noreferrer">Open {passage.chapter.citation}</a>}
        </div>
      </div>
    </details>
  );
}

interface ReplyProps {
  run: SearchRun;
  answer?: Answer;
  ruleSummary?: boolean;
  model: ModelState;
  mode: SearchMode;
  editedQuestion: string;
  onUseSources: () => void;
  onRetry: () => void;
  onStop: () => void;
  onEdit: () => void;
  onClarify: (detail: string) => void;
  onNewQuestion?: () => void;
}

export function ConversationReply({ run, answer, ruleSummary, model, mode, editedQuestion, onUseSources, onRetry, onStop, onEdit, onClarify, onNewQuestion }: ReplyProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const lastCitation = useRef<HTMLButtonElement>(null);
  const [sourcesExpanded, setSourcesExpanded] = useState<boolean>();
  const [selectedEvidence, setSelectedEvidence] = useState<CitationEvidence>();
  const [detail, setDetail] = useState('');
  const condition = answer?.status === 'clarify' ? answer.condition : undefined;
  const clarification = run.disposition?.kind === 'clarify' ? run.disposition.question : condition?.question;
  const detailLimit = 499 - run.question.length - (condition && run.disposition?.kind !== 'clarify'
    && /^(?:yes|no)[.!]?$/i.test(detail.trim()) ? condition.question.length + 1 : 0);
  const isLocation = answer?.claims[0]?.kind === 'location';
  const isSourceExcerpt = answer?.claims[0]?.kind === 'excerpt';
  const showAI = mode === 'ai' && !run.lookup && !ruleSummary && !isLocation && run.canAnswer !== false && run.phase !== 'error';
  const showAnswer = !clarification && (showAI || Boolean(isLocation) || (ruleSummary && run.phase === 'done'));
  const failedAnswer = answer && ['insufficient', 'unresolved', 'invalid', 'error', 'stopped'].includes(answer.status);
  const expanded = sourcesExpanded ?? (!showAnswer || model.status === 'error' || Boolean(failedAnswer));
  const searching = run.phase === 'searching' || run.phase === 'semantic';
  const sourceMode = run.mode === 'exact' ? 'Exact citation' : run.mode === 'hybrid' ? 'Keyword + semantic search' : 'Keyword matches';
  const citedRelated = (run.related ?? []).filter(passage => condition?.sourceId === passage.id || answer?.claims.some(claim => claim.sourceId === passage.id));
  const sources = [...run.hits, ...citedRelated.map(passage => ({ passage, score: 0 }))];
  const conditionSource = condition && sources.find(({ passage }) => passage.id === condition.sourceId)?.passage;

  // Move focus once on submission. Reading a source or editing the next question keeps its own focus.
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      const height = window.visualViewport?.height ?? window.innerHeight;
      const form = title.closest('.composer')?.querySelector('form');
      const formTop = form?.getBoundingClientRect().top;
      const fitsTogether = formTop !== undefined && rect.bottom - formTop + 120 <= height;
      if (fitsTogether && (formTop < 0 || rect.bottom + 120 > height)) {
        form?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      } else if (rect.top < 8 || rect.bottom + 96 > height) {
        title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => { setSourcesExpanded(undefined); }, [mode]);

  function showSource(claim: CitationEvidence, citation: HTMLButtonElement) {
    const card = document.getElementById('source-' + claim.sourceId) as HTMLDetailsElement | null;
    if (!card) return;
    lastCitation.current = citation;
    setSourcesExpanded(true);
    setSelectedEvidence(claim);
    card.open = true;
    requestAnimationFrame(() => {
      card.querySelector('summary')?.focus();
      const text = card.querySelector<HTMLElement>('.legal-text');
      const mark = text?.querySelector('mark');
      if (text && mark) text.scrollTop += mark.getBoundingClientRect().top - text.getBoundingClientRect().top - 10;
    });
  }

  function returnToAnswer() {
    setSourcesExpanded(false);
    requestAnimationFrame(() => lastCitation.current?.focus());
  }

  const loading = showAI && model.status === 'loading';
  const streaming = showAnswer && answer?.status === 'streaming';
  const pendingText = showAI && model.status === 'checking' ? 'Checking this device for local AI…'
    : showAI && model.status === 'ready' && run.phase === 'done' && (!answer || (streaming && !answer.claims.length)) ? 'Reading the law and checking your answer…'
    : searching && !loading ? (run.phase === 'semantic' ? 'Comparing related legal passages…' : 'Searching NYC laws…')
    : undefined;
  const sourceListId = 'reply-sources-' + run.id;
  return (
    <section className="conversation-reply" aria-labelledby="reply-title">
      <div className="reply-head">
        <span className="reply-avatar" aria-hidden="true">{showAI ? <Sparkles size={19} /> : <BookOpen size={19} />}</span>
        <h2 id="reply-title" ref={heading} tabIndex={-1}>{clarification ? 'One more detail' : answer?.status === 'unresolved' ? 'More information needed' : isLocation ? 'Law location' : ruleSummary ? 'Rule summary' : isSourceExcerpt ? 'From the law' : showAI ? 'Plain-English answer' : run.lookup ? 'Citation lookup' : 'Legal sources'}</h2>
        {streaming && <button className="text-button" type="button" onClick={onStop}>Stop</button>}
      </div>
      {editedQuestion.trim() !== run.question && <p className="reply-question">Reply to “{run.question}”</p>}
      {pendingText && <PendingLine text={pendingText} />}
      {loading && <LoadingModel progress={model.progress} onCancel={onUseSources} />}
      {clarification && <div className="answer-card clarification-card">
        <p id="clarification-prompt" role="status">{clarification}</p>
        {condition && conditionSource && <p><button type="button" className="citation-button" aria-controls={`source-${condition.sourceId}`}
          aria-label={`Read why this detail matters in ${legalReference(conditionSource, condition.quote)}`} onClick={event => showSource(condition, event.currentTarget)}>{legalReference(conditionSource, condition.quote)}</button></p>}
        {detailLimit > 0 ? <form onSubmit={event => { event.preventDefault(); if (detail.trim() && detail.trim().length <= detailLimit) onClarify(detail.trim()); }}>
          <label htmlFor="clarification-detail">Your detail</label>
          <div className="clarification-fields">
            <input id="clarification-detail" aria-describedby="clarification-prompt" value={detail} maxLength={detailLimit} autoComplete="off" spellCheck={false} onChange={event => setDetail(event.target.value)} />
            <button type="submit" className="search-button" disabled={!detail.trim() || detail.trim().length > detailLimit}>Search with detail</button>
          </div>
        </form> : <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
      </div>}
      {run.disposition?.kind === 'partial' && !answer && <p className="inline-note" role="status">I found related legal text. It may help, but I couldn’t verify a direct answer from it.</p>}
      {run.disposition?.kind === 'insufficient' && !answer && <p className="inline-note" role="status">I don’t have enough evidence in this NYC law snapshot to answer that question.</p>}
      {showAI && model.status === 'error' && <div className="answer-card"><h3>Local AI couldn’t load</h3><p>{model.reason}</p><button type="button" className="text-button" onClick={onRetry}>Retry local AI</button></div>}
      {!ruleSummary && !run.lookup && !clarification && model.status === 'unavailable' && <p role="status" className="inline-note"><strong>Showing sources only.</strong> {model.reason}</p>}
      {showAnswer && answer && <div className="answer-card answer-content" aria-live="polite" aria-relevant="additions text">
        {answer.status === 'insufficient' && <p>{run.evidence
          ? 'The retrieved passages do not provide enough evidence to answer this question.'
          : 'AskNowNYC covers selected New York City laws. There isn’t enough evidence in this collection to answer this question.'}</p>}
        {answer.status === 'unresolved' && <p>That detail doesn’t establish how the cited rule applies. <button type="button" className="text-button" onClick={onEdit}>Edit question</button></p>}
        {answer.status === 'invalid' && <p>I couldn’t verify the answer against the cited text. You can read the legal sources below.</p>}
        {answer.status === 'error' && <p>The local model could not finish. <button type="button" className="text-button" onClick={onRetry}>Retry local AI</button></p>}
        {answer.status === 'stopped' && <p>Local generation stopped.</p>}
        {answer.claims.map((claim, i) => {
          const index = sources.findIndex(({ passage }) => passage.id === claim.sourceId);
          if (index < 0) return null;
          const label = legalReference(sources[index].passage, claim.quote);
          return <p className="answer-point" key={claim.sourceId + '-' + i}>{claim.text}{' '}
            <button className="citation-button" type="button" aria-controls={'source-' + claim.sourceId} aria-label={'Read ' + label + ' in source ' + (index + 1)} onClick={event => showSource(claim, event.currentTarget)}>{label}</button>
          </p>;
        })}
      </div>}
      {streaming && Boolean(answer?.claims.length) && <PendingLine text="Checking the next part…" />}
      {onNewQuestion && <button type="button" className="new-question-button" onClick={onNewQuestion}><Plus size={17} aria-hidden="true" />New question</button>}
      {run.notice && <p className="inline-note" role="status">{run.notice}</p>}
      {sources.length > 0 && <div className="reply-sources">
        <button className="sources-toggle" type="button" aria-expanded={expanded} aria-controls={sourceListId} onClick={() => setSourcesExpanded(!expanded)}>
          <BookOpen size={16} aria-hidden="true" /><span>{sources.length} legal {sources.length === 1 ? 'passage' : 'passages'}</span><ChevronDown size={15} aria-hidden="true" />
        </button>
        <span className="result-state">{sourceMode}{citedRelated.length > 0 ? ' · Includes cited subdivisions' : ''}</span>
        <div className="sources" id={sourceListId} hidden={!expanded}>{sources.map((hit, i) => <SourceCard key={hit.passage.id} hit={hit} index={i} onBack={returnToAnswer} evidence={selectedEvidence?.sourceId === hit.passage.id ? selectedEvidence : undefined} />)}</div>
      </div>}
      {Boolean(run.references?.length) && <section className="catalog-references" aria-label="Law catalog references">
        <h3>{run.mode === 'exact' ? (run.hits.length ? 'Other citation matches' : 'Read the law') : 'More law titles'}</h3>
        <ul>{run.references?.map(reference => <li key={reference.id}><a href={reference.sourceUrl} target="_blank" rel="noreferrer">{reference.title}</a><small>{reference.citation}</small></li>)}</ul>
      </section>}
      {run.phase === 'done' && !sources.length && !run.references?.length && !clarification && <div className="empty-state"><FileSearch size={20} aria-hidden="true" />
        {run.disposition?.kind !== 'insufficient' && <p>No passages matched within the prototype’s coverage.</p>}
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button></div>}
    </section>
  );
}
