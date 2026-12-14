import { ArrowUpRight, Map } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type FormEvent } from 'react';
import { isPermitDate } from '../after-hours/query';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import { clock, openStreetsRadius, type OpenStreetsMatch, type OpenStreetsResult } from './data';
import { nycPublicSchoolsCalendar, openStreetsCenterlines, openStreetsProvenance, openStreetsQuestion, openStreetsSource } from './query';
import './open-streets.css';

type Outcome = OpenStreetsResult | { kind: 'loading' } | { kind: 'clarify'; missing: string; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dateLabel = (date: string) => dateFormatter.format(new Date(`${date}T00:00:00Z`));
const closureLabel = { full: 'Full closure', school: 'School-day full closure', limited: 'Limited local access' } as const;
const scheduleSource = { label: 'NYC DOT’s Open Streets schedule', url: openStreetsSource };

function CorridorFacts({ match }: { match: OpenStreetsMatch }) {
  return <>
    <p>{match.fromStreet} to {match.toStreet} · {Math.round(match.distance * 1609.344)} m away</p>
    <p>{closureLabel[match.closure]}{match.closure === 'school' && ' · Applies only on school days. Confirm with the school.'}</p>
    {match.school && <p>{match.school}</p>}
    {match.windows.map(({ hours: [start, end, event], previousDay }, index) => <p key={index}>
      {event && `${event} · `}<strong>{clock(start)} to {clock(end)}</strong>
      {previousDay ? ' · Started the previous day' : end >= 1440 ? ' · Ends the following day' : ''}
    </p>)}
    {!match.hours && <p>Published hours are unavailable in this snapshot.</p>}
  </>;
}

function OpenStreetsResults({ result, onNewQuestion }: { result: OpenStreetsResult; onNewQuestion: () => void }) {
  const interaction = useMapPreview<string>();
  const { request, matches, total, snapshotDate, firstDate, lastDate, unmapped, publicSchoolException } = result;
  const { location, date } = request;
  const { boundaries, retry } = useLocalMapSnapshot(matches.length > 0);
  const headline = total ? `${total} ${total === 1 ? 'listing' : 'listings'} near ${location.label}`
    : date < firstDate || date > lastDate ? 'That date is outside the snapshot’s coverage'
      : 'No nearby Open Streets listings for this date';
  return <>
    <div className="answer-card">
      <p className="open-streets-headline" role="status">{headline}</p>
      <p>{dateLabel(date)} · Within half a mile · NYC local time</p>
      <p>Snapshot from {dateLabel(snapshotDate)}. Check NYC DOT for schedule changes.</p>
      {publicSchoolException && <p>NYC Public Schools calendar · {publicSchoolException}. School-day hours are omitted for verified NYC public school listings. Other schools follow their own calendars.</p>}
      {unmapped > 0 && <p>{unmapped} citywide listings have no verified map location. Check the DOT schedule for those locations.</p>}
    </div>
    {matches.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={openStreetsRadius}
      label="Open Streets map" descriptionText="Highlighted blocks and numbered pins match the Open Streets list. Open a pin for published hours."
      markerCountLabel={`${matches.length} mapped ${matches.length === 1 ? 'listing' : 'listings'}`} interaction={interaction}
      markers={matches.map(match => ({ id: match.id, name: match.street, point: match.point, lines: match.lines,
        summary: <CorridorFacts match={match} />, sources: [scheduleSource] }))} />
      : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
        : <PendingLine text="Loading the local map…" />)}
    {matches.length > 0 && <section className="open-streets-list" aria-label="Matching Open Streets">
      <h3>Matching streets</h3>
      {total > matches.length && <p>Showing {matches.length} of {total} listings.</p>}
      <ol role="list">{matches.map((match, index) => <li key={match.id} className="local-map-result"
        data-active={(interaction.preview ?? interaction.selected) === match.id} {...interaction.hoverProps(match.id)}>
        <button type="button" className="open-streets-name" {...interaction.buttonProps(match.id)}>
          <span aria-hidden="true">{index + 1}</span>{match.street}</button>
        <CorridorFacts match={match} />
      </li>)}</ol>
    </section>}
    <section className="open-streets-sources" aria-label="Open Streets data sources">
      <a href={scheduleSource.url} target="_blank" rel="noreferrer">{scheduleSource.label} <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={openStreetsCenterlines} target="_blank" rel="noreferrer">NYC Planning street centerlines <ArrowUpRight size={14} aria-hidden="true" /></a>
      {(publicSchoolException || matches.some(match => match.closure === 'school')) &&
        <a href={nycPublicSchoolsCalendar} target="_blank" rel="noreferrer">NYC Public Schools calendar <ArrowUpRight size={14} aria-hidden="true" /></a>}
      <a href={openStreetsProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'open-streets', date, question: openStreetsQuestion(location.label, date), place: location },
      withoutAddress: { area: 'open-streets', date, question: openStreetsQuestion('[NYC address]', date), edit: true },
    }} />
  </>;
}

export function OpenStreetsReply({ outcome, onNewQuestion, onEdit, onRetry, onDate }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void; onDate: (date: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const element = heading.current;
    element?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = element?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        element?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function submitDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = new FormData(event.currentTarget).get('open-streets-date');
    if (typeof date === 'string' && isPermitDate(date)) onDate(date);
  }

  return <section className="conversation-reply open-streets-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Map size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Open Streets</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking published Open Streets schedules…" />}
    {outcome.kind === 'open-streets' && <OpenStreetsResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'open-streets' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        {outcome.kind === 'clarify' && outcome.missing === 'date'
          ? <form className="open-streets-date" onSubmit={submitDate}>
            <label>Date <input name="open-streets-date" type="date" min="1900-01-01" max="2099-12-31" required /></label>
            <button className="text-button" type="submit">Check this date</button>
          </form>
          : <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
            {outcome.kind === 'error' ? 'Retry Open Streets lookup' : 'Edit question'}
          </button>}
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
