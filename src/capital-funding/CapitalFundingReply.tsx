import { Landmark } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { capitalAmount, capitalCitation, type CapitalOutcome, type CapitalProject } from './data';
import { capitalBoroughs, capitalDataset, capitalProvenance } from './query';
import { capitalRecordHash } from './record-link';
import '../accountability/accountability.css';

type Outcome = CapitalOutcome | { kind: 'loading' } | { kind: 'error'; message: string };
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function ProjectMap({ project, citation, year }: { project: CapitalProject; citation: string; year: 2027 | 2028 }) {
  const { boundaries, retry } = useLocalMapSnapshot(Boolean(project.point));
  const interaction = useMapPreview<string>();
  if (!project.point) return null;
  if (boundaries === null) return <p>Map data couldn’t load. <button className="text-button" type="button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading the local map…" />;
  return <LocalResultsMap boundaries={boundaries} center={project.point} radius={0.25} interaction={interaction}
    showCenterPin={false} label="Capital project location" descriptionText="The pin marks the verified project site."
    markers={[{
      id: project.key, name: project.title, point: project.point,
      summary: <p>{project.address}<br />{dollars.format(capitalAmount(project, year))} · FY{year}</p>,
      sources: [{ label: 'Official Council budget', url: citation }],
    }]} />;
}

export function CapitalFundingReply({ outcome, onNewQuestion, onEdit, onRetry, onPick, onRefine, onTimeline }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void; onPick: (key: string, year: 2027 | 2028) => void;
  onRefine: (question: string) => void;
  onTimeline: (key: string) => void;
}) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const result = outcome.kind === 'capital-funding' ? outcome : undefined;
  const selected = result?.total === 1 ? result.projects[0] : undefined;
  const hash = selected && capitalRecordHash(selected.key);
  return <section className="conversation-reply accountability-reply" aria-labelledby={title}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Landmark size={19} /></span>
      <h2 id={title} tabIndex={-1} ref={heading}>City capital funding</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the Council capital budget…" />}
    {(outcome.kind === 'error' || outcome.kind === 'unsupported') && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.message}</p>
      <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
        {outcome.kind === 'error' ? 'Retry lookup' : 'Edit question'}
      </button>
    </div>}
    {result && selected && <ProjectAnswer result={result} project={selected} onTimeline={() => onTimeline(selected.key)} />}
    {result && !selected && <div className="answer-card">
      <p className="tracker-headline">{result.total ? 'Which funding record should I open?' : 'No matching funding record in this snapshot'}</p>
      {result.siteOnly && <p>Address searches cover verified project sites. Search by project name, borough, or Council Sub ID for other records.</p>}
      {result.siteBorough && <p><button type="button" className="text-button"
        onClick={() => onRefine(`Find FY${result.year} City capital funding in ${result.siteBorough}.`)}>
        Search funding records in {result.siteBorough}
      </button></p>}
      {!result.total && result.exact && <p>Check the Council Sub ID or use the project name.</p>}
      {result.total > result.projects.length && <p>Showing {result.projects.length} of {result.total} matches. Add a project name, agency, borough, or sponsor to narrow the results.</p>}
      {!!result.total && <ul>
        {result.projects.map(project => <li key={project.key}>
          <button type="button" className="tracker-open" onClick={() => onPick(project.key, result.year)}>{project.title} · {project.subId}</button>
          <p className="tracker-meta">{dollars.format(capitalAmount(project, result.year))} · FY{result.year} · {capitalBoroughs[project.borough]} · {project.sponsor}</p>
        </li>)}
      </ul>}
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {result && <footer className="tracker-meta">
      <p>FY2027 adopted budget, Part I Council additions. Figures are budgeted amounts.</p>
      <p><a href={capitalDataset} target="_blank" rel="noreferrer">NYC Open Data</a> · <a href={capitalProvenance} target="_blank" rel="noreferrer">Snapshot provenance</a></p>
    </footer>}
    {hash && <p className="tracker-share-note">The shared link contains only the public funding record ID.</p>}
    {outcome.kind !== 'loading' && <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion}
      link={hash ? () => sharedFragmentUrl(hash) : undefined} />}
  </section>;
}

function ProjectAnswer({ result, project, onTimeline }: {
  result: Extract<CapitalOutcome, { kind: 'capital-funding' }>; project: CapitalProject; onTimeline: () => void;
}) {
  const citation = capitalCitation(result.source, project);
  const year = result.year;
  const amount = capitalAmount(project, year);
  const otherYear = year === 2027 ? 2028 : 2027;
  return <>
    <div className="answer-card" data-capital-record={project.key}>
      <p className="tracker-meta">{project.agency} · {capitalBoroughs[project.borough]}</p>
      <h3>{project.title}</h3>
      <p className="tracker-headline" role="status">{dollars.format(amount)} · {year === 2027 ? 'FY2027 adopted addition' : 'FY2028 out-year amount in the FY2027 report'}</p>
      {(year === 2028 || project.amounts[1] > 0) && <p>{dollars.format(capitalAmount(project, otherYear))} · {otherYear === 2027 ? 'FY2027 adopted addition' : 'FY2028 out-year amount'}</p>}
      <p>Council Sub ID {project.subId} · Budget line {project.budgetLine}</p>
      <p>Sponsor · {project.sponsor || 'Unlisted in the source'}</p>
      {project.address && <p>{project.address}</p>}
      <p><a href={citation} target="_blank" rel="noreferrer">Official Council budget · PDF page {project.pdfPage}</a></p>
      <button type="button" className="tracker-open" onClick={onTimeline}>See planned commitments</button>
    </div>
    <ProjectMap project={project} citation={citation} year={year} />
  </>;
}
