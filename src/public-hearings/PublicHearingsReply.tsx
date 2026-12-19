import { ArrowUpRight, CalendarDays } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type FormEvent } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { isPermitDate } from '../after-hours/query';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import type { ShareResult, SharedQuestion } from '../shared-question';
import { hearingSource, hearingsRadius, type HearingMatch, type HearingNotice, type HearingsResult } from './data';
import { areaHearingQuestion, cityRecordSite, hearingsProvenance, nearbyHearingQuestion } from './query';
import './public-hearings.css';

type Outcome = HearingsResult | { kind: 'loading' } | { kind: 'clarify'; missing: string; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };

const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const timeFormatter = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const dateLabel = (date: string) => dateFormatter.format(new Date(`${date}T00:00:00Z`));
// The feed uses NYC wall-clock times. Format the published hour without applying a browser timezone offset.
const timeLabel = (time: string) => timeFormatter.format(new Date(`${time}Z`)).replace(':00', '').replace('AM', 'a.m.').replace('PM', 'p.m.');
const formats = { hybrid: 'In person and online', remote: 'Remote hearing', 'in-person': 'In person' };

function NoticeLink({ notice }: { notice: HearingNotice }) {
  const source = hearingSource(notice);
  return <a href={source.url} target="_blank" rel="noreferrer">{source.label} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function HearingFacts({ match }: { match: HearingMatch }) {
  const { session, notice, distance } = match;
  return <>
    <p>{notice.agency}</p>
    <p><strong>{timeLabel(session.at)}{session.end && `–${timeLabel(session.end)}`} Eastern</strong>
      {notice.status === 'corrected' && ' · Corrected notice'}
      {notice.status === 'cancelled' && ' · Cancelled'}</p>
    {session.venue && <p>{session.venue.address}{distance !== undefined && ` · ${distance.toFixed(2)} mi away`}</p>}
    {session.format && <p>{formats[session.format]}</p>}
    {!session.venue && session.format !== 'remote' && notice.status !== 'cancelled' && <p>Venue unverified. See the notice for details.</p>}
  </>;
}

function HearingResults({ result, onNewQuestion }: { result: HearingsResult; onNewQuestion: () => void }) {
  const { request: { scope, date }, matches, total, cancellations, unverifiedDates, snapshotDate, firstDate, lastDate } = result;
  const interaction = useMapPreview<string>();
  const location = 'location' in scope ? scope.location : undefined;
  const mapped = matches.flatMap(match => match.session.venue?.point && match.notice.status !== 'cancelled'
    ? [{ match, point: match.session.venue.point }] : []);
  const { boundaries, retry } = useLocalMapSnapshot(mapped.length > 0);
  const viewPoints = mapped.length > 1 ? mapped.map(({ point }) => point) : undefined;
  const center = location?.point ?? (viewPoints ? undefined : mapped[0]?.point);
  const area = 'borough' in scope ? scope.borough : 'NYC';
  const highlighted = matches.find(match => match.key === interaction.selected) ?? matches[0];
  const publicNotice: SharedQuestion | undefined = highlighted ? {
    area: 'public-hearings', date, noticeId: highlighted.notice.id,
    question: `Show the City Record public hearing notice ${highlighted.notice.id} on ${date}.`,
  } : undefined;
  const share: ShareResult | undefined = location ? {
    replay: { area: 'public-hearings', date, place: location, question: nearbyHearingQuestion(location.label, date) },
    withoutAddress: publicNotice ?? {
      area: 'public-hearings', date, question: nearbyHearingQuestion('[NYC address]', date), edit: true,
    },
  } : 'noticeId' in scope ? publicNotice && { replay: publicNotice }
    : { replay: { area: 'public-hearings', date, question: areaHearingQuestion(area, date) } };
  const scopeLabel = location ? `within half a mile of ${location.label}`
    : 'noticeId' in scope ? 'for this notice' : `in ${area}`;
  const headline = date < firstDate || date > lastDate ? 'That date is outside the snapshot’s coverage'
    : total ? `${total} ${total === 1 ? 'hearing' : 'hearings'} ${scopeLabel}`
      : `No matching hearings ${scopeLabel}`;

  return <>
    <div className="answer-card">
      <p className="hearings-headline" role="status">{headline}</p>
      <p>{dateLabel(date)}{date < snapshotDate && ' · Past date'}</p>
      {highlighted && <p><strong>{timeLabel(highlighted.session.at)} Eastern</strong>
        {highlighted.session.venue && ` · ${highlighted.session.venue.address}`}
        {highlighted.session.format && ` · ${formats[highlighted.session.format]}`}
        {highlighted.notice.status === 'corrected' && ' · Corrected notice'}</p>}
      {highlighted && <NoticeLink notice={highlighted.notice} />}
      <p>Snapshot from {dateLabel(snapshotDate)}. Coverage runs from {dateLabel(firstDate)} through {dateLabel(lastDate)}.
        Check the City Record for updates.</p>
    </div>
    {mapped.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={center} viewPoints={viewPoints}
      radius={hearingsRadius} showCenterPin={Boolean(location)} showRadius={Boolean(location)} streetBackdrop={!viewPoints || Boolean(location)}
      label="Public hearings map" descriptionText="Pins show verified hearing venues. Open a pin for hearing details and its official notice."
      markerCountLabel={`${mapped.length} mapped ${mapped.length === 1 ? 'hearing' : 'hearings'}`} interaction={interaction}
      markers={mapped.map(({ match, point }) => ({ id: match.key, point, name: match.notice.title,
        summary: <HearingFacts match={match} />, sources: [hearingSource(match.notice)] }))} />
      : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
        : <PendingLine text="Loading the hearing map…" />)}
    {matches.length > 0 && <section className="hearings-list" aria-label="Matching public hearings">
      <h3>Hearing notices</h3>
      {total > matches.length && <p>Showing {matches.length} of {total} hearings.</p>}
      <ol role="list">{matches.map(match => {
        const pin = mapped.findIndex(marker => marker.match === match);
        return <li key={match.key} className="local-map-result" data-active={(interaction.preview ?? interaction.selected) === match.key}
          {...(pin >= 0 ? interaction.hoverProps(match.key) : {})}>
          {pin >= 0 && boundaries ? <button type="button" className="hearing-name" {...interaction.buttonProps(match.key)}>
            <span aria-hidden="true">{pin + 1}</span>{match.notice.title}</button> : <h4>{match.notice.title}</h4>}
          <HearingFacts match={match} />
          <NoticeLink notice={match.notice} />
        </li>;
      })}</ol>
    </section>}
    {cancellations.length > 0 && <section className="hearings-list" aria-label="Cancelled hearings">
      <h3>Cancelled hearings</h3>
      <ul className="hearings-cancellations" role="list">{cancellations.map(match => <li key={match.key}>
        <h4>{match.notice.title}</h4>
        <HearingFacts match={match} />
        <NoticeLink notice={match.notice} />
      </li>)}</ul>
    </section>}
    {unverifiedDates.length > 0 && <details className="hearings-undated">
      <summary>{unverifiedDates.length} notices with unverified event dates</summary>
      <p>These notices were published for this date. Check the source for the schedule.</p>
      <ul>{unverifiedDates.map(notice => <li key={notice.id}>{notice.title} · <NoticeLink notice={notice} /></li>)}</ul>
    </details>}
    <section className="hearings-sources" aria-label="Public hearings data sources">
      <a href={cityRecordSite} target="_blank" rel="noreferrer">City Record Online <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={hearingsProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={share} />
  </>;
}

export function PublicHearingsReply({ outcome, onNewQuestion, onEdit, onRetry, onDate }: {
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
    const date = new FormData(event.currentTarget).get('hearing-date');
    if (typeof date === 'string' && isPermitDate(date)) onDate(date);
  }
  return <section className="conversation-reply public-hearings-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><CalendarDays size={19} /></span>
      <h2 ref={heading} id={headingId} tabIndex={-1}>Public hearings</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking City Record notices…" />}
    {outcome.kind === 'public-hearings' && <HearingResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'public-hearings' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        {outcome.kind === 'clarify' && outcome.missing === 'date' ? <form className="hearing-date" onSubmit={submitDate}>
          <label>Date <input name="hearing-date" type="date" min="1900-01-01" max="2099-12-31" required /></label>
          <button type="submit" className="text-button">Check this date</button>
        </form> : <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry hearings lookup' : 'Edit question'}</button>}
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
