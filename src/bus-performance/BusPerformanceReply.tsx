import { ArrowUpRight, BusFront } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { directionLabels, serviceLabels, shareBusComparison, windowLabels, type BusResult } from './data';
import { b41Explorer, busSpeedSource, busTime } from './query';
import './bus-performance.css';

const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (month: string) => monthFormatter.format(new Date(month + '-01T00:00:00Z'));
const mph = (speed: number) => `${speed.toFixed(2)} mph`;
function elapsed(seconds: number) {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}m ${String(rounded % 60).padStart(2, '0')}s`;
}

function Source({ href, children }: { href: string; children: string }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function ComparisonBars({ rows, format }: {
  rows: { label: string; value?: number; note?: string }[]; format: (value: number) => string;
}) {
  const maximum = Math.max(1, ...rows.map(row => row.value ?? 0));
  return <dl className="bus-chart">{rows.map(({ label, value, note }) => <div key={label} className="bus-chart-row">
    <dt>{label}</dt>
    <dd><strong>{value === undefined ? 'No published row' : format(value)}</strong>{note && <small>{note}</small>}</dd>
    {value !== undefined && <dd className="bus-bar-track" aria-hidden="true"><div style={{ inlineSize: `${100 * value / maximum}%` }} /></dd>}
  </div>)}</dl>;
}

function BusCorridorMap({ result }: { result: Extract<BusResult, { kind: 'bus-corridor' }> }) {
  const { boundaries, retry } = useLocalMapSnapshot();
  const interaction = useMapPreview<string>();
  const { geometry, query } = result;
  if (!boundaries) return boundaries === null
    ? <p>The local corridor map couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
    : <PendingLine text="Loading the local corridor map…" />;
  const endpoints = query.direction === 0
    ? [{ name: '8 Av', point: geometry[0] }, { name: 'Smith St', point: geometry[geometry.length - 1] }]
    : [{ name: 'Smith St', point: geometry[geometry.length - 1] }, { name: '8 Av', point: geometry[0] }];
  return <LocalResultsMap boundaries={boundaries} viewPoints={geometry} radius={1} showCenterPin={false} streetBackdrop={false}
    label="B41 corridor map between 8 Av and Smith St" descriptionText="The green line follows the Brooklyn B41 corridor between the two measurement points."
    markerCountLabel="2 measurement points" interaction={interaction} markers={endpoints.map(({ name, point }, index) => ({
      id: name, name, point, ...(index === 0 ? { lines: [geometry] } : {}),
      summary: <p>{index === 0 ? 'Start' : 'End'} of the measured stretch · {directionLabels[query.direction]}</p>,
      sources: [{ label: 'Open B41 explorer', url: b41Explorer }],
    }))} />;
}

function BusCorridor({ result, onRefine }: { result: Extract<BusResult, { kind: 'bus-corridor' }>; onRefine: (question: string) => void }) {
  const [before, after] = result.stats;
  const difference = before[2] - after[2];
  const percent = Math.abs(difference) / before[2] * 100;
  const [from, to] = result.query.direction === 0 ? ['8 Av', 'Smith St'] : ['Smith St', '8 Av'];
  const windows = ['Dec 1–19, 2025', 'Dec 1–18, 2026'];
  return <>
    <div className="answer-card bus-answer">
      <p className="bus-headline" role="status">{Math.round(difference) === 0 ? 'Median B41 trip time was about the same.'
        : `The median B41 trip was ${elapsed(Math.abs(difference))} ${difference > 0 ? 'shorter' : 'longer'} (${percent.toFixed(1)}%).`}</p>
      <p>{from} to {to} · {directionLabels[result.query.direction]} · Weekdays, {windowLabels[result.query.period]} Eastern</p>
      <ComparisonBars format={elapsed} rows={result.stats.map(([trips, days, median, p10, p90], index) => ({
        label: windows[index], value: median, note: `${trips.toLocaleString()} trips over ${days} days · middle 80% ${elapsed(p10)}–${elapsed(p90)}`,
      }))} />
      <p>Trips had to cross both measurement points. Holidays are excluded. The comparison measures the change between the two windows and does not isolate the effect of the bus lanes.</p>
    </div>
    <div className="bus-options" role="group" aria-label="Refine the B41 comparison">
      {(['morning', 'midday', 'evening'] as const).map(period => <button key={period} type="button"
        aria-pressed={result.query.period === period} onClick={() => onRefine(period === 'evening' ? 'Show evening rush' : `Show ${period}`)}>
        {windowLabels[period]}
      </button>)}
      <button type="button" onClick={() => onRefine('What about the other direction?')}>Other direction</button>
    </div>
    <BusCorridorMap result={result} />
    <p className="bus-map-note">Pins mark measurement points. The map traces the corridor using the MTA’s 2026 route shape.</p>
    <div className="bus-sources" aria-label="B41 sources">
      <Source href={b41Explorer}>Catalin Lazia’s B41 Busway Explorer</Source>
      <Source href="https://api.busobservatory.org/docs">Bus Observatory at Cornell Tech</Source>
      <Source href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0 archive terms</Source>
      <Source href="/bus-performance/B41-PROVENANCE.json">Audit and map provenance</Source>
    </div>
  </>;
}

function BusMonthly({ result, onRefine }: { result: Extract<BusResult, { kind: 'bus-monthly' }>; onRefine: (question: string) => void }) {
  const { route, day, peak } = result.query;
  return <>
    {result.series.map(({ service, boroughs, samples }) => {
      const [before, after] = samples;
      const previous = before.mph;
      const latest = after?.mph;
      const difference = previous !== undefined && latest !== undefined ? Number((latest - previous).toFixed(2)) : 0;
      const headline = previous !== undefined && latest !== undefined ? `${route} averaged ${mph(latest)} in ${monthLabel(after.month)}, ${difference === 0
        ? `about the same as ${monthLabel(before.month)}` : `${mph(Math.abs(difference))} ${difference > 0 ? 'faster' : 'slower'} than ${monthLabel(before.month)}`}.`
        : after || previous === undefined ? `One month of comparable ${route} data is missing.`
        : `${route} averaged ${mph(previous)} in ${monthLabel(before.month)}.`;
      return <div key={service} className="answer-card bus-answer">
        <p className="bus-headline" role="status">{headline}</p>
        <p>{serviceLabels[service]} · {boroughs.join(', ')} · {day === '1' ? 'Weekdays' : 'Weekends'} · {peak === 'all' ? 'All published hours' : peak} · Both directions</p>
        <ComparisonBars format={mph} rows={samples.map(sample => ({ label: monthLabel(sample.month), value: sample.mph }))} />
      </div>;
    })}
    <div className="bus-options" role="group" aria-label="Refine the route-speed comparison">
      {(['Weekdays', 'Weekends'] as const).map((label, index) => <button key={label} type="button"
        aria-pressed={day === String(index + 1)} onClick={() => onRefine(`Show ${label.toLowerCase()}`)}>{label}</button>)}
      {(['All hours', 'Peak', 'Off-Peak'] as const).map(label => <button key={label} type="button"
        aria-pressed={peak === (label === 'All hours' ? 'all' : label)} onClick={() => onRefine(`Show ${label.toLowerCase()}`)}>{label}</button>)}
    </div>
    <p className="bus-map-note">Average speed is total reported mileage divided by total operating hours. Route or service changes can affect comparisons between months.</p>
    <div className="bus-sources" aria-label="Route speed sources">
      <Source href={busSpeedSource}>MTA monthly bus speeds · NY Open Data</Source>
      <Source href="/bus-performance/PROVENANCE.json">Snapshot provenance</Source>
    </div>
  </>;
}

export function BusPerformanceReply({ outcome, onNewQuestion, onEdit, onRetry, onRefine }: {
  outcome: BusResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string } | { kind: 'error'; message: string };
  onNewQuestion: () => void; onEdit: () => void; onRetry: () => void; onRefine: (question: string) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const label = useId();
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (title.current?.getBoundingClientRect().bottom && title.current.getBoundingClientRect().bottom > window.innerHeight - 120) {
      title.current.scrollIntoView({ block: 'start' });
    }
  }, []);
  const ready = outcome.kind === 'bus-monthly' || outcome.kind === 'bus-corridor';
  return <section className="conversation-reply bus-reply" aria-labelledby={label}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><BusFront size={19} /></span>
      <h2 ref={title} tabIndex={-1} id={label}>Bus performance</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking local bus records…" />}
    {outcome.kind === 'bus-monthly' && <BusMonthly result={outcome} onRefine={onRefine} />}
    {outcome.kind === 'bus-corridor' && <BusCorridor result={outcome} onRefine={onRefine} />}
    {!ready && outcome.kind !== 'loading' && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
      {outcome.kind === 'error' ? <button type="button" className="text-button" onClick={onRetry}>Retry bus lookup</button>
        : <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
      {outcome.kind === 'unsupported' && <div className="bus-sources">
        {'corridor' in outcome && outcome.corridor && <Source href={b41Explorer}>Open the B41 Busway Explorer</Source>}
        <Source href={busSpeedSource}>MTA monthly bus speeds</Source>
        <Source href={busTime.url}>{busTime.label}</Source></div>}
    </div>}
    {outcome.kind !== 'loading' && <ReplyActions onNewQuestion={onNewQuestion} share={ready
      ? { replay: { area: 'bus-performance', question: shareBusComparison(outcome.query) } } : undefined} />}
  </section>;
}
