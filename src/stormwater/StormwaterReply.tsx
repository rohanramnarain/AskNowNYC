import { ArrowUpRight, CloudRain } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import type { StormwaterResult } from './data';
import { cityStormwaterMap, notifyNyc, stormwaterDataset, stormwaterDraft, stormwaterMapRadius, stormwaterProvenance } from './query';
import './stormwater.css';

type Outcome = StormwaterResult | { kind: 'loading' } | { kind: 'clarify'; missing: 'address'; prompt: string }
  | { kind: 'error'; message: string } | { kind: 'unsupported'; message: string; live?: true };
const labels = { 1: '4 inches to under 1 foot', 2: '1 foot or more' } as const;
const scenario = 'Modeled rainfall of 2.13 inches per hour at current sea levels';
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function StormwaterMap({ result }: { result: StormwaterResult }) {
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [attempt, setAttempt] = useState(0);
  const interaction = useMapPreview<number>();
  const overlays = useMemo(() => result.overlays.map(({ band, polygons }) => ({ className: `stormwater-band-${band}`, polygons })), [result.overlays]);
  useEffect(() => {
    let current = true;
    void loadLocalMapBoundaries().then(data => { if (current) setBoundaries(data); }, () => { if (current) setBoundaries(null); });
    return () => { current = false; };
  }, [attempt]);
  if (boundaries === null) return <p>The map couldn’t load. <button className="text-button" type="button" onClick={() => {
    setBoundaries(undefined); setAttempt(value => value + 1);
  }}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading the local map…" />;
  return <>
    <LocalResultsMap boundaries={boundaries} center={result.location.point} radius={stormwaterMapRadius} markers={[]}
      label={`Stormwater depth map near ${result.location.label}`}
      descriptionText="The pin marks the searched address. Light blue shows the shallower depth band and dark blue shows the deeper band."
      interaction={interaction} overlays={overlays} />
    <ul className="stormwater-legend" aria-label="Modeled depth bands">
      <li><span className="stormwater-swatch stormwater-band-1" aria-hidden="true" />{labels[1]}</li>
      <li><span className="stormwater-swatch stormwater-band-2" aria-hidden="true" />{labels[2]}</li>
    </ul>
  </>;
}

export function StormwaterReply({ outcome, onNewQuestion, onEdit, onRetry }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = title?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const result = outcome.kind === 'flood' ? outcome : undefined;
  const headline = !result ? '' : result.nearEdge ? 'This pin is near a mapped depth boundary'
    : result.band ? `Modeled ponding of ${labels[result.band]} at this pin` : 'No published depth band at this pin in this scenario';
  return <section className="conversation-reply stormwater-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><CloudRain size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Stormwater flooding</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the City’s stormwater snapshot on this device…" />}
    {outcome.kind === 'clarify' && <div className="answer-card">
      <p role="status">{outcome.prompt}</p>
      <button type="button" className="text-button" onClick={onEdit}>Enter an address</button>
    </div>}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry stormwater lookup</button>
    </div>}
    {outcome.kind === 'unsupported' && <div className="answer-card">
      <p role="status">{outcome.message}</p>
      {outcome.live && <a href={notifyNyc} target="_blank" rel="noreferrer">Notify NYC alerts <ArrowUpRight size={14} aria-hidden="true" /></a>}
    </div>}
    {result && <>
      <div className="answer-card stormwater-answer">
        <p className="stormwater-headline" role="status">{headline}</p>
        <p>{result.location.label}</p>
        <p>{scenario}.</p>
        {result.nearEdge && <p>The exact band may depend on where the address pin falls. Compare the shaded areas on the City map.</p>}
        <div className="stormwater-links">
          <a href={cityStormwaterMap} target="_blank" rel="noreferrer">Open the NYC stormwater map <ArrowUpRight size={14} aria-hidden="true" /></a>
          <a href={notifyNyc} target="_blank" rel="noreferrer">Notify NYC alerts <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </div>
      <StormwaterMap result={result} />
      <div className="stormwater-sources">
        <p>NYC DEP data · Arcadis · City Planning export {dateFormat.format(new Date(result.sourceDate))}.</p>
        <p>The layer shows modeled areas of rainwater ponding. Some locations were excluded from analysis.</p>
        <div className="stormwater-links">
          <a href={stormwaterDataset} target="_blank" rel="noreferrer">NYC Open Data <ArrowUpRight size={14} aria-hidden="true" /></a>
          <a href={stormwaterProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </div>
    </>}
    {outcome.kind !== 'loading' && <ReplyActions onNewQuestion={onNewQuestion} share={result ? {
      replay: { area: 'stormwater', question: stormwaterDraft.replace('[NYC address]', result.location.label), place: result.location },
      withoutAddress: { area: 'stormwater', question: stormwaterDraft, edit: true },
    } : undefined} />}
  </section>;
}
