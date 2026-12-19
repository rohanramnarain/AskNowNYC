import { ArrowUpRight, CalendarDays, Signpost } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import type { BoundaryPoint } from '../boundaries/types';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import type { ShareResult } from '../shared-question';
import type { CurbResult, ParkingResult } from './data';
import { curbNames, parkingCalendar, parkingDateQuestion, parkingDraft, parkingLocator, parkingProvenance, parkingSigns, parkingStatus, type CurbSide } from './query';
import './parking.css';

type Outcome = ParkingResult | { kind: 'loading' } | { kind: 'clarify'; missing: string; prompt: string }
  | { kind: 'unsupported' | 'error'; message: string };
type BlockResult = Extract<ParkingResult, { kind: 'parking-block' }>;
const formatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' });
const day = (date: string) => formatter.format(new Date(`${date}T00:00:00Z`));

function Source({ children, href }: { children: ReactNode; href: string }) {
  return <a href={href} target="_blank" rel="noreferrer">{children} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

const endings: Record<string, string> = { ST: 'Street', AVE: 'Avenue', RD: 'Road', PL: 'Place', BLVD: 'Boulevard', CT: 'Court', TER: 'Terrace' };
const streetLabel = (name: string) => name.split(' ').map((word, i, words) =>
  (i === words.length - 1 && endings[word]) || (word.charAt(0) + word.slice(1).toLowerCase())).join(' ');
function lineMiddle(line: BoundaryPoint[]): BoundaryPoint {
  const index = (line.length - 1) / 2;
  const [first, second] = [line[Math.floor(index)], line[Math.ceil(index)]];
  return [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
}
const weekdays = new Map(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  .flatMap(name => [[name.toUpperCase(), name], [name.slice(0, 3).toUpperCase(), name]]));
const clock = '(?:MIDNIGHT|NOON|(?:1[0-2]|[1-9])(?::[0-5]\\d)?\\s*[AP]M)';
const simpleWindow = new RegExp(`^NO PARKING (?<days>[A-Z &]+?) (?<start>${clock})\\s*(?:-|TO)\\s*(?<end>${clock})$`);

function readableClock(text: string) {
  return text.replace(/\s*AM$/, ' a.m.').replace(/\s*PM$/, ' p.m.').replace(/^(NOON|MIDNIGHT)$/, value => value.toLowerCase());
}

export function readCurbWindow(text: string) {
  const wording = text.replaceAll(/\((?:SANITATION BR[OR]OMM? SYMBOL|MOON[^()]*|SUPERSED(?:ES|ED BY) [^()]*)\)/gi, '')
    .replaceAll(/<[-]+>?|[-]+>/g, '').replaceAll(/\bW\/\s*/g, '').replaceAll(/\s+/g, ' ').trim();
  const match = simpleWindow.exec(wording)?.groups;
  if (!match) return;
  const days = match.days.replaceAll('&', ' ').trim().split(/\s+/).map(value => weekdays.get(value));
  if (days.some(value => !value)) return;
  return `${days.join(' and ')} · ${readableClock(match.start)} to ${readableClock(match.end)}`;
}

function SignSummary({ curb }: { curb: CurbResult }) {
  const labels = curb.signs.map(sign => readCurbWindow(sign.text));
  const summary = labels[0] && labels.every(label => label === labels[0]) ? labels[0] : undefined;
  return <>
    <p><strong>{summary ?? 'Check the posted sign wording for this curb.'}</strong></p>
    {!summary && <ul>{[...new Set(curb.signs.map(sign => sign.text))].map(text => <li key={text}>{text}</li>)}</ul>}
  </>;
}

function SignDetails({ curb }: { curb: CurbResult }) {
  return <details>
    <summary>DOT signs and work orders</summary>
    <ul>{curb.signs.map(sign => <li key={`${sign.code}:${sign.text}`}>
      <p>{sign.text}</p>
      {sign.orders.map(order => <p key={order}><Source href={`https://data.cityofnewyork.us/resource/nfid-uabd.json?order_number=${encodeURIComponent(order)}`}>DOT order {order}</Source></p>)}
    </li>)}</ul>
  </details>;
}

function BlockAnswer({ result, onNewQuestion }: { result: BlockResult; onNewQuestion: () => void }) {
  const [side, setSide] = useState(result.request.side);
  const map = useMapPreview<CurbSide>();
  const visible = result.curbs.filter(curb => !side || side === curb.side);
  const markers = visible.flatMap(curb => curb.line?.length ? [{ id: curb.side, name: `${curbNames[curb.side]} curb`,
    point: lineMiddle(curb.line), lines: [curb.line], summary: <SignSummary curb={curb} />,
    sources: [{ label: 'DOT parking sign locator', url: parkingLocator }] }] : []);
  const { boundaries, retry } = useLocalMapSnapshot(markers.length > 0);
  const location = result.request.kind === 'address' ? result.request.location : undefined;
  const blockName = result.street && result.endpoints
    ? `${streetLabel(result.street)} between ${result.endpoints.map(streetLabel).join(' and ')}` : undefined;
  const center = location?.point ?? (result.line && lineMiddle(result.line));
  const question = location ? `What are the street cleaning hours ${side ? `on the ${curbNames[side].toLowerCase()} curb ` : ''}near ${location.label}?`
    : result.request.kind === 'block' && blockName ? `What are the street cleaning hours ${side ? `on the ${curbNames[side].toLowerCase()} curb of ` : 'on '}${blockName}, ${result.borough}?`
    : undefined;
  const share: ShareResult | undefined = question && visible.length ? { replay: { area: 'alternate-parking', question, place: location } } : undefined;

  return <>
    <div className="answer-card parking-answer">
      {blockName && <p><strong>{blockName}, {result.borough}</strong></p>}
      {result.reason && <p role="status">{result.reason === 'near-boundary'
        ? 'I couldn’t verify one block here. Try the street name, both cross streets, and the borough.'
        : 'I couldn’t verify a street-cleaning sign for this block in the snapshot. Check the posted signs or DOT’s map.'}</p>}
      {result.curbs.length > 1 && <div className="parking-sides" role="group" aria-label="Which curb should I show?">
        <button type="button" className="text-button" aria-pressed={!side} onClick={() => { setSide(undefined); map.close(); }}>Both curbs</button>
        {result.curbs.map(curb => <button key={curb.side} type="button" className="text-button" aria-pressed={side === curb.side}
          onClick={() => { setSide(curb.side); map.close(); }}>{curbNames[curb.side]} curb</button>)}
      </div>}
      {!result.reason && !visible.length && <p role="status">The snapshot has no verified sign for the {side ? curbNames[side].toLowerCase() : 'requested'} curb.</p>}
      {visible.length > 0 && <p className="parking-snapshot">DOT sign inventory from {day(result.snapshotDate)}. Check the posted signs for exact coverage and temporary changes.</p>}
    </div>
    {markers.length > 0 && center && (boundaries ? <LocalResultsMap boundaries={boundaries} center={center}
      radius={.14} showCenterPin={Boolean(location)} markers={markers} interaction={map} label="Street-cleaning curb map"
      descriptionText="Numbered markers show published signs by curb. The lines show approximate curb sides on the verified block."
      markerCountLabel={`${markers.length} ${markers.length === 1 ? 'curb' : 'curbs'} with sign records`} />
      : boundaries === null ? <p>Map data couldn’t load. <button className="text-button" type="button" onClick={retry}>Retry map</button></p>
        : <PendingLine text="Loading the local map…" />)}
    {!!visible.length && <section className="parking-curbs" aria-label="Street-cleaning schedules">
      {visible.map(curb => <article className="local-map-result" key={curb.side}>
        <h3>{curbNames[curb.side]} curb</h3><SignSummary curb={curb} /><SignDetails curb={curb} />
      </article>)}
    </section>}
    <div className="parking-sources"><Source href={parkingLocator}>DOT parking sign locator</Source>
      <Source href={parkingSigns}>NYC Open Data signs</Source><Source href={parkingProvenance}>Snapshot provenance</Source></div>
    <ReplyActions onNewQuestion={onNewQuestion} share={share} />
  </>;
}

export function ParkingReply({ outcome, onNewQuestion, onRetry, onEdit, onDate }: {
  outcome: Outcome; onNewQuestion: () => void; onRetry: () => void; onEdit: () => void; onDate: (date: string) => void;
}) {
  const headingId = useId();
  const dateId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, []);
  const [date, setDate] = useState('');
  const answer = outcome.kind === 'parking-calendar' ? {
    holiday: `Alternate-side parking is scheduled to be suspended citywide on ${day(outcome.date)}.`,
    sunday: `NYC311 says alternate-side parking is generally out of effect on Sundays, including ${day(outcome.date)}.`,
    unlisted: `The published calendar lists no scheduled holiday suspension for ${day(outcome.date)}.`,
    outside: `The local calendar covers ${day(outcome.coverage[0])} through ${day(outcome.coverage[1])}. Check NYC311 for ${day(outcome.date)}.`,
  }[outcome.status] : undefined;
  return <section className="conversation-reply parking-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Signpost size={19} /></span>
      <h2 ref={heading} id={headingId} tabIndex={-1}>Alternate-side parking</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the local parking snapshot…" />}
    {outcome.kind === 'parking-calendar' && <>
      <div className="answer-card"><p role="status"><strong>{answer}</strong></p>
        {!!outcome.holidays.length && <p>Scheduled holiday · {outcome.holidays.join(' and ')}</p>}
        <p>Calendar checked {day(outcome.snapshotDate)}. Check NYC311 for weather or emergency changes and follow other posted restrictions.</p>
      </div>
      <div className="parking-sources"><Source href={parkingCalendar}>NYC DOT suspension calendar</Source>
        <Source href={parkingStatus}>NYC311 status and guidance</Source><Source href={parkingProvenance}>Snapshot provenance</Source></div>
      <ReplyActions onNewQuestion={onNewQuestion} share={{ replay: { area: 'alternate-parking', question: parkingDateQuestion(outcome.date) } }} />
    </>}
    {outcome.kind === 'parking-block' && <BlockAnswer result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind === 'clarify' && <div className="answer-card"><p role="status">{outcome.prompt}</p>
      {outcome.missing === 'date' ? <form onSubmit={event => { event.preventDefault(); if (date) onDate(date); }}>
        <label htmlFor={dateId}><CalendarDays size={15} aria-hidden="true" /> Calendar date</label>
        <input id={dateId} type="date" value={date} required onChange={event => setDate(event.target.value)} />
        <button type="submit" className="text-button">Check date</button>
      </form> : <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
    </div>}
    {(outcome.kind === 'error' || outcome.kind === 'unsupported') && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.message}</p>
      {outcome.kind === 'error' && <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>}
      <Source href={parkingStatus}>NYC311 status and guidance</Source>
    </div>}
    {outcome.kind !== 'loading' && outcome.kind !== 'parking-block' && outcome.kind !== 'parking-calendar' && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
