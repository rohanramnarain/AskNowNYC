import { ReceiptText } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { capitalAmount, capitalCitation } from '../capital-funding/data';
import { CapitalProjectMap } from '../capital-timeline/CapitalProjectMap';
import { timelineRecordHash } from '../capital-timeline/record-link';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { spendingCitation, type SpendingOutcome } from './data';
import { spendingProvenance } from './query';
import { spendingRecordHash, type SpendingKey } from './record-link';
import '../accountability/accountability.css';
import '../capital-timeline/capital-timeline.css';

type Result = Extract<SpendingOutcome, { kind: 'capital-spending' }>;
type Outcome = SpendingOutcome | { kind: 'loading' } | { kind: 'error'; message: string };
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export function CapitalSpendingReply({ outcome, onPick, onEdit, onRetry, onNewQuestion }: {
  outcome: Outcome; onPick: (key: SpendingKey) => void; onEdit: () => void; onRetry: () => void; onNewQuestion: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const selected = outcome.kind === 'capital-spending' ? outcome : undefined;
  return <section className="conversation-reply accountability-reply capital-timeline" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ReceiptText size={19} /></span>
      <h2 id={headingId} tabIndex={-1} ref={heading}>Reported capital spending</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the City’s spending snapshot…" />}
    {(outcome.kind === 'unsupported' || outcome.kind === 'error') && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.message}</p>
      <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
        {outcome.kind === 'error' ? 'Retry spending lookup' : 'Edit question'}
      </button>
    </div>}
    {outcome.kind === 'spending-choices' && <div className="answer-card">
      <p className="tracker-headline">Which capital project should I open?</p>
      {outcome.total > outcome.projects.length && <p>Showing {outcome.projects.length} of {outcome.total} matches. Add a project name or FMS ID to narrow the list.</p>}
      <ul className="capital-timeline-choices" role="list">
        {outcome.projects.map(project => <li key={spendingRecordHash(project.key)}>
          <button type="button" className="tracker-open" onClick={() => onPick(project.key)}>{project.name}</button>
          <p className="tracker-meta">{project.key.agency} / {project.key.id}{project.borough && ` · ${project.borough}`}</p>
        </li>)}
      </ul>
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {selected && <SpendingDetails result={selected} />}
    {outcome.kind !== 'loading' && <ReplyActionButtons onNewQuestion={onNewQuestion}
      link={selected ? () => sharedFragmentUrl(spendingRecordHash(selected.project.key)) : undefined} />}
  </section>;
}

function SpendingDetails({ result }: { result: Result }) {
  const { project, requestedYear, adopted, points } = result;
  const annual = requestedYear !== undefined ? project.years.find(row => row[0] === requestedYear) : undefined;
  const projectSource = spendingCitation(project.key, 'project');
  const timeline = adopted ? timelineRecordHash({ kind: 'funding', id: adopted.project.key })
    : project.planningId ? timelineRecordHash({ kind: 'project', id: project.planningId }) : undefined;
  return <>
    <h3 className="capital-timeline-title">{project.name}</h3>
    {requestedYear !== undefined && <div className="answer-card" data-spending-year-answer={requestedYear}>
      {annual ? <>
        <p className="tracker-headline">{annual[4] === null ? `FY${requestedYear} spending is unlisted.` : `${dollars.format(annual[4])} reported in FY${requestedYear}`}</p>
        <p><a href={spendingCitation(project.key, 'fiscal', requestedYear)} target="_blank" rel="noreferrer">Official FY{requestedYear} spending row</a></p>
      </> : <p className="tracker-headline">The dashboard has no FY{requestedYear} row for this project.</p>}
    </div>}
    <div className="answer-card" data-spending-total>
      <p className="tracker-headline">{dollars.format(project.spent)} reported spent to date</p>
      <p>Dashboard project budget: <strong>{dollars.format(project.budget)}</strong></p>
      <p>{project.key.agency} / {project.key.id}{project.borough && ` · ${project.borough}`}</p>
      <p className="tracker-meta">September 2026 dashboard · Financial data dated {dateLabel.format(new Date(`${result.financialDate}T00:00:00Z`))}</p>
      <p><a href={projectSource} target="_blank" rel="noreferrer">Official project budget and spending total</a></p>
    </div>
    {project.schedules.length > 1 && <details className="capital-timeline-evidence">
      <summary>{project.schedules.length} linked agency schedules</summary>
      <p className="tracker-meta">The reported spending figure covers the whole financial project.</p>
      <ul>{project.schedules.map(([pid, title]) => <li key={pid ?? 'unassigned'}>
        {title || 'Agency schedule'}{pid && ` · Schedule ${pid}`}
      </li>)}</ul>
    </details>}
    <section className="capital-timeline-evidence" aria-label="Spending by fiscal year">
      <h4>Spending by fiscal year</h4>
      {project.years.length ? <>
        <div className="capital-timeline-series">
          <table aria-label="Published fiscal-year spending">
            <thead><tr><th scope="col">Fiscal year</th><th scope="col">Published budget</th><th scope="col">Reported spending</th></tr></thead>
            <tbody>{project.years.map(([year, budget, , , spending]) => <tr key={year} data-fiscal-year={year}>
              <th scope="row">FY{year}</th><td>{dollars.format(budget)}</td><td>{spending === null ? 'Unlisted' : dollars.format(spending)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="tracker-meta">Unlisted means the spending field is blank in the published row.</p>
        <p><a href={spendingCitation(project.key, 'fiscal')} target="_blank" rel="noreferrer">Official fiscal-year spending records</a></p>
      </> : <p>The dashboard has no fiscal-year rows for this project.</p>}
    </section>
    {points.length > 0 ? <CapitalProjectMap points={points} name={project.name} label="Capital spending project map"
      sources={[{ label: 'Official capital project record', url: projectSource }]} />
      : <p className="tracker-meta">A verified project site or published map point is unavailable in this lookup.</p>}
    {adopted && <section className="capital-timeline-evidence" aria-label="Council adopted funding">
      <h4>Council adopted funding</h4>
      <p>{dollars.format(capitalAmount(adopted.project, 2027))} FY2027 designation · {adopted.project.subId}</p>
      <p><a href={capitalCitation(adopted.source, adopted.project)} target="_blank" rel="noreferrer">Official Council budget · PDF page {adopted.project.pdfPage}</a></p>
    </section>}
    <footer className="capital-timeline-citations tracker-meta">
      {timeline && <a href={timeline}>See the OMB funding timeline</a>}
      <a href={spendingProvenance} target="_blank" rel="noreferrer">Snapshot provenance</a>
    </footer>
  </>;
}
