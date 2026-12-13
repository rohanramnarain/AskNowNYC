import { ArrowUpRight, Wifi } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { wifiRadius, type WifiResult } from './data';
import { wifiDataset, wifiDraft, wifiLocator, wifiProvenance } from './query';
import './free-wifi.css';

type Outcome = WifiResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const formatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const reportDate = (timestamp: string) => formatter.format(new Date(timestamp.slice(0, 10)));
const distanceLabel = (miles: number) => miles * 1609.344 < 10 ? 'Less than 10 m' : `${Math.round(miles * 1609.344)} m`;

function KioskStatus({ timestamp }: { timestamp: string }) {
  return <span>Wi-Fi last reported up <time dateTime={timestamp.slice(0, 10)}>{reportDate(timestamp)}</time></span>;
}

function WifiResults({ result, onNewQuestion }: { result: WifiResult; onNewQuestion: () => void }) {
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [mapAttempt, setMapAttempt] = useState(0);
  const map = useMapPreview<string>();
  const highlighted = map.preview ?? map.selected;
  const closest = result.matches[0];
  useEffect(() => {
    let active = true;
    void loadLocalMapBoundaries().then(data => {
      if (active) setBoundaries(data);
    }, () => {
      if (active) setBoundaries(null);
    });
    return () => { active = false; };
  }, [mapAttempt]);

  return <>
    <div className="answer-card wifi-answer">
      <p className="wifi-headline" role="status">{closest ? `Closest listed kiosk is ${closest.name}` : 'No Wi-Fi match in this snapshot'}</p>
      {closest ? <p>{distanceLabel(closest.distance)} from {result.location.label} · Straight-line distance</p>
        : <p>{result.hasNearbyKiosks
          ? 'Kiosks within half a mile had no recent report of Wi-Fi up while marked live in the City snapshot.'
          : 'The City snapshot lists no LinkNYC kiosks within half a mile of this address.'}</p>}
      <p>City data from <time dateTime={result.generatedOn.slice(0, 10)}>{reportDate(result.generatedOn)}</time>.
        {' '}Check the locator for current availability.</p>
      <a href={wifiLocator} target="_blank" rel="noreferrer">Open the LinkNYC locator <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
    {boundaries ? <LocalResultsMap boundaries={boundaries} center={result.location.point} radius={wifiRadius}
      label={`LinkNYC kiosk map near ${result.location.label}`}
      descriptionText="The address pin marks the searched location. Numbered markers match the listed kiosks."
      interaction={map} markers={result.matches.map(site => ({
        id: site.id, name: site.name, point: site.point,
        summary: <><p>{distanceLabel(site.distance)} away · {site.borough}</p><KioskStatus timestamp={site.reportedAt} /></>,
        sources: [{ label: 'Open the LinkNYC locator', url: wifiLocator }],
      }))} /> : boundaries === null
        ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={() => {
          setBoundaries(undefined);
          setMapAttempt(attempt => attempt + 1);
        }}>Retry map</button></p> : <PendingLine text="Loading the local map…" />}
    {closest && <section className="wifi-list" aria-label="Nearby LinkNYC kiosks">
      <h3>Nearby LinkNYC kiosks</h3>
      <ol>{result.matches.map((site, index) => <li key={site.id} className="local-map-result"
        data-active={highlighted === site.id} {...map.hoverProps(site.id)}>
        <button type="button" className="wifi-kiosk" {...map.buttonProps(site.id)}>
          <span aria-hidden="true">{index + 1}</span>{site.name}
        </button>
        <p>{[site.borough, ...site.crossStreets, distanceLabel(site.distance)].join(' · ')}</p>
        <p><KioskStatus timestamp={site.reportedAt} /></p>
      </li>)}</ol>
    </section>}
    <div className="wifi-source-links">
      <a href={wifiDataset} target="_blank" rel="noreferrer">NYC Open Data <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href={wifiProvenance} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'free-wifi', question: wifiDraft.replace('[NYC address]', result.location.label), place: result.location },
      withoutAddress: { area: 'free-wifi', question: wifiDraft, edit: true },
    }} />
  </>;
}

export function FreeWifiReply({ outcome, onNewQuestion, onEdit, onRetry }: {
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
        title?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply wifi-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Wifi size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Find free Wi-Fi</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the LinkNYC snapshot on this device…" />}
    {outcome.kind === 'wifi' && <WifiResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'wifi' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        {outcome.kind === 'error' ? <button type="button" className="text-button" onClick={onRetry}>Retry LinkNYC lookup</button>
          : <button type="button" className="text-button" onClick={onEdit}>Enter an address</button>}
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
