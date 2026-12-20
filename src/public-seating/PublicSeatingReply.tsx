import { Armchair, ArrowUpRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { MobilityLinks, type ExploreMobility } from '../locations/MobilityLinks';
import { ReplyActions } from '../ReplyActions';
import { matchingSeats, seatingPoints, seatingRecord, seatingStatus, seatingType, type SeatingMatch, type SeatingResult } from './data';
import { seatingDataset, seatingMap, seatingProvenance, seatingQuestion, seatingRadius } from './query';
import './public-seating.css';

type Outcome = SeatingResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
type Actions = { onNewQuestion: () => void; onEdit: () => void; onRetry: () => void };

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const dateLabel = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
const distanceLabel = (distance: number) => distance < .01 ? 'Less than 0.01 mi away' : `${distance.toFixed(2)} mi away`;
const maxPins = 5;

function Source({ label, url }: { label: string; url: string }) {
  return <a href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function SeatDetails({ seat }: { seat: SeatingMatch }) {
  return <>
    <p>{seatingType(seat.subtype)} · {seatingStatus(seat.installed)} · {distanceLabel(seat.distance)}</p>
    {seat.crossStreets && <p>{seat.crossStreets}</p>}
  </>;
}

function SeatingResults({ result, onExplore, onNewQuestion }: { result: SeatingResult; onExplore: ExploreMobility; onNewQuestion: () => void }) {
  const { request: { location }, sourceDate, mapChecked } = result;
  const [backed, setBacked] = useState(result.request.backed);
  const matches = matchingSeats(result, backed);
  const points = seatingPoints(matches).slice(0, maxPins);
  const shown = points.reduce((count, point) => count + point.seats.length, 0);
  const first = matches[0];
  const map = useMapPreview<string>();
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);

  return <>
    <div className="answer-card public-seating-answer">
      <p role="status"><strong>{first ? first.label : backed
        ? 'No backed benches listed within half a mile' : 'No public seating listed within half a mile'}</strong></p>
      {first ? <>
        <SeatDetails seat={first} />
        <Source label={`DOT record ${first.id}`} url={seatingRecord(first.id)} />
      </> : <p>{backed ? 'Turn off the filter to check other seating types.' : 'Try another NYC street address or check the DOT seating map.'}</p>}
      <p><small>DOT inventory updated <time dateTime={sourceDate}>{dateLabel(sourceDate)}</time>.
        {' '}Installation checked against DOT’s map on <time dateTime={mapChecked}>{dateLabel(mapChecked)}</time>.</small></p>
    </div>
    <MobilityLinks current="public-seating" location={location} onExplore={onExplore} />
    <label className="public-seating-filter">
      <input type="checkbox" checked={backed} onChange={event => { map.close(); setBacked(event.target.checked); }} />
      With a back
    </label>
    {points.length > 0 && (boundaries ? <LocalResultsMap
      boundaries={boundaries} center={location.point} radius={seatingRadius} showRadius
      label="Public seating map" descriptionText="Numbered map pins match the seating list. Seats at the same location share a pin."
      interaction={map} markerCountLabel={`${points.length} seating ${points.length === 1 ? 'location' : 'locations'}`}
      markers={points.map(({ id, point, seats }) => ({
        id, point, name: seats.length === 1 ? seats[0].label : `${seats[0].label} · ${seats.length} seats`,
        unknown: seats.every(seat => !seat.installed),
        summary: <>{seats.map(seat => <div key={seat.id}>
          {seats.length > 1 && <strong>{seat.label}</strong>}
          <SeatDetails seat={seat} />
        </div>)}</>,
        sources: seats.map(({ id }) => ({ label: `DOT record ${id}`, url: seatingRecord(id) })),
      }))}
    /> : boundaries === null
      ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
      : <PendingLine text="Loading the local map…" />)}
    {first && <section className="public-seating-list" aria-label="Nearby seating">
      <h3>{matches.length > shown ? `Closest ${shown} of ${matches.length} listed seats`
        : `${shown} nearby ${shown === 1 ? 'seat' : 'seats'}`}</h3>
      <p>Within half a mile of {location.label}, by straight-line distance.</p>
      <ol role="list">{points.map(({ id, seats }, index) => <li key={id} className="local-map-result"
        data-active={(map.preview ?? map.selected) === id} {...map.hoverProps(id)}>
        {seats.map(seat => <div className="public-seating-entry" key={seat.id}>
          {boundaries ? <button type="button" {...map.buttonProps(id)} aria-label={`Show ${seat.label} on the map`}>
            <span aria-hidden="true">{index + 1}</span>{seat.label}
          </button> : <strong>{seat.label}</strong>}
          <SeatDetails seat={seat} />
          <Source label={`DOT record ${seat.id}`} url={seatingRecord(seat.id)} />
        </div>)}
      </li>)}</ol>
    </section>}
    <div className="public-seating-sources" aria-label="Public seating data sources">
      <Source label="NYC Open Data seating inventory" url={seatingDataset} />
      <Source label="DOT seating map" url={seatingMap} />
      <Source label="Snapshot provenance" url={seatingProvenance} />
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={first ? {
      replay: { area: 'public-seating', question: seatingQuestion(location.label, backed), place: location },
      withoutAddress: { area: 'public-seating', question: seatingQuestion('[NYC address]', backed), edit: true },
    } : undefined} />
  </>;
}

export function PublicSeatingReply({ outcome, onExplore, onNewQuestion, onEdit, onRetry }: { outcome: Outcome; onExplore: ExploreMobility } & Actions) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, []);

  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Armchair size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Find a place to sit</h2></div>
    {outcome.kind === 'loading' ? <PendingLine text="Checking the local seating inventory…" />
      : outcome.kind === 'public-seating' ? <SeatingResults onExplore={onExplore} result={outcome} onNewQuestion={onNewQuestion} />
      : <>
        <div className="answer-card">
          <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
          <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
            {outcome.kind === 'error' ? 'Retry seating lookup' : 'Edit question'}
          </button>
        </div>
        <ReplyActions onNewQuestion={onNewQuestion} />
      </>}
  </section>;
}
