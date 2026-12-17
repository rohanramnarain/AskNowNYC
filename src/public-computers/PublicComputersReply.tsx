import { ArrowUpRight, Monitor } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { computerHours, computerMapPoints, computerSources, isBpl, matchingComputers, printingSource, reopeningDate,
  wheelchairLabel, type ComputerResult, type ComputerSite } from './data';
import { computerDataset, computerProvenance, computerQuestion, computerRadius, weekdays } from './query';
import './public-computers.css';

type Outcome = ComputerResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
type Actions = { onNewQuestion: () => void; onEdit: () => void; onRetry: () => void };

const dates = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const distanceLabel = (distance: number) => distance < .01 ? 'Less than 0.01 mi away' : `${distance.toFixed(2)} mi away`;
const pointLimit = 5;

function SourceLink({ label, url }: { label: string; url: string }) {
  return <a href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function PublishedDate({ date }: { date: string }) {
  return <time dateTime={date}>{dates.format(new Date(date + 'T00:00:00Z'))}</time>;
}

function AccessDetails({ site }: { site: ComputerSite }) {
  if (isBpl(site)) {
    return <p>Use an active library card or a <strong>$1 guest pass</strong>. Sessions end 15 minutes before closing.</p>;
  }
  if (site.accessNotes) return <p>{site.accessNotes}</p>;
  return <p>{site.accessRequirements === 'Y' ? 'Access requirements listed. Ask the operator for details.'
    : 'Check access requirements with the operator.'}</p>;
}

function WeeklyHours({ site }: { site: ComputerSite }) {
  return <details className="computer-hours">
    <summary>Published weekly hours</summary>
    <dl>{weekdays.map(day => <div key={day}><dt>{day}</dt><dd>{computerHours(site, day)}</dd></div>)}</dl>
  </details>;
}

function ComputerResults({ result, onNewQuestion }: { result: ComputerResult; onNewQuestion: () => void }) {
  const { request: { location, day }, sourceDate, surveyYear } = result;
  const [wheelchair, setWheelchair] = useState(result.request.wheelchair);
  const matching = matchingComputers(result, wheelchair);
  const points = computerMapPoints(matching).slice(0, pointLimit);
  const first = matching[0];
  const map = useMapPreview<string>();
  const highlighted = map.preview ?? map.selected;
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);
  const shown = points.reduce((count, point) => count + point.matches.length, 0);
  const hoursDay = day ?? 'Saturday';

  return <>
    <div className="answer-card computer-answer">
      <p className="computer-headline" role="status">{first ? first.site.name : 'No matching public computer sites in this snapshot'}</p>
      {first ? <>
        <p>{first.site.address} · {distanceLabel(first.distance)}</p>
        <p><strong>{hoursDay} hours</strong> · {computerHours(first.site, hoursDay)}</p>
        <p>{wheelchairLabel(first.site)}</p>
        <AccessDetails site={first.site} />
        <div className="computer-sources">{computerSources(first.site, sourceDate, surveyYear).map(source => <SourceLink key={source.url} {...source} />)}</div>
      </> : <p>{day || wheelchair ? 'No nearby listing confirms the requested hours or wheelchair access. Check the operator for current options.'
        : 'The survey lists no eligible fixed sites within one mile of this address.'}</p>}
      <p><small>{surveyYear} City inventory, updated <PublishedDate date={sourceDate} />. Published schedules can change. Check with the site before visiting.</small></p>
    </div>

    <label className="computer-filter">
      <input type="checkbox" checked={wheelchair} onChange={event => { map.close(); setWheelchair(event.target.checked); }} />
      Wheelchair-accessible only
    </label>

    {points.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={computerRadius}
      label="Public computer sites map" descriptionText="Numbered pins match the list. Sites at the same coordinates share a pin."
      interaction={map} showRadius
      markers={points.map(({ id, point, matches }) => ({
        id, point, name: matches.map(({ site }) => site.name).join(' · '),
        summary: <>{matches.map(({ site, distance }) => <div key={site.id}>
          {matches.length > 1 && <strong>{site.name}</strong>}
          <p>{hoursDay} hours · {computerHours(site, hoursDay)} · {distanceLabel(distance)}</p>
          <AccessDetails site={site} />
        </div>)}</>,
        sources: [...new Map(matches.flatMap(({ site }) =>
          computerSources(site, sourceDate, surveyYear).map(source => [source.url, source] as const))).values()],
      }))} /> : boundaries === null
      ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
      : <PendingLine text="Loading the local map…" />)}

    {first && <section className="computer-list" aria-label="Nearby public computer sites">
      <h3>{matching.length > shown ? `Closest ${shown} of ${matching.length} sites`
        : `${shown} nearby ${shown === 1 ? 'site' : 'sites'}`}</h3>
      <p>Within one mile of {location.label}, by straight-line distance.</p>
      <ol role="list">{points.map(({ id, matches }, index) => <li key={id} className="local-map-result"
        data-active={highlighted === id} {...map.hoverProps(id)}>
        {matches.map(({ site, distance }) => {
          const reopened = reopeningDate(site, sourceDate);
          return <div className="computer-entry" key={site.id}>
            <button type="button" className="computer-name" {...map.buttonProps(id)}>
              <span aria-hidden="true">{index + 1}</span>{site.name}
            </button>
            <p>{site.operator} · {site.address} · {distanceLabel(distance)}</p>
            <p>{wheelchairLabel(site)}{site.wheelchairNotes ? ` · ${site.wheelchairNotes}` : ''}</p>
            {site.audience && site.audience !== 'All NYC Residents' && <p>Serves {site.audience.toLowerCase()}.</p>}
            {site.assistiveTechnology === 'Y' && <p>Assistive technology listed.</p>}
            {reopened && <p>The operator confirmed reopening on <PublishedDate date={reopened} />.</p>}
            <AccessDetails site={site} />
            {isBpl(site) && <p>Printing is 10¢ per side in black and white or 50¢ in color. <SourceLink {...printingSource} /></p>}
            <WeeklyHours site={site} />
            <div className="computer-sources">{computerSources(site, sourceDate, surveyYear).map(source => <SourceLink key={source.url} {...source} />)}</div>
          </div>;
        })}
      </li>)}</ol>
    </section>}
    <div className="computer-sources" aria-label="Public computer data sources">
      <SourceLink label="NYC Open Data" url={computerDataset} />
      <SourceLink label="Snapshot provenance" url={computerProvenance} />
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'public-computers', question: computerQuestion(location.label, wheelchair, day), place: location },
      withoutAddress: { area: 'public-computers', question: computerQuestion('[NYC address]', wheelchair, day), edit: true },
    }} />
  </>;
}

export function PublicComputersReply({ outcome, onNewQuestion, onEdit, onRetry }: Actions & { outcome: Outcome }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = title?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Monitor size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Find a public computer</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the City’s computer center inventory…" />}
    {outcome.kind === 'public-computers' && <ComputerResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'loading' && outcome.kind !== 'public-computers' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry computer lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
