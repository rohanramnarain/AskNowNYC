import { ArrowUpRight, Leaf, MapPinned } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { matchingRainGardens, rainGardenName, rainGardenPoints, rainGardenSetting, rainGardenSource,
  type RainGardenMatch, type RainGardenResult } from './data';
import { depGardenMap, gardenStageLabels, rainGardenProvenance, rainGardenQuestion, rainGardenRadius,
  type GardenStage } from './query';
import './rain-gardens.css';

type Outcome = RainGardenResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
type Actions = { onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onStormwater: (location: MapLocation) => void };

const dateLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const maxMapPoints = 12;

function SourceLink({ label, url }: { label: string; url: string }) {
  return <a className="rain-garden-source" href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function GardenDetails({ match }: { match: RainGardenMatch }) {
  const { site, distance } = match;
  return <p>{site.type} · {site.status} · {rainGardenSetting(site)} · {distance.toFixed(2)} mi away</p>;
}

function GardenResults({ result, onNewQuestion, onStormwater }: Pick<Actions, 'onNewQuestion' | 'onStormwater'> & { result: RainGardenResult }) {
  const { request, nearby, sourceDate } = result;
  const location = request.location;
  const [stage, setStage] = useState(request.stage);
  const matching = matchingRainGardens(nearby, stage);
  const allPoints = rainGardenPoints(matching);
  const points = allPoints.slice(0, maxMapPoints);
  const first = matching[0];
  const map = useMapPreview<string>();
  const highlighted = map.preview ?? map.selected;
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);

  return <>
    <div className="answer-card rain-garden-answer">
      <p className="rain-garden-headline" role="status">{first
        ? `${matching.length} ${matching.length === 1 ? 'matching installation' : 'matching installations'}`
        : 'No matching rain gardens in this snapshot'}</p>
      <p>{location.label} · Within half a mile, straight-line distance</p>
      {first && <>
        <p><strong>Closest match · {rainGardenName(first.site)}</strong></p>
        <GardenDetails match={first} />
        <SourceLink {...rainGardenSource(first.site)} />
      </>}
      {!first && nearby.length > 0 && <p>Try a different project status to see the nearby listings in this snapshot.</p>}
      <p>DEP inventory updated <time dateTime={sourceDate}>{dateLabel.format(new Date(sourceDate + 'T00:00:00Z'))}</time>.</p>
      <button type="button" className="new-question-button rain-garden-handoff" onClick={() => onStormwater(location)}>
        <MapPinned size={17} aria-hidden="true" /> Check stormwater flooding at this address
      </button>
    </div>

    <label className="rain-garden-filter">Project status
      <select value={stage} onChange={event => { map.close(); setStage(event.target.value as GardenStage); }}>
        {(Object.keys(gardenStageLabels) as GardenStage[]).map(value =>
          <option key={value} value={value}>{gardenStageLabels[value]}</option>)}
      </select>
    </label>

    {points.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={rainGardenRadius}
      label="Rain gardens map" descriptionText="Numbered map points match the list. Installations at the same coordinates share a point."
      markerCountLabel={`${points.length} mapped ${points.length === 1 ? 'location' : 'locations'}`}
      interaction={map} showRadius
      markers={points.map(point => ({
        id: point.id, point: point.point,
        name: [...new Set(point.matches.map(({ site }) => rainGardenName(site)))].join(' · '),
        summary: <>{point.matches.map(match => <GardenDetails key={match.site.id} match={match} />)}</>,
        sources: point.matches.map(({ site }) => rainGardenSource(site)),
      }))} /> : boundaries === null
      ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
      : <PendingLine text="Loading the local map…" />)}

    {points.length > 0 && <section className="rain-garden-list" aria-label="Nearby rain garden installations">
      {points.length < allPoints.length && <p>Showing the {points.length} closest of {allPoints.length} mapped locations.</p>}
      <ol role="list">{points.map((point, index) => <li key={point.id} className="local-map-result"
        data-active={highlighted === point.id} {...map.hoverProps(point.id)}>
        {point.matches.map(match => <div className="rain-garden-entry" key={match.site.id}>
          <button type="button" className="rain-garden-name" {...map.buttonProps(point.id)}>
            <span aria-hidden="true">{index + 1}</span>{rainGardenName(match.site)}
          </button>
          <GardenDetails match={match} />
          <SourceLink {...rainGardenSource(match.site)} />
        </div>)}
      </li>)}</ol>
    </section>}

    <div className="rain-garden-sources" role="group" aria-label="Rain garden data sources">
      <SourceLink label="DEP Green Infrastructure Program Map" url={depGardenMap} />
      <SourceLink label="Snapshot provenance" url={rainGardenProvenance} />
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'rain-gardens', question: rainGardenQuestion(location.label, stage), place: location },
      withoutAddress: { area: 'rain-gardens', question: rainGardenQuestion('[NYC address]', stage), edit: true },
    }} />
  </>;
}

export function RainGardensReply({ outcome, onNewQuestion, onEdit, onRetry, onStormwater }: Actions & { outcome: Outcome }) {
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
  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Leaf size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Rain gardens near you</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the DEP inventory…" />}
    {outcome.kind === 'rain-gardens' && <GardenResults result={outcome} onNewQuestion={onNewQuestion} onStormwater={onStormwater} />}
    {outcome.kind !== 'rain-gardens' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry rain garden lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
