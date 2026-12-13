import { Landmark } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import type { CommunityBudgetOutcome, CommunityBudgetParameters } from './types';
import './community-budget-reply.css';

type BudgetCitation = Extract<CommunityBudgetOutcome, { kind: 'budget' }>['citation'];

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function BudgetSources({ citation }: { citation: BudgetCitation }) {
  const cityLabel = citation.releaseName ? `NYC Open Data · ${citation.releaseName}` : 'NYC Open Data expense budget';
  return <div className="community-budget-sources">
    <ul aria-label="Budget sources">
      <li><a href={citation.sourceUrl} target="_blank" rel="noreferrer">{citation.label}</a></li>
      <li><a href={citation.releaseUrl ?? citation.dataUrl} target="_blank" rel="noreferrer">{cityLabel}</a></li>
      <li><a href={citation.provenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance</a></li>
    </ul>
  </div>;
}

function BudgetClarification({ outcome, onClarify }: {
  outcome: Extract<CommunityBudgetOutcome, { kind: 'clarify' }>;
  onClarify: (detail: string) => void;
}) {
  const promptId = useId();
  const inputId = useId();
  const [detail, setDetail] = useState('');
  const asksForBoard = outcome.missing === 'board';

  return <div className="answer-card clarification-card">
    <p id={promptId} role="status">{outcome.prompt}</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (detail.trim()) onClarify(detail.trim());
    }}>
      <label htmlFor={inputId}>{asksForBoard ? 'Community board' : 'Fiscal year'}</label>
      <div className="clarification-fields">
        <input id={inputId} aria-describedby={promptId} value={detail}
          placeholder={asksForBoard ? 'Brooklyn Community Board 4' : 'FY2027'} maxLength={120}
          autoComplete="off" spellCheck={false} onChange={event => setDetail(event.target.value)} />
        <button type="submit" className="search-button" disabled={!detail.trim()}>Check adopted budget</button>
      </div>
    </form>
  </div>;
}

interface CommunityBudgetReplyProps {
  question: string;
  editedQuestion?: string;
  outcome: CommunityBudgetOutcome;
  parameters?: CommunityBudgetParameters;
  onClarify: (detail: string) => void;
  onRetry: () => void;
  onNewQuestion: () => void;
}

export function CommunityBudgetReply({ question, editedQuestion = question, outcome, parameters, onClarify, onRetry, onNewQuestion }: CommunityBudgetReplyProps) {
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

  return <section className="conversation-reply community-budget-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Landmark size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>{outcome.kind === 'clarify' ? 'One more detail' : 'Community board budget'}</h2>
    </div>
    {editedQuestion.trim() !== question && <p className="reply-question">Reply to “{question}”</p>}
    {outcome.kind === 'loading' && <PendingLine text="Checking the local budget snapshot…" />}
    {outcome.kind === 'clarify' && <BudgetClarification key={outcome.missing} outcome={outcome} onClarify={onClarify} />}
    {outcome.kind === 'unsupported' && <p className="inline-note" role="status">{outcome.message}</p>}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry budget lookup</button>
    </div>}
    {outcome.kind === 'unavailable' && <>
      <div className="answer-card" role="status">
        <p><strong>{outcome.boardLabel}</strong> · FY{outcome.fiscalYear}</p>
        <p>{outcome.reason === 'year' ? `That fiscal year falls outside the snapshot, which covers FY${outcome.coverage.from} through FY${outcome.coverage.through}.`
          : outcome.reason === 'board' ? 'The snapshot has no budget coverage for this community board.'
            : 'The snapshot has no verified adopted budget for this board and fiscal year.'}</p>
      </div>
      <BudgetSources citation={outcome.citation} />
    </>}
    {outcome.kind === 'budget' && <>
      <div className="community-budget-result" role="status">
        <p className="community-budget-total"><strong>{dollars.format(outcome.adoptedTotal)}</strong> adopted budget</p>
        <p className="community-budget-period">{outcome.boardLabel} · FY{outcome.fiscalYear}</p>
      </div>
      <table className="community-budget-breakdown">
        <caption>Adopted budget breakdown</caption>
        <thead><tr><th scope="col">Expense category</th><th scope="col">Amount</th></tr></thead>
        <tbody>{outcome.units.map(({ code, label, amount }) => <tr key={code}>
          <th scope="row">{label}</th><td>{dollars.format(amount)}</td>
        </tr>)}</tbody>
      </table>
      <BudgetSources citation={outcome.citation} />
    </>}
    <ReplyActions onNewQuestion={onNewQuestion} share={parameters && outcome.kind === 'budget' ? {
      replay: { area: 'community-budget', question, district: parameters.boardId, year: outcome.fiscalYear },
      withoutAddress: { area: 'community-budget', question: `What was the FY${outcome.fiscalYear} adopted budget for ${outcome.boardLabel}?`,
        district: parameters.boardId, year: outcome.fiscalYear },
    } : undefined} />
  </section>;
}
