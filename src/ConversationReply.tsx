import { usesBundledSnapshots } from './platform';
import { BookOpen, ChevronDown, FileSearch } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { GroundedClaim } from './ai/grounding';
import { PendingLine } from './ai/SearchControls';
import { HousingLinks } from './building-records/HousingLinks';
import type { ExploreHousing } from './building-records/query';
import { ReplyActions } from './ReplyActions';
import type { LawOutcome, SearchRun } from './search/law-result';
import { passageCitationSubdivision } from './search/passage-citation';
import type { RankedPassage } from './search/retrieval';
import type { Passage } from './search/types';

type CitationEvidence = Pick<GroundedClaim, 'sourceId' | 'quote' | 'kind'>;
const broadbandEnactedText = 'https://legistar.council.nyc.gov/LegislationDetail.aspx?GUID=1796A95A-4157-4070-A45C-3281D9637135&ID=7029043&Options=ID%7CText%7C&Search=1122';

function legalReference(passage: Passage, quote?: string) {
  const book = passage.titleNumber && passage.corpus === 'Rules of the City of New York' ? `${passage.titleNumber} RCNY`
    : passage.corpus === 'NYC Administrative Code' ? 'NYC Admin. Code' : passage.corpus;
  return [book, passage.citation, passageCitationSubdivision(passage, quote)].filter(Boolean).join(' ');
}

function SourceCard({ hit, index, evidence, initiallyOpen, onBack }: {
  hit: RankedPassage; index: number; evidence?: CitationEvidence; initiallyOpen?: boolean; onBack: () => void;
}) {
  const { passage } = hit;
  const highlight = evidence?.quote;
  const subdivision = passageCitationSubdivision(passage, highlight);
  const offset = highlight ? passage.text.indexOf(highlight) : -1;
  const reference = legalReference(passage);
  return (
    <details className="source-card" id={`source-${passage.id}`} open={initiallyOpen || undefined}>
      <summary>
        <span className="source-index" aria-label={`Source ${index + 1}`}>{index + 1}</span>
        <span className="source-heading"><span className="source-citation">{reference}</span><strong>{passage.title}</strong></span>
        <ChevronDown size={18} className="source-chevron" aria-hidden="true" />
      </summary>
      <div className="source-body">
        {subdivision && <p className="source-subdivision">{subdivision}</p>}
        <section className="legal-text" tabIndex={0} aria-label={`Legal text for ${reference}`}>
          <p>{highlight && offset >= 0 ? <>{passage.text.slice(0, offset)}<mark>{highlight}</mark>{passage.text.slice(offset + highlight.length)}</> : passage.text}</p>
        </section>
        <div className="source-foot">
          <span>{passage.versionDate ? `Snapshot ${passage.versionDate} · ` : ''}{passage.sourceId}</span>
          {highlight && <button type="button" className="text-button" onClick={onBack}>Back to answer</button>}
          <a href={passage.sourceUrl} target="_blank" rel="noreferrer">Open legal reference</a>
          {passage.corpusId === 'admin_code' && passage.sourceId === '0-0-0-231705'
            && <a href={broadbandEnactedText} target="_blank" rel="noreferrer">Read enacted law at NYC Council</a>}
          {evidence?.kind === 'location' && passage.chapter && <a href={passage.chapter.sourceUrl} target="_blank" rel="noreferrer">Open {passage.chapter.citation}</a>}
        </div>
      </div>
    </details>
  );
}

interface ReplyProps {
  run: SearchRun;
  outcome: LawOutcome;
  editedQuestion: string;
  onRetry?: () => void;
  onEdit: () => void;
  onClarify: (detail: string) => void;
  onNewQuestion?: () => void;
  onExploreHousing?: ExploreHousing;
}

export function ConversationReply({ run, outcome, editedQuestion, onRetry, onEdit, onClarify, onNewQuestion, onExploreHousing }: ReplyProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const lastCitation = useRef<HTMLButtonElement>(null);
  const [sourcesExpanded, setSourcesExpanded] = useState<boolean>();
  const [selectedEvidence, setSelectedEvidence] = useState<CitationEvidence>();
  const [detail, setDetail] = useState('');
  const condition = outcome.kind === 'clarify' ? outcome.condition : undefined;
  const claims = outcome.kind === 'answer' || outcome.kind === 'location' ? outcome.claims : [];
  const detailLimit = 499 - run.question.length;
  const sourceMode = run.mode === 'exact' ? 'Exact citation' : run.mode === 'hybrid' ? 'Keyword + semantic search' : 'Keyword matches';
  const hitIds = new Set(run.hits.map(({ passage }) => passage.id));
  const citedRelated = (run.related ?? []).filter(passage => !hitIds.has(passage.id)
    && (condition?.sourceId === passage.id || claims.some(claim => claim.sourceId === passage.id)));
  const sources = [...run.hits, ...citedRelated.map(passage => ({ passage, score: 0 }))];
  const singleCitedSection = outcome.kind === 'citation' && run.lookup && !run.references?.length
    && sources.every(({ passage }) => passage.corpusId === sources[0].passage.corpusId && passage.sourceId === sources[0].passage.sourceId);
  const relatedSources = outcome.kind === 'sources' ? (run.related ?? []).filter(passage => !hitIds.has(passage.id)) : [];
  const conditionSource = condition && sources.find(({ passage }) => passage.id === condition.sourceId
    && passage.text.includes(condition.quote))?.passage;
  const clarification = outcome.kind === 'clarify' && (!condition || conditionSource) ? outcome.question : undefined;
  const expanded = sourcesExpanded ?? (!claims.length && !clarification);
  const title = clarification ? 'One more detail' : outcome.kind === 'location' ? 'Law location'
    : outcome.kind === 'answer' ? 'Rule summary' : (outcome.kind === 'citation' || run.lookup) ? 'Citation lookup'
    : outcome.kind === 'sources' && outcome.reason === 'unresolved' ? 'More information needed'
    : outcome.kind === 'error' ? 'Search unavailable' : 'Legal sources';
  const shareable = claims.length > 0 || outcome.kind === 'citation' && Boolean(run.hits.length || run.references?.length);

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

  const sourceListId = 'reply-sources-' + run.id;
  return (
    <section className="conversation-reply" aria-labelledby="reply-title">
      <div className="reply-head">
        <span className="reply-avatar" aria-hidden="true"><BookOpen size={19} /></span>
        <h2 id="reply-title" ref={heading} tabIndex={-1}>{title}</h2>
      </div>
      {editedQuestion.trim() !== run.question && <p className="reply-question">Reply to “{run.question}”</p>}
      {outcome.kind === 'pending' && <PendingLine text={run.phase === 'semantic' ? 'Comparing related legal passages…' : 'Searching NYC laws…'} />}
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
      {((outcome.kind === 'sources' && outcome.reason === 'related') || (outcome.kind === 'clarify' && !clarification))
        && <p className="inline-note" role="status">I found related legal text but couldn’t verify a direct answer.</p>}
      {outcome.kind === 'sources' && outcome.reason === 'unresolved' && <div className="answer-card">
        <p role="status">That detail doesn’t establish how the cited rule applies.</p>
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
      </div>}
      {outcome.kind === 'unsupported' && <p className="inline-note" role="status">I don’t have enough evidence in this NYC law snapshot to answer that question.</p>}
      {outcome.kind === 'error' && <div className="answer-card">
        <p role="alert">{run.notice ?? 'The legal search could not load.'}</p>
        {onRetry && <button type="button" className="text-button" onClick={onRetry}>Retry search</button>}
      </div>}
      {claims.length > 0 && <div className="answer-card answer-content" aria-live="polite" aria-relevant="additions text">
        {claims.map((claim, i) => {
          const index = sources.findIndex(({ passage }) => passage.id === claim.sourceId);
          if (index < 0) return null;
          const label = legalReference(sources[index].passage, claim.quote);
          return <p className="answer-point" key={claim.sourceId + '-' + i}>{claim.text}{' '}
            <button className="citation-button" type="button" aria-controls={'source-' + claim.sourceId} aria-label={'Read ' + label + ' in source ' + (index + 1)} onClick={event => showSource(claim, event.currentTarget)}>{label}</button>
          </p>;
        })}
        {outcome.kind === 'answer' && outcome.scopeNote && <p className="inline-note">{outcome.scopeNote}</p>}
      </div>}
      {run.housing?.location && onExploreHousing && outcome.kind !== 'pending' && <HousingLinks current="law"
        location={run.housing.location} activeQuestion={run.question} onExplore={onExploreHousing} />}
      {usesBundledSnapshots() && outcome.kind !== 'pending' && <p className="phone-legal-note">General information only. This is not legal advice. Check the cited law for the current text.</p>}
      {onNewQuestion && <ReplyActions onNewQuestion={onNewQuestion} share={shareable ? { replay: {
        area: 'laws', question: run.continuation?.question ?? run.question, detail: run.continuation?.detail, place: run.housing?.location,
      } } : undefined} />}
      {run.notice && outcome.kind !== 'error' && <p className="inline-note" role="status">{run.notice}</p>}
      {sources.length > 0 && <div className="reply-sources">
        <button className="sources-toggle" type="button" aria-expanded={expanded} aria-controls={sourceListId} onClick={() => setSourcesExpanded(!expanded)}>
          <BookOpen size={16} aria-hidden="true" /><span>{expanded ? 'Hide sources' : 'View sources'}</span><ChevronDown size={15} aria-hidden="true" />
        </button>
        <span className="result-state">{sources.length} legal {sources.length === 1 ? 'passage' : 'passages'} · {sourceMode}{citedRelated.length > 0 ? ' · Includes cited subdivisions' : ''}</span>
        <div className="sources" id={sourceListId} hidden={!expanded}>
          {sources.map((hit, i) => <SourceCard key={hit.passage.id} hit={hit} index={i} onBack={returnToAnswer}
            initiallyOpen={singleCitedSection && i === 0}
            evidence={selectedEvidence?.sourceId === hit.passage.id ? selectedEvidence : undefined} />)}
          {relatedSources.length > 0 && <details className="related-sources">
            <summary>Related subdivisions and references ({relatedSources.length})</summary>
            <div className="sources">{relatedSources.map((passage, index) => <SourceCard key={passage.id} hit={{ passage, score: 0 }}
              index={sources.length + index} onBack={returnToAnswer} />)}</div>
          </details>}
        </div>
      </div>}
      {Boolean(run.references?.length) && <section className="catalog-references" aria-label="Law catalog references">
        <h3>{run.mode === 'exact' ? (run.hits.length ? 'Other citation matches' : 'Read the law') : 'More law titles'}</h3>
        <ul>{run.references?.map(reference => <li key={reference.id}><a href={reference.sourceUrl} target="_blank" rel="noreferrer">{reference.title}</a><small>{reference.citation}</small></li>)}</ul>
      </section>}
      {run.phase === 'done' && !sources.length && !run.references?.length && !clarification && <div className="empty-state"><FileSearch size={20} aria-hidden="true" />
        {outcome.kind !== 'unsupported' && <p>No passages matched within the prototype’s coverage.</p>}
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button></div>}
    </section>
  );
}
