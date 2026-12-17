import { ArrowUpRight, Construction } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { groupParkMatches, matchingParkProjects, parkPhases, parkProjectSources, type ParkProjectMatch, type ParkProjectResult } from './data';
import { parkProjectDataset, parkProjectFilters, parkProjectProvenance, parkProjectQuestion, parkProjectRadius, type ParkProjectFilter } from './query';
import './park-projects.css';

type Outcome = ParkProjectResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'unsupported' | 'error'; message: string };
type Actions = { onNewQuestion: () => void; onEdit: () => void; onRetry: () => void };
const maxPins = 12;
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function SourceLink({ label, url }: { label: string; url: string }) {
  return <a className="park-project-link" href={url} target="_blank" rel="noreferrer">
    {label}<ArrowUpRight size={14} aria-hidden="true" />
  </a>;
}

function Schedule({ project }: { project: ParkProjectMatch['project'] }) {
  const date = project.phase === 'completed' ? project.completed : project.forecast;
  if (!date) return <p>{project.phase === 'completed' ? 'No completion date published.' : 'No construction completion estimate published.'}</p>;
  const label = project.phase === 'completed' ? 'Construction completed'
    : project.forecastKind === 'adjusted' ? 'Adjusted construction estimate' : 'Projected construction completion';
  return <p>{label} <strong><time dateTime={date}>{monthLabel.format(new Date(date))}</time></strong>
    {project.phase !== 'completed' && date < project.updated ? ' · Check Parks for an updated estimate.' : ''}</p>;
}

function ProjectResults({ result, onNewQuestion }: { result: ParkProjectResult; onNewQuestion: () => void }) {
  const { location } = result.request;
  const [filter, setFilter] = useState(result.request.filter);
  const phaseId = useId();
  const matching = matchingParkProjects(result.nearby, filter);
  const allPoints = groupParkMatches(matching, match => match.pointId);
  const points = allPoints.slice(0, maxPins);
  const ranks = new Map(points.map(([point], index) => [point.pointId, index + 1]));
  const grouped = groupParkMatches(matching.filter(match => ranks.has(match.pointId)), match => match.project.id);
  const count = new Set(matching.map(({ project }) => project.id)).size;
  const first = matching[0];
  const map = useMapPreview<string>();
  const active = map.preview ?? map.selected;
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);

  return <>
    <div className="answer-card park-project-answer">
      <p className="park-project-count" role="status">{count
        ? `${count} matching park ${count === 1 ? 'project' : 'projects'}`
        : 'No matching park projects in this snapshot'}</p>
      <p>{location.label} · Within half a mile, straight-line distance</p>
      {first ? <>
        <p><strong>Closest site · {first.site.name}</strong> · {first.distance.toFixed(2)} mi away</p>
        <p>Published phase · {parkPhases[first.project.phase]}</p>
        <Schedule project={first.project} />
        <p>{first.project.sites.length > 1 && 'The schedule covers the whole project. '}
          Project record updated <time dateTime={first.project.updated}>{dateLabel.format(new Date(first.project.updated))}</time>.</p>
        <div className="park-project-links">{parkProjectSources(first.project.id).map(source =>
          <SourceLink key={source.url} {...source} />)}</div>
      </> : result.nearby.length > 0 && <p>Choose another phase to see other nearby projects.</p>}
    </div>

    <div className="park-project-filter">
      <label htmlFor={phaseId}>Project phase</label>
      <select id={phaseId} value={filter} onChange={event => {
        map.close();
        setFilter(event.target.value as ParkProjectFilter);
      }}>
        {(Object.entries(parkProjectFilters) as [ParkProjectFilter, string][]).map(([value, label]) =>
          <option key={value} value={value}>{label}</option>)}
      </select>
    </div>

    {points.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={parkProjectRadius}
      label="Park projects map" descriptionText="Numbered site pins match the nearby projects list. Sites with the same coordinates share a pin."
      markerCountLabel={`${points.length} mapped ${points.length === 1 ? 'site' : 'sites'}`}
      showCenterPin={false} showRadius interaction={map}
      markers={points.map(matches => {
        const [{ pointId, site }] = matches;
        const projects = groupParkMatches(matches, match => match.project.id).map(([match]) => match.project);
        return { id: pointId, point: site.point,
          name: [...new Set(matches.map(match => match.site.name))].join(' · '),
          summary: <>{projects.map(project => <div key={project.id}>
            <p><strong>{project.title}</strong> · {parkPhases[project.phase]}</p>
            <Schedule project={project} />
            {project.sites.length > 1 && <p>The schedule covers the whole project.</p>}
          </div>)}</>,
          sources: projects.flatMap(project => parkProjectSources(project.id)),
        };
      })} /> : boundaries === null
      ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
      : <PendingLine text="Loading the local map…" />)}

    {grouped.length > 0 && <section className="park-project-list" aria-label="Nearby park projects">
      {points.length < allPoints.length && <p>Showing the {points.length} closest of {allPoints.length} mapped sites.</p>}
      <ol role="list">{grouped.map(matches => {
        const [{ project }] = matches;
        return <li key={project.id} className="park-project-group">
          <h3>{project.title}</h3>
          <p>{parkPhases[project.phase]}</p>
          <Schedule project={project} />
          {matches.map(({ site, distance, pointId }) => <div key={site.id} className="local-map-result"
            data-active={active === pointId} {...map.hoverProps(pointId)}>
            <button type="button" className="park-project-site" {...map.buttonProps(pointId)}>
              <span aria-hidden="true">{ranks.get(pointId)}</span>{site.name}
            </button>
            <p>{distance.toFixed(2)} mi away{site.description && site.description !== site.name ? ` · ${site.description}` : ''}</p>
          </div>)}
        </li>;
      })}</ol>
    </section>}

    <div className="park-project-sources" role="group" aria-label="NYC Parks data sources">
      <p>Snapshot published <time dateTime={result.sourceDate}>{dateLabel.format(new Date(result.sourceDate))}</time>.</p>
      <SourceLink label="NYC Parks Capital Project Tracker data" url={parkProjectDataset} />
      <SourceLink label="Snapshot provenance" url={parkProjectProvenance} />
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'park-projects', question: parkProjectQuestion(location.label, filter), place: location },
      withoutAddress: { area: 'park-projects', question: parkProjectQuestion('[NYC address]', filter), edit: true },
    }} />
  </>;
}

export function ParkProjectsReply({ outcome, onNewQuestion, onEdit, onRetry }: Actions & { outcome: Outcome }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const rect = title?.getBoundingClientRect();
      if (rect && (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Construction size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Park projects near you</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the Parks project tracker…" />}
    {outcome.kind === 'park-projects' && <ProjectResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'park-projects' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry park project lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
