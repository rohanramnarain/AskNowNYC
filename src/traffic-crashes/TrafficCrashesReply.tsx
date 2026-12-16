import { ArrowUpRight, Map } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import type { CrashPoint, CrashRecord, CrashResult } from './data';
import { crashDataset, crashProvenance, crashQuestion, crashRadius, crashRecordUrl, crashYear } from './query';
import './traffic-crashes.css';

type Outcome = CrashResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const formatDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const displayDate = (iso: string) => formatDate.format(new Date(iso + 'T00:00:00Z'));
const number = (count: number) => count.toLocaleString('en-US');
const countOf = (count: number, label: string, plural = label + 's') => `${number(count)} ${count === 1 ? label : plural}`;
const recordLabel = (record: CrashRecord) => `NYC Open Data record · ${displayDate(record.date)}`;

function pointSummary(point: CrashPoint) {
  return `${countOf(point.crashes.length, 'reported crash', 'reported crashes')} · ${Math.round(point.distance * 1609.344)} m away`;
}

function injuryCounts(record: CrashRecord) {
  return [
    record.cyclist > 0 && countOf(record.cyclist, 'cyclist injured', 'cyclists injured'),
    record.pedestrian > 0 && countOf(record.pedestrian, 'pedestrian injured', 'pedestrians injured'),
  ].filter(Boolean).join(' · ');
}

function CrashResults({ result, onNewQuestion }: { result: CrashResult; onNewQuestion: () => void }) {
  const { request, points, crashes, cyclists, pedestrians, snapshotDate, sourceCount, geocodedCount } = result;
  const { location, filter } = request;
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);
  const interaction = useMapPreview<string>();
  const scope = filter === 'cyclist' ? 'cyclist injuries' : filter === 'pedestrian' ? 'pedestrian injuries' : 'cyclist or pedestrian injuries';
  return <>
    <div className="answer-card crash-answer">
      <p className="crash-headline" role="status">{countOf(crashes, 'reported crash', 'reported crashes')} with {scope}</p>
      <ul className="crash-totals" role="list">
        {filter !== 'pedestrian' && <li>{countOf(cyclists, 'cyclist injured', 'cyclists injured')}</li>}
        {filter !== 'cyclist' && <li>{countOf(pedestrians, 'pedestrian injured', 'pedestrians injured')}</li>}
        <li>{countOf(points.length, 'map point')}</li>
      </ul>
      <p>{location.label} · {crashYear} calendar year · Within half a mile, straight-line distance</p>
      <p>NYPD snapshot from {displayDate(snapshotDate)}. Citywide, {number(geocodedCount)} of {number(sourceCount)} reports had usable NYC coordinates.</p>
    </div>
    {points.length > 0 && (boundaries
      ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={crashRadius} showRadius
        minStageWidth={points.length > 20 ? Math.min(1440, Math.max(960, points.length * 16)) : undefined}
        label="Reported traffic crashes map" descriptionText="Numbered pins identify reported crash locations. Multiple crashes at one point share a pin."
        markerCountLabel={countOf(points.length, 'map point')} interaction={interaction}
        markers={points.map(point => ({ id: point.id, name: point.label, point: point.point,
          summary: <div className="crash-pin-summary">
            <p>{pointSummary(point)}</p>
            <ul>{point.crashes.map(record => <li key={record.id}>
              <time dateTime={record.date}>{displayDate(record.date)}</time> · {injuryCounts(record)}
            </li>)}</ul>
          </div>,
          sources: point.crashes.map(record => ({ label: recordLabel(record), url: crashRecordUrl(record.id) })),
        }))} />
      : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
        : <PendingLine text="Loading the local map…" />)}
    {points.length > 0 && <details className="crash-list">
      <summary>Browse {countOf(points.length, 'crash location')}</summary>
      <ol role="list">{points.map((point, index) => <li key={point.id} className="local-map-result"
        data-active={(interaction.preview ?? interaction.selected) === point.id} {...interaction.hoverProps(point.id)}>
        <h3>{index + 1}. {point.label}</h3>
        <p>{pointSummary(point)}</p>
        <ul role="list">{point.crashes.map(record => <li key={record.id}>
          <span>{displayDate(record.date)} · {injuryCounts(record)}</span>
          <a href={crashRecordUrl(record.id)} target="_blank" rel="noreferrer" aria-label={recordLabel(record)}>Source record <ArrowUpRight size={14} aria-hidden="true" /></a>
        </li>)}</ul>
      </li>)}</ol>
    </details>}
    <section className="crash-sources" aria-label="Traffic crash data sources">
      <a href={crashDataset} target="_blank" rel="noreferrer">NYPD crash data on NYC Open Data <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={crashProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'traffic-crashes', question: crashQuestion(location.label, filter), place: location },
      withoutAddress: { area: 'traffic-crashes', question: crashQuestion('[NYC address]', filter), edit: true },
    }} />
  </>;
}

export function TrafficCrashesReply({ outcome, onNewQuestion, onEdit, onRetry }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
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
  return <section className="conversation-reply traffic-crashes-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Map size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Traffic crashes near you</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the 2025 crash snapshot…" />}
    {outcome.kind === 'traffic-crashes' && <CrashResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'traffic-crashes' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry traffic crash lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
