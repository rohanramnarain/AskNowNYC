import { CalendarClock } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { capitalAmount, capitalCitation } from '../capital-funding/data';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { comparisonYears, timelineLineCitation, timelinePlanCitations, timelineReviewCitation, type TimelineOutcome } from './data';
import { displayTimelineLine, timelinePlanningSource, timelineProvenance } from './query';
import { timelineRecordHash, type TimelineTarget } from './record-link';
import '../accountability/accountability.css';
import './capital-timeline.css';

type Timeline = Extract<TimelineOutcome, { kind: 'capital-timeline' }>;
type Outcome = TimelineOutcome | { kind: 'loading' } | { kind: 'error'; message: string };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const deltaCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
const months = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const money = (amount?: number) => amount === undefined ? 'Unlisted' : currency.format(amount);

export function CapitalTimelineReply({ outcome, onPick, onEdit, onRetry, onNewQuestion }: {
  outcome: Outcome; onPick: (target: TimelineTarget) => void; onEdit: () => void; onRetry: () => void; onNewQuestion: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const selected = outcome.kind === 'capital-timeline' ? outcome : undefined;
  return <section className="conversation-reply accountability-reply capital-timeline" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><CalendarClock size={19} /></span>
      <h2 id={headingId} tabIndex={-1} ref={heading}>Capital funding timeline</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking two OMB capital plans…" />}
    {(outcome.kind === 'unsupported' || outcome.kind === 'error') && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.message}</p>
      <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
        {outcome.kind === 'error' ? 'Retry funding timeline' : 'Edit question'}
      </button>
    </div>}
    {outcome.kind === 'capital-timeline-choices' && <div className="answer-card">
      <p className="tracker-headline">{outcome.message}</p>
      {outcome.total > outcome.choices.length && <p>Showing {outcome.choices.length} of {outcome.total} matches. Add a project name or budget line to narrow the list.</p>}
      {!!outcome.choices.length && <ul role="list" className="capital-timeline-choices">
        {outcome.choices.map(choice => <li key={timelineRecordHash(choice.target)}>
          <button type="button" className="tracker-open" onClick={() => onPick(choice.target)}>{choice.label}</button>
          <p className="tracker-meta">{choice.detail}</p>
        </li>)}
      </ul>}
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {selected && <>
      <h3 className="capital-timeline-title">{selected.projectName ?? selected.title}</h3>
      {selected.adopted && <div className="answer-card" data-timeline-adopted>
        <p className="tracker-meta">Council adopted funding · FY2027</p>
        <p className="tracker-headline">{money(capitalAmount(selected.adopted.project, 2027))}</p>
        <p>Council Sub ID {selected.adopted.project.subId} · Budget line {selected.adopted.project.budgetLine}</p>
        {selected.adopted.project.address && <p>{selected.adopted.project.address}</p>}
        <p><a href={capitalCitation(selected.adopted.source, selected.adopted.project)} target="_blank" rel="noreferrer">
          Official Council budget · PDF page {selected.adopted.project.pdfPage}
        </a></p>
      </div>}
      {selected.projectName && <ProjectCommitments result={selected} />}
      <LineComparison result={selected} />
      {selected.points?.length ? <TimelineMap result={selected} /> : null}
      <footer className="tracker-meta">
        <p>Figures reflect the dated sources listed above. The shared link includes public record and release IDs.</p>
        <p><a href={timelineProvenance} target="_blank" rel="noreferrer">Snapshot provenance</a></p>
      </footer>
    </>}
    {outcome.kind !== 'loading' && <ReplyActionButtons onNewQuestion={onNewQuestion}
      link={selected ? () => sharedFragmentUrl(timelineRecordHash(selected.target)) : undefined} />}
  </section>;
}

function ProjectCommitments({ result }: { result: Timeline }) {
  const rows = result.reviewed ?? [];
  const lineLabel = (code: string) => displayTimelineLine(code, code.startsWith('LB') ? 'LB' : '');
  return <div className="capital-timeline-evidence" data-timeline-planned>
    <h4>OMB planned project commitments</h4>
    {rows.length > 0 ? <>
      <p className="tracker-meta">OMB project {rows[0][0]}</p>
      {timelinePlanCitations.map(({ release, label }) => {
        const entries = rows.filter(row => row[2] === release);
        if (!entries.length) return null;
        return <div className="capital-timeline-release" key={release}>
          <h5>{label}</h5>
          <ul role="list">
            {entries.map(([id, line, release, month, amount, page, activity]) =>
              <li key={`${id}-${line}-${activity}`}>
                <strong>{money(amount)} planned for {months.format(new Date(month + '-01T00:00:00Z'))}</strong>
                <span> · Construction on {lineLabel(line)} ({activity})</span>
                <p><a href={timelineReviewCitation(release, page)} target="_blank" rel="noreferrer">
                  OMB project detail for {lineLabel(line)} · PDF page {page}
                </a></p>
              </li>)}
          </ul>
        </div>;
      })}
      <p className="tracker-meta">Both releases schedule the same LB K001 activity for June 2027. September also lists a separate LB D104 activity. The cited records provide no direct link between the Council Sub ID and the OMB project ID.</p>
    </> : <p>The sources used for this comparison verify budget-line totals. This project’s own commitment timing is unverified.</p>}
  </div>;
}

function LineComparison({ result }: { result: Timeline }) {
  const { label, code, lineRows } = result;
  if (!lineRows.length) return <div className="capital-timeline-evidence">
    <p>Budget line {label} is unlisted in both OMB releases.</p>
  </div>;
  return <section className="capital-timeline-evidence" aria-label={`Budget line ${label} comparison`}>
    <h4>Planned commitments for budget line {label}</h4>
    {result.projectName && <p className="tracker-meta">These totals cover the whole budget line, including any other projects listed on it.</p>}
    {lineRows.map(row => {
      const years = comparisonYears(row);
      const comparable = years.every(item => item.delta !== undefined);
      const total = (column: 'before' | 'after' | 'delta') => years.reduce((sum, item) => sum + (item[column] ?? 0), 0);
      const heading = row[1] === 0 ? 'City funds' : 'Non-City funds';
      return <div className="capital-timeline-series" key={heading}>
        <table>
          <caption>{heading} · FY2027–FY2030</caption>
          <thead><tr>
            <th scope="col">Year</th><th scope="col">May 2026</th><th scope="col">September 2026</th><th scope="col">Change</th>
          </tr></thead>
          <tbody>{years.map(({ year, before, after, delta }) => <tr key={year} data-fiscal-year={year}>
            <th scope="row">FY{year}</th><td>{money(before)}</td><td>{money(after)}</td>
            <td>{delta === undefined ? '—' : deltaCurrency.format(delta)}</td>
          </tr>)}</tbody>
          {comparable && <tfoot><tr>
            <th scope="row">Four years</th><td>{money(total('before'))}</td><td>{money(total('after'))}</td>
            <td>{deltaCurrency.format(total('delta'))}</td>
          </tr></tfoot>}
        </table>
        {row[4] && <p className="tracker-meta">May also lists {money(row[4][0])} in FY2026, outside the shared comparison window.</p>}
      </div>;
    })}
    {lineRows.every(row => row[1] === 0) && <p className="tracker-meta">Neither release lists a Non-City funding row for this line.</p>}
    <p className="capital-timeline-citations">{timelinePlanCitations.map(({ release, label }, index) =>
      <a key={release} href={timelineLineCitation(code, index === 0 ? 0 : 1)} target="_blank" rel="noreferrer">{label}</a>)}</p>
    <p className="tracker-meta">OMB’s figures show planned commitments. Actual payments require a separate spending record.</p>
  </section>;
}

function TimelineMap({ result }: { result: Timeline }) {
  const points = result.points?.slice(0, 8) ?? [];
  const { boundaries, retry } = useLocalMapSnapshot(Boolean(points.length));
  const interaction = useMapPreview<string>();
  if (!points.length) return null;
  if (boundaries === null) return <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading the local map…" />;
  const name = result.projectName ?? result.title;
  const publicSources = result.adopted ? [{ label: 'Official Council budget', url: capitalCitation(result.adopted.source, result.adopted.project) }] :
    [{ label: 'NYC Planning project data', url: timelinePlanningSource }];
  return <>
    <LocalResultsMap boundaries={boundaries} center={points.length === 1 ? points[0].point : undefined}
      viewPoints={points.map(entry => entry.point)} radius={0.25} interaction={interaction} showCenterPin={false}
      label="Funding timeline project map" descriptionText="The map shows published project locations."
      markers={points.map(({ point, verified, label }, index) => ({
        id: String(index), point, name, summary: <p>{label ?? (verified ? 'Verified project site' : 'Location published by NYC Planning')}</p>,
        sources: publicSources,
      }))} />
    <p className="tracker-meta">{points[0].verified ? 'Pin at the verified library address.' :
      `Showing ${points.length} published ${points.length === 1 ? 'point' : 'points'}. NYC Planning locations can be approximate.`}</p>
  </>;
}
