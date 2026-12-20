import { ArrowUpRight, Trash2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import type { BoundaryRegion } from '../boundaries/types';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { collectionOn, loadPickupArea, type PickupResult } from './data';
import {
  officialHolidaySchedule, officialPickupLookup, pickupDataset, pickupProvenance, pickupQuestion,
} from './query';
import './trash-pickup.css';

type Outcome = PickupResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'unsupported' | 'error'; message: string };
type Actions = { onNewQuestion: () => void; onEdit: () => void; onRetry: () => void };

const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const list = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' });

function SourceLink({ label, url }: { label: string; url: string }) {
  return <a className="pickup-source" href={url} target="_blank" rel="noreferrer">
    {label}<ArrowUpRight size={14} aria-hidden="true" />
  </a>;
}

function PickupMap({ location, route }: {
  location: NonNullable<PickupResult['request']['location']>;
  route: NonNullable<PickupResult['route']>;
}) {
  const { boundaries, retry } = useLocalMapSnapshot();
  const [area, setArea] = useState<BoundaryRegion | null>();
  const [attempt, setAttempt] = useState(0);
  const interaction = useMapPreview<string>();
  useEffect(() => {
    let active = true;
    void loadPickupArea(route).then(result => {
      if (active) setArea(result);
    }, () => {
      if (active) setArea(null);
    });
    return () => { active = false; };
  }, [route, attempt]);

  if (area === null || boundaries === null) return <p>Collection map data couldn’t load.{' '}
    <button type="button" className="text-button" onClick={() => {
      if (area === null) {
        setArea(undefined);
        setAttempt(current => current + 1);
      }
      if (boundaries === null) retry();
    }}>Retry map</button>
  </p>;
  if (!area || !boundaries) return <PendingLine text="Loading the collection map…" />;
  return <LocalResultsMap boundaries={boundaries} region={area} center={location.point} radius={.45}
    markers={[]} interaction={interaction} label="DSNY collection route map" streetBackdrop={false}
    descriptionText="The shaded area shows the published collection route. The green pin shows the searched address." />;
}

function PickupAnswer({ result, onNewQuestion }: { result: PickupResult; onNewQuestion: () => void }) {
  const { request: { location, date, statedFriday, dateUnclear }, route, holiday, movedStreams, sourceDate } = result;
  const dateTitle = date ? longDate.format(new Date(date)) : undefined;
  const share = location ? {
    replay: { area: 'trash-pickup' as const, question: pickupQuestion(location.label, date), place: location },
    withoutAddress: { area: 'trash-pickup' as const, question: pickupQuestion('[NYC address]', date), edit: true as const },
  } : holiday ? {
    replay: { area: 'trash-pickup' as const, question: statedFriday
      ? `My regular pickup is Friday. What happens to trash and recycling on ${holiday.date}?`
      : `Will DSNY pick up trash and recycling on ${holiday.date}?` },
  } : undefined;

  return <>
    {holiday && <div className="answer-card pickup-holiday" role="status">
      <h3>No pickup on Christmas Day</h3>
      <p>DSNY is skipping trash, recycling, and compost collection on <strong>{dateTitle}</strong>.</p>
      {movedStreams.length > 0 && <p>Your regular Friday {list.format(movedStreams)} pickup is affected.</p>}
      {route && route.recycling && route.trash && !movedStreams.length && <p>
        Your regular trash and recycling schedule has no Friday pickup to move.
      </p>}
      <p>{statedFriday && !route ? 'For your regular Friday pickup, set' : 'If you normally have Friday pickup, set'} materials out{' '}
        <strong>Friday evening, {dateLabel.format(new Date(holiday.setOut))}</strong>. Collection begins{' '}
        <strong>{longDate.format(new Date(holiday.collectionStarts))}</strong>. Delays are possible.</p>
      <SourceLink label="DSNY Christmas Day notice" url={holiday.source} />
    </div>}

    {location && <div className="answer-card">
      <h3>{route ? 'Regular weekly pickup' : 'Pickup schedule unverified'}</h3>
      <p>{location.label}</p>
      {route ? <>
        <dl className="pickup-days">
          <div><dt>Trash</dt><dd>{route.trash ? list.format(route.trash) : 'Unknown'}</dd></div>
          <div><dt>Recycling</dt><dd>{route.recycling ? list.format(route.recycling) : 'Unknown'}</dd></div>
        </dl>
        <p>DSNY collection route <strong>{route.code}</strong>. Schedule snapshot <time dateTime={sourceDate}>{dateLabel.format(new Date(sourceDate))}</time>.</p>
      </> : <p>I couldn’t verify the pickup route for this address. Use the official DSNY address lookup for the building’s schedule.</p>}
      <div className="pickup-links">
        <SourceLink label="Check your address with DSNY" url={officialPickupLookup} />
        {route && <SourceLink label="DSNY schedule data" url={pickupDataset} />}
      </div>
    </div>}

    {!holiday && (date || dateUnclear) && <div className="answer-card">
      <h3>{dateTitle ? `Pickup on ${dateTitle}` : 'Holiday pickup'}</h3>
      {date && route && <p>Normal schedule for that day. Trash is {describeDate(date, route.trash)}. Recycling is {describeDate(date, route.recycling)}.</p>}
      <p>I couldn’t verify a dated service notice for this question. Check DSNY for holiday changes or service delays.</p>
      <SourceLink label="DSNY holiday schedule" url={officialHolidaySchedule} />
    </div>}

    {location && route && <PickupMap location={location} route={route} />}
    <div className="pickup-links pickup-provenance"><SourceLink label="Snapshot coverage and sources" url={pickupProvenance} /></div>
    <ReplyActions onNewQuestion={onNewQuestion} share={share} />
  </>;
}

function describeDate(date: string, weekdays: string[] | null) {
  const collected = collectionOn(date, weekdays);
  return collected === null ? 'unverified' : collected ? 'scheduled' : 'off the schedule';
}

export function TrashPickupReply({ outcome, onNewQuestion, onEdit, onRetry }: Actions & { outcome: Outcome }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const rect = title?.getBoundingClientRect();
      if (rect && (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Trash2 size={19} /></span>
      <h2 ref={heading} id={headingId} tabIndex={-1}>Trash and recycling pickup</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the local DSNY schedule…" />}
    {outcome.kind === 'trash-pickup' && <PickupAnswer result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'loading' && outcome.kind !== 'trash-pickup' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry pickup lookup' : 'Edit question'}
        </button>
        {(outcome.kind === 'error' || outcome.kind === 'unsupported')
          && <div className="pickup-links"><SourceLink label="Check your address with DSNY" url={officialPickupLookup} /></div>}
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
