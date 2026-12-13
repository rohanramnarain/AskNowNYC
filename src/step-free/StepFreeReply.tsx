import { ArrowUpRight, TrainFront } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { stationRadius, type StationService, type StepFreeResult } from './data';
import { elevatorStatus, stationDataset, stationDirectory, stationProvenance, type CardinalDirection, type StationQuery } from './query';
import './step-free.css';

type Outcome = StepFreeResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/New_York' });
const metres = (miles: number) => Math.round(miles * 1609.344);
const mapSources = [{ label: 'MTA accessible station guide', url: stationDirectory }];

function directionLabel(label: string) {
  return /^(?:northbound|southbound|uptown|downtown)$/i.test(label) ? label : `Toward ${label}`;
}

function ServiceDetails({ services }: { services: StationService[] }) {
  return <ul className="step-free-services" role="list">{services.map(({ routes, departures, notes }, index) => {
    const way = departures.length === 2 ? 'Both directions' : directionLabel(departures[0].label);
    const endpoints = departures.map(({ label }) => label).join(' / ');
    const description = notes?.toLowerCase().startsWith(way.toLowerCase()) ? notes
      : [departures.length === 2 ? `${way} (${endpoints})` : way, notes].filter(Boolean).join(' · ');
    return <li key={index}>
      <strong>{routes[0] === 'SIR' ? 'Staten Island Railway' : routes.join(', ')}</strong>
      {' · '}{description}
    </li>;
  })}</ul>;
}

function shareQuestion({ routes, direction, system }: StationQuery, address: string) {
  const rail = system === 'sir' ? ' Staten Island Railway' : system === 'subway' ? ' subway' : '';
  const service = routes.length ? ` for ${routes.join('/')} trains` : '';
  const way = !direction ? '' : ['both directions', 'northbound', 'southbound'].includes(direction)
    ? ` ${direction}` : ` toward ${direction}`;
  return `Find step-free${rail} stations near ${address}${service}${way}.`;
}

function StationsResults({ result, onDirection, onNewQuestion }: {
  result: StepFreeResult; onDirection: (direction: CardinalDirection) => void; onNewQuestion: () => void;
}) {
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [mapAttempt, setMapAttempt] = useState(0);
  const map = useMapPreview<number>();
  const active = map.preview ?? map.selected;
  const { matches, needsDirection, request } = result;
  const closest = matches[0];
  useEffect(() => {
    if (needsDirection) return;
    let active = true;
    void loadLocalMapBoundaries().then(data => {
      if (active) setBoundaries(data);
    }, () => {
      if (active) setBoundaries(null);
    });
    return () => { active = false; };
  }, [mapAttempt, needsDirection]);

  const when = new Date(result.updatedAt);
  return <>
    <div className="answer-card step-free-answer">
      {needsDirection ? <>
        <p className="step-free-headline" role="status">Which direction are you traveling?</p>
        <p>The closest listed stop for these trains has step-free access in one direction.</p>
        <div className="step-free-actions">
          <button type="button" className="new-question-button" onClick={() => onDirection('northbound')}>Northbound</button>
          <button type="button" className="new-question-button" onClick={() => onDirection('southbound')}>Southbound</button>
        </div>
      </> : <>
        <p className="step-free-headline" role="status">{closest
          ? `${closest.name} is the closest listed match` : 'No verified match within one mile'}</p>
        {closest ? <>
          <p>{metres(closest.distance)} m from {request.location.label} · Straight-line distance to the station</p>
          <ServiceDetails services={closest.services} />
        </> : <p>The MTA snapshot has no nearby stop with published step-free access that matches this search.</p>}
      </>}
      <p>MTA snapshot from <time dateTime={result.updatedAt}>{date.format(when)}</time>.
        {' '}Routes reflect weekday daytime service. Check elevator and service status before traveling.</p>
      <a href={elevatorStatus} target="_blank" rel="noreferrer">Check MTA elevator status <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
    {!needsDirection && (boundaries ? <LocalResultsMap boundaries={boundaries} center={request.location.point} radius={stationRadius}
      label={`Step-free stations map near ${request.location.label}`}
      descriptionText="The address pin shows the searched location. Numbered pins match the station list and represent station locations."
      interaction={map} markers={matches.map(station => ({
        id: station.id, point: station.point, name: station.name,
        summary: <><p>{metres(station.distance)} m away · {station.borough}</p><ServiceDetails services={station.services} /></>,
        sources: mapSources,
      }))} /> : boundaries === null
        ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={() => {
          setBoundaries(undefined);
          setMapAttempt(attempt => attempt + 1);
        }}>Retry map</button></p> : <PendingLine text="Loading the local map…" />)}
    {closest && !needsDirection && <section className="step-free-list" aria-label="Matching step-free stations">
      <h3>Matching step-free stations</h3>
      <ol>{matches.map((station, index) => <li key={station.id} className="local-map-result"
        data-active={active === station.id} {...map.hoverProps(station.id)}>
        <button type="button" className="step-free-station" {...map.buttonProps(station.id)}>
          <span aria-hidden="true">{index + 1}</span>{station.name}
        </button>
        <p>{station.borough} · {metres(station.distance)} m</p>
        <ServiceDetails services={station.services} />
      </li>)}</ol>
    </section>}
    <section className="step-free-source-links" aria-label="Step-free station sources">
      <a href={stationDirectory} target="_blank" rel="noreferrer">MTA accessible station guide <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={stationDataset} target="_blank" rel="noreferrer">MTA station data <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={stationProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={needsDirection ? undefined : {
      replay: { area: 'step-free', question: shareQuestion(request, request.location.label), place: request.location },
      withoutAddress: { area: 'step-free', question: shareQuestion(request, '[NYC address]'), edit: true },
    }} />
  </>;
}

export function StepFreeReply({ outcome, onNewQuestion, onEdit, onRetry, onDirection }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onDirection: (direction: CardinalDirection) => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      if (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight)) {
        title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply step-free-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><TrainFront size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Find step-free stations</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking station accessibility on this device…" />}
    {outcome.kind === 'stations' && <StationsResults result={outcome} onDirection={onDirection} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'stations' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        {outcome.kind === 'error' ? <button type="button" className="text-button" onClick={onRetry}>Retry station lookup</button>
          : outcome.kind === 'clarify' ? <button type="button" className="text-button" onClick={onEdit}>Enter an address</button>
            : <a href={elevatorStatus} target="_blank" rel="noreferrer">Open MTA elevator status</a>}
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
