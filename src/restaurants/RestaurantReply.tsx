import { ArrowUpRight, ClipboardList } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import type { BoundaryPoint } from '../boundaries/types';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { restaurantRadius, type RestaurantMatch, type RestaurantResult } from './data';
import { abcEats, restaurantDataset, restaurantProvenance, restaurantRecordUrl, type GradeFilter } from './query';
import './restaurants.css';

type Outcome = RestaurantResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'unsupported' | 'error'; message: string };
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const source = 'View official ABCEats record';

function DateLabel({ value }: { value: string }) {
  return <time dateTime={value}>{date.format(new Date(value))}</time>;
}

function statusLabel(status: RestaurantMatch['status']) {
  return status === 'closed' ? 'Closure recorded' : status === 'pending' ? 'Grade pending'
    : status === 'ungraded' ? 'Not yet graded' : status === 'unknown' ? 'Grade unavailable' : `Grade ${status}`;
}

function RestaurantFacts({ match, compact = false }: { match: RestaurantMatch; compact?: boolean }) {
  const { status, gradeDate, previousLetter, latestInspections, notices } = match;
  const letter = status === 'A' || status === 'B' || status === 'C';
  const notice = notices.length === 1 ? notices[0] : undefined;
  return <>
    <p>{[match.address, match.borough, match.distance !== undefined && `${Math.round(match.distance * 1609.344)} m away`].filter(Boolean).join(' · ') || 'Address unavailable'}</p>
    <p><strong className="restaurant-grade" data-status={status}>{statusLabel(status)}</strong>
      {gradeDate && (letter || status === 'pending') && <> · {letter ? 'Issued' : 'Recorded'} <DateLabel value={gradeDate} /></>}
      {status === 'closed' && notice && <> · <DateLabel value={notice[0]} /></>}
    </p>
    {!letter && previousLetter?.[1] && <p>Previous grade {previousLetter[0]} · Issued <DateLabel value={previousLetter[1]} /></p>}
    {notice?.[1] === 'reopened' && <p>Reopening recorded <DateLabel value={notice[0]} /></p>}
    {notices.length > 1 && <p>Closure and reopening both recorded <DateLabel value={notices[0][0]} />. Check ABCEats for status.</p>}
    {!compact && (latestInspections.length ? <div className="restaurant-inspections"><p>Latest inspection date · <DateLabel value={latestInspections[0][0]} /></p>
      <ul>{latestInspections.map(([date, type, action, score]) => <li key={JSON.stringify([date, type, action, score])}>
        {[type, score !== null && `${score} points`].filter(Boolean).join(' · ') || 'Inspection on file'}
      </li>)}</ul></div> : <p>No inspection date on file.</p>)}
  </>;
}

const filterLabel = (grade: GradeFilter) => grade === 'all' ? 'any grade' : grade === 'closed' ? 'a recorded closure'
  : grade === 'pending' ? 'a pending grade' : `a posted ${grade} grade`;

function RestaurantResults({ result, question, onNewQuestion }: { result: RestaurantResult; question: string; onNewQuestion: () => void }) {
  const interaction = useMapPreview<string>();
  const { request, matches, total, snapshotDate } = result;
  const mapped = useMemo(() => matches.filter((match): match is RestaurantMatch & { point: BoundaryPoint } => match.point !== null), [matches]);
  const points = useMemo(() => mapped.map(match => match.point), [mapped]);
  const showMap = points.length > 0;
  const { boundaries, retry } = useLocalMapSnapshot(showMap);

  const closest = request.location && !request.name;
  const noun = request.grade === 'A' || request.grade === 'B' || request.grade === 'C' ? `${request.grade}-grade` : '';
  const headline = total ? `${matches.length}${closest ? ' closest' : ''}${noun ? ` ${noun}` : ''} restaurant ${matches.length === 1 ? 'match' : 'matches'}`
    : 'No restaurant matches in this snapshot';
  const nearbyShare = request.location && (request.grade === 'all' ? 'Show restaurant inspection grades near [NYC address].'
    : `Which restaurants near [NYC address] have ${filterLabel(request.grade)}?`);
  return <>
    <div className="answer-card restaurant-answer">
      <p className="restaurant-headline" role="status">{headline}</p>
      {request.location && <p>{total.toLocaleString('en-US')} {total === 1 ? 'match' : 'matches'} within half a mile of {request.location.label} · Straight-line distance</p>}
      {request.name && <p>{total.toLocaleString('en-US')} {total === 1 ? 'match' : 'matches'} for “{request.name}”{request.borough && ` in ${request.borough}`}.{total > matches.length && ' Add a borough or street address to narrow the search.'}</p>}
      {request.grade === 'closed' && <p>Matches show the most recent closure or reopening notice in this snapshot.</p>}
      <p>NYC Health snapshot from <DateLabel value={snapshotDate} />. Check ABCEats for updates.</p>
    </div>
    {showMap && (boundaries ? <LocalResultsMap boundaries={boundaries} center={request.location?.point} viewPoints={points} radius={restaurantRadius}
      label="Restaurant inspection grades map" descriptionText="Numbered map pins match the restaurant results. Each pin opens its published grade and source link."
      markerCountLabel={`${mapped.length} mapped ${mapped.length === 1 ? 'restaurant' : 'restaurants'}`} interaction={interaction}
      markers={mapped.map(match => ({ id: match.id, name: match.name, point: match.point,
        summary: <RestaurantFacts match={match} compact />, sources: [{ label: source, url: restaurantRecordUrl(match.id) }] }))} />
      : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
        : <PendingLine text="Loading the local map…" />)}
    {!!matches.length && <section className="restaurant-list" aria-label="Matching restaurants">
      <h3>Matching restaurants</h3>
      <ol role="list">{matches.map(match => {
        const index = mapped.findIndex(item => item.id === match.id);
        const active = (interaction.preview ?? interaction.selected) === match.id;
        return <li key={match.id} className="local-map-result" data-active={active} {...(index >= 0 ? interaction.hoverProps(match.id) : {})}>
          {index >= 0 ? <button type="button" className="restaurant-name" {...interaction.buttonProps(match.id)}>
            <span aria-hidden="true">{index + 1}</span>{match.name}</button> : <h4>{match.name}</h4>}
          <RestaurantFacts match={match} />
          {index < 0 && <p>Map location unavailable.</p>}
          <a href={restaurantRecordUrl(match.id)} target="_blank" rel="noreferrer" aria-label={`${source} for ${match.name}, ${match.address || match.id}`}>
            {source} <ArrowUpRight size={14} aria-hidden="true" /></a>
        </li>;
      })}</ol>
    </section>}
    <section className="restaurant-sources" aria-label="Restaurant data sources">
      <a href={abcEats} target="_blank" rel="noreferrer">NYC Health’s ABCEats <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={restaurantDataset} target="_blank" rel="noreferrer">NYC Open Data <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={restaurantProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'restaurants', question, place: request.location },
      ...(nearbyShare ? { withoutAddress: { area: 'restaurants', question: nearbyShare, edit: true } } : {}),
    }} />
  </>;
}

export function RestaurantReply({ outcome, question, onNewQuestion, onEdit, onRetry }: {
  outcome: Outcome; question: string; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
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
  return <section className="conversation-reply restaurant-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><ClipboardList size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Restaurant inspection grades</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the NYC Health snapshot on this device…" />}
    {outcome.kind === 'restaurants' && <RestaurantResults result={outcome} question={question} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'restaurants' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry restaurant lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
