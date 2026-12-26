import { ArrowUpRight, Construction } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { afterHoursProvenanceUrl, afterHoursRadiusMiles, dobActiveMap, dobPermitDataset, dobPermitUrl,
  type AfterHoursMatch, type AfterHoursResult, type PermitWindow } from './data';
import type { AfterHoursFact } from './query';
import './after-hours.css';

type Outcome = AfterHoursResult | { kind: 'loading' } | { kind: 'clarify'; missing: AfterHoursFact; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };

const dayFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const clockFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const snapshotFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/New_York' });
const formatDate = (date: string) => dayFormat.format(new Date(`${date}T00:00:00Z`));
const formatTime = (timestamp: string) => clockFormat.format(new Date(`${timestamp}Z`));

function workWindow(start: string, end: string) {
  const first = start.slice(0, 10);
  const last = end.slice(0, 10);
  return first === last ? `${formatDate(first)} · ${formatTime(start)}–${formatTime(end)}`
    : `${formatDate(first)} at ${formatTime(start)} to ${formatDate(last)} at ${formatTime(end)}`;
}

function PermitWindows({ windows, linked = false }: { windows: PermitWindow[]; linked?: boolean }) {
  return <ul className="after-hours-windows">
    {windows.map(([permit, start, end]) => <li key={`${permit}:${start}:${end}`}>
      {linked ? <a href={dobPermitUrl(permit)} target="_blank" rel="noreferrer">DOB record {permit}<ArrowUpRight size={13} aria-hidden="true" /></a>
        : <strong>Permit {permit}</strong>}
      <span>{workWindow(start, end)}</span>
    </li>)}
  </ul>;
}

function PermitSites({ matches, location }: { matches: AfterHoursMatch[]; location: AfterHoursResult['request']['location'] }) {
  const map = useMapPreview<number>();
  const highlighted = map.preview ?? map.selected;
  const [limit, setLimit] = useState(10);
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void loadLocalMapBoundaries().then(data => { if (active) setBoundaries(data); }, () => { if (active) setBoundaries(null); });
    return () => { active = false; };
  }, [attempt]);
  const shown = matches.slice(0, limit);

  return <>
    {boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={afterHoursRadiusMiles} showRadius
      label={`After-hours construction map near ${location.label}`}
      descriptionText="Map pins are numbered to match the sites listed below. Select a pin to read the DOB permit windows."
      interaction={map} markers={shown.map(site => ({
        ...site,
        summary: <PermitWindows windows={site.windows} />,
        sources: [...new Set(site.windows.map(([permit]) => permit))].map(permit => ({ label: `DOB record ${permit}`, url: dobPermitUrl(permit) })),
      }))} /> : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={() => {
        setBoundaries(undefined); setAttempt(value => value + 1);
      }}>Retry map</button></p> : <PendingLine text="Loading the local map…" />}
    <section className="after-hours-sites" aria-label="Matching construction sites">
      <h3>Sites with permit records</h3>
      <ol>{shown.map(({ id, name, borough, distance, windows }, index) => <li key={id} className="local-map-result"
        data-active={highlighted === id} {...map.hoverProps(id)}>
        <button className="after-hours-site-name" type="button" {...map.buttonProps(id)}>
          <span>{index + 1}</span>{name}, {borough}
        </button>
        <p>{Math.round(distance * 5280).toLocaleString('en-US')} ft away</p>
        <PermitWindows windows={windows} linked />
      </li>)}</ol>
      {shown.length < matches.length && <button className="text-button" type="button" onClick={() => setLimit(value => value + 10)}>
        Show more sites
      </button>}
    </section>
  </>;
}

function CoverageNotes({ sourceUpdatedAt, coverage }: Pick<AfterHoursResult, 'sourceUpdatedAt' | 'coverage'>) {
  return <div className="after-hours-notes">
    <p>DOB NOW snapshot updated {snapshotFormat.format(new Date(sourceUpdatedAt))}. Coverage runs from {formatDate(coverage.from)} through {formatDate(coverage.through)}.</p>
    <p>These windows were marked issued in the snapshot. Check DOB for current status. The snapshot excludes BIS-only permits and records with no usable map location.</p>
    <div className="after-hours-links">
      <a href={dobActiveMap} target="_blank" rel="noreferrer">DOB live variance map<ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={dobPermitDataset} target="_blank" rel="noreferrer">NYC Open Data permits<ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={afterHoursProvenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance<ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
  </div>;
}

function TimeClarification({ fact, prompt, onClarify }: { fact: 'date' | 'time'; prompt: string; onClarify: (detail: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return <div className="answer-card clarification-card">
    <p role="status">{prompt}</p>
    <form onSubmit={event => { event.preventDefault(); if (input.current?.value) onClarify(input.current.value); }}>
      <label htmlFor={id}>{fact === 'date' ? 'Work date' : 'Time in NYC'}</label>
      <div className="clarification-fields">
        <input id={id} ref={input} type={fact} required />
        <button type="submit" className="search-button">Check permits</button>
      </div>
    </form>
  </div>;
}

export function AfterHoursReply({ question, outcome, onNewQuestion, onEdit, onRetry, onClarify }: {
  question: string; outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onClarify: (fact: 'date' | 'time', detail: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const title = heading.current;
      const box = title?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight))) {
        title?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const result = outcome.kind === 'permits' || outcome.kind === 'outside-window' ? outcome : undefined;
  const draft = result && `Were there ${result.request.overnight ? 'overnight' : 'after-hours'} construction permits near [NYC address] on ${result.request.date}${result.request.time ? ` at ${formatTime(`${result.request.date}T${result.request.time}:00`)}` : ''}?`;
  return <section className="conversation-reply after-hours-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Construction size={19} /></span>
      <h2 ref={heading} id={headingId} tabIndex={-1}>After-hours construction</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the DOB permit snapshot on this device…" />}
    {outcome.kind === 'clarify' && (outcome.missing === 'address'
      ? <div className="answer-card"><p role="status">{outcome.prompt}</p><button type="button" className="text-button" onClick={onEdit}>Enter an address</button></div>
      : <TimeClarification fact={outcome.missing} prompt={outcome.prompt} onClarify={detail => {
        if (outcome.missing === 'date' || outcome.missing === 'time') onClarify(outcome.missing, detail);
      }} />)}
    {outcome.kind === 'error' && <div className="answer-card"><p role="alert">{outcome.message}</p><button type="button" className="text-button" onClick={onRetry}>Retry permit lookup</button></div>}
    {outcome.kind === 'unsupported' && <p className="inline-note" role="status">{outcome.message}</p>}
    {result && <>
      <div className="answer-card after-hours-answer">
        <p className="after-hours-count" role="status">{result.kind === 'outside-window' ? 'Date outside the DOB snapshot'
          : result.matches.length === 0 ? 'No matching issued permit windows in this snapshot'
            : `${result.matches.length} ${result.matches.length === 1 ? 'site' : 'sites'} with issued permit windows`}</p>
        <p>{formatDate(result.request.date)}{result.request.time && ` at ${formatTime(`${result.request.date}T${result.request.time}:00`)}`} · NYC local time</p>
        {result.request.overnight && <p>Overnight windows on this date · Before 7 a.m. or after 6 p.m.</p>}
        <p>Within about 1,000 feet of {result.request.location.label} · Straight-line distance</p>
      </div>
      {result.kind === 'permits' && result.matches.length > 0 && <PermitSites matches={result.matches} location={result.request.location} />}
      <CoverageNotes {...result} />
    </>}
    {outcome.kind !== 'loading' && <ReplyActions onNewQuestion={onNewQuestion} share={result && draft ? {
      replay: { area: 'after-hours', question, place: result.request.location, date: result.request.date, time: result.request.time },
      withoutAddress: { area: 'after-hours', question: draft, edit: true, date: result.request.date, time: result.request.time },
    } : undefined} />}
  </section>;
}
