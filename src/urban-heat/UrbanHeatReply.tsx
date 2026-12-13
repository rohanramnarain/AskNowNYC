import { ArrowUpRight, MapPin, ThermometerSun } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import { boundaryProjection, boundaryViewBox } from '../boundaries/boundary-map-layout';
import type { UrbanHeatResult, UrbanHeatRun } from './types';
import './urban-heat-reply.css';

type HeatMatch = Extract<UrbanHeatResult, { kind: 'heat' }>;
const summerDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const warmestAfternoon = (neighborhood: string, warmest: number) =>
  `The warmest modeled summer afternoon in ${neighborhood} was about ${Math.round(warmest)}°F.`;

function SummerTemperature({ neighborhood, temperature }: { neighborhood: string; temperature: NonNullable<HeatMatch['summerTemperature']> }) {
  if ('message' in temperature) return <div className="answer-card urban-heat-answer"><p role="status">{temperature.message}</p></div>;

  const { sample, source } = temperature;
  const warmest = Math.round(sample.warmest);
  const coolest = Math.round(sample.coolest);
  const years = sample.firstYear === sample.lastYear ? sample.firstYear : `${sample.firstYear}–${sample.lastYear}`;
  return <div className="answer-card urban-heat-answer">
    <h3>Historical summer air temperature</h3>
    <p className="urban-heat-comparison" role="status">{warmestAfternoon(neighborhood, sample.warmest)}</p>
    <p className="urban-heat-detail">The warmest sample was <time dateTime={sample.warmestDate}>{summerDate.format(new Date(sample.warmestDate))}</time>.
      {' '}The model estimates neighborhood averages at 3 p.m. on {sample.samples} June–August {sample.samples === 1 ? 'date' : 'dates'} from {years}.
      {coolest < warmest && ` The sampled averages ranged from ${coolest}°F to ${warmest}°F.`} These samples can miss hotter days.</p>
    <a href={source.url} className="urban-heat-source" target="_blank" rel="noreferrer">{source.label}<ArrowUpRight size={15} aria-hidden="true" /></a>
  </div>;
}

function HeatMap({ result }: { result: HeatMatch }) {
  const mapId = useId();
  const context = { polygons: result.contextPolygons ?? [] };
  const { path, project } = boundaryProjection([], result, result.point);
  const pin = result.point ? project(result.point) : undefined;

  return <figure className="district-map urban-heat-map">
    <div className="district-map-stage">
      <svg role="img" aria-labelledby={mapId} viewBox={boundaryViewBox} fillRule="evenodd">
        <title id={mapId}>Map of {result.neighborhood}{pin ? ' showing the searched address' : ''}</title>
        <path className="urban-heat-map-context" d={path(context)} />
        <path className="urban-heat-map-neighborhood" d={path(result)} />
        {pin && <g className="district-map-pin" transform={`translate(${pin.join(' ')})`}>
          <circle r="12" className="district-pin-halo" />
          <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
          <circle cy="-15" r="2.8" className="district-pin-center" />
        </g>}
      </svg>
      <span className="district-north" aria-hidden="true">N ↑</span>
    </div>
    <figcaption>
      <span><i className="urban-heat-map-key" aria-hidden="true" />{result.neighborhood}, {result.borough}</span>
      {pin && <span><MapPin size={15} aria-hidden="true" />Searched address</span>}
    </figcaption>
  </figure>;
}

export function UrbanHeatReply({ run, editedQuestion, onNewQuestion, onRetry, onEdit }: {
  run: UrbanHeatRun;
  editedQuestion: string;
  onNewQuestion: () => void;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const box = title.getBoundingClientRect();
      if (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight)) {
        title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [run.id]);

  const result = run.state === 'ready' ? run.result : undefined;
  const temperature = result?.kind === 'heat' ? result.summerTemperature : undefined;
  const modeled = temperature && 'sample' in temperature ? temperature : undefined;
  return <section className="conversation-reply urban-heat-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ThermometerSun size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Outdoor heat exposure</h2>
    </div>
    {editedQuestion.trim() !== run.question && <p className="reply-question">Reply to “{run.question}”</p>}
    {run.state === 'loading' && <PendingLine text="Checking outdoor heat on this device…" />}
    {run.state === 'error' && <div className="answer-card">
      <p role="alert">{run.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
    </div>}
    {result?.kind === 'unavailable' && <div className="answer-card">
      <p role="status">{result.message}</p>
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {result?.kind === 'heat' && <>
      {result.summerTemperature && <SummerTemperature neighborhood={result.neighborhood} temperature={result.summerTemperature} />}
      <div className="answer-card urban-heat-answer">
        <p className="urban-heat-comparison" role="status">{result.comparison}</p>
        <p className="urban-heat-detail">{result.detail}</p>
        <a href={result.source.url} className="urban-heat-source" target="_blank" rel="noreferrer">
          {result.source.label}<ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <HeatMap result={result} />
      <p className="district-provenance">
        <span>Data snapshot <time dateTime={result.snapshotDate}>{result.snapshotDate}</time></span>
        {result.datasetNote && <span>{result.datasetNote}</span>}
        {result.supportingSources?.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
          {source.label}<ArrowUpRight size={14} aria-hidden="true" />
        </a>)}
      </p>
    </>}
    <ReplyActions onNewQuestion={onNewQuestion} share={result?.kind === 'heat' ? {
      title: 'Outdoor heat exposure',
      text: [
        modeled ? `${warmestAfternoon(result.neighborhood, modeled.sample.warmest)} The warmest sample was ${summerDate.format(new Date(modeled.sample.warmestDate))}. These samples can miss hotter days.` : '',
        result.comparison,
        result.detail,
      ].filter(Boolean).join('\n\n'),
      sources: [result.source, ...(modeled ? [modeled.source] : [])],
    } : undefined} />
  </section>;
}
