import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import type { BoardStatCitation, BoardStatOutcome } from './types';
import './boardstat-reply.css';

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('en-US');
const monthLabel = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));

function Month({ month }: { month: string }) {
  return <time dateTime={month}>{monthLabel(month)}</time>;
}

function Sources({ citation }: { citation: BoardStatCitation }) {
  const snapshotDay = citation.snapshotDate.slice(0, 10);
  return <div className="boardstat-sources">
    <p>Counts use BoardStat’s district assignments. Snapshot <time dateTime={snapshotDay}>{dayFormat.format(new Date(`${snapshotDay}T00:00:00Z`))}</time>.</p>
    <ul aria-label="Data sources">
      <li><a href={citation.sourceUrl} target="_blank" rel="noreferrer">{citation.label}</a></li>
      <li><a href={citation.dataUrl} target="_blank" rel="noreferrer">NYC Open Data</a></li>
      <li><a href={citation.provenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance</a></li>
      <li><a href={citation.licenseUrl} target="_blank" rel="noreferrer">Data license</a></li>
    </ul>
  </div>;
}

function Clarification({ outcome, onClarify }: {
  outcome: Extract<BoardStatOutcome, { kind: 'clarify' }>;
  onClarify: (detail: string) => void;
}) {
  const promptId = useId();
  const inputId = useId();
  const [detail, setDetail] = useState('');
  const district = outcome.missing === 'district';

  return <div className="answer-card clarification-card">
    <p id={promptId} role="status">{outcome.prompt}</p>
    <form onSubmit={event => { event.preventDefault(); if (detail.trim()) onClarify(detail.trim()); }}>
      <label htmlFor={inputId}>{district ? 'Community district' : 'Month and year'}</label>
      <div className="clarification-fields">
        <input id={inputId} aria-describedby={promptId} value={detail}
          placeholder={district ? 'Brooklyn Community District 4' : 'October 2025'} maxLength={120}
          autoComplete="off" spellCheck={false} onChange={event => setDetail(event.target.value)} />
        <button type="submit" className="search-button" disabled={!detail.trim()}>Check 311 count</button>
      </div>
    </form>
  </div>;
}

interface BoardStatReplyProps {
  question: string;
  editedQuestion?: string;
  outcome: BoardStatOutcome;
  onClarify: (detail: string) => void;
  onRetry: () => void;
  onNewQuestion: () => void;
}

export function BoardStatReply({ question, editedQuestion = question, outcome, onClarify, onRetry, onNewQuestion }: BoardStatReplyProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      const height = window.visualViewport?.height ?? window.innerHeight;
      if (rect.top < 8 || rect.bottom + 96 > height) title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [question]);

  return <section className="conversation-reply boardstat-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ChartNoAxesColumnIncreasing size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>{outcome.kind === 'clarify' ? 'One more detail' : 'District 311 activity'}</h2>
    </div>
    {editedQuestion.trim() !== question && <p className="reply-question">Reply to “{question}”</p>}
    {outcome.kind === 'loading' && <PendingLine text="Checking the local 311 snapshot…" />}
    {outcome.kind === 'clarify' && <Clarification key={outcome.missing} outcome={outcome} onClarify={onClarify} />}
    {outcome.kind === 'unsupported' && <p className="inline-note" role="status">{outcome.message}</p>}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry 311 lookup</button>
    </div>}
    {outcome.kind === 'unavailable' && <>
      <div className="answer-card" role="status">
        <p><strong>{outcome.districtLabel}</strong> · <Month month={outcome.month} /></p>
        <p>{outcome.reason === 'period'
          ? <>That month falls outside the snapshot. It covers <Month month={outcome.coverage.from} /> through <Month month={outcome.coverage.through} />.</>
          : outcome.reason === 'district' ? 'The snapshot has no coverage for this community district.'
            : 'The snapshot has a gap for this district and month.'}</p>
      </div>
      <Sources citation={outcome.citation} />
    </>}
    {outcome.kind === 'count' && <>
      <div className="boardstat-result" role="status">
        <p className="boardstat-count"><strong>{numberFormat.format(outcome.count)}</strong> 311 service {outcome.count === 1 ? 'request' : 'requests'} created</p>
        <p className="boardstat-period">{outcome.districtLabel} · <Month month={outcome.month} /></p>
      </div>
      <Sources citation={outcome.citation} />
    </>}
    <ReplyActions onNewQuestion={onNewQuestion} share={outcome.kind === 'count' ? {
      title: 'District 311 activity',
      text: `${numberFormat.format(outcome.count)} 311 service ${outcome.count === 1 ? 'request' : 'requests'} created · ${outcome.districtLabel} · ${monthLabel(outcome.month)}. Counts use BoardStat’s district assignments.`,
      sources: [{ label: outcome.citation.label, url: outcome.citation.sourceUrl }, { label: 'Snapshot provenance', url: outcome.citation.provenanceUrl }],
    } : undefined} />
  </section>;
}
