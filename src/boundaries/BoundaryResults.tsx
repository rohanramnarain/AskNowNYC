import { ArrowUpRight, Focus, Map, MapPin } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import type { SharedQuestion } from '../shared-question';
import { boundaryLabelPoint, boundaryProjection, boundaryViewBox } from './boundary-map-layout';
import type { BoundaryLayerId, BoundaryResult, BoundaryRun } from './types';
import './boundaries.css';

const boroughLabels = [
  { name: 'Manhattan', point: [-73.9639, 40.7875] },
  { name: 'The Bronx', point: [-73.8824, 40.8582] },
  { name: 'Queens', point: [-73.8179, 40.7258] },
  { name: 'Brooklyn', point: [-73.9497, 40.6391] },
  { name: 'Staten Island', point: [-74.1538, 40.5748] },
] satisfies { name: string; point: [number, number] }[];

const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

const regionLabel: Record<BoundaryLayerId, string> = { borough: '', community: 'CD', council: 'Council', police: 'Precinct', school: 'School district' };

function shortRegionName(layer: BoundaryLayerId, region: { id: string; name: string }) {
  if (layer === 'borough' || !/^\d+$/.test(region.id)) return region.name;
  const number = layer === 'community' ? Number(region.id) % 100 : Number(region.id);
  return `${regionLabel[layer]} ${number}`;
}

function dateLabel(value: string) {
  const date = Date.parse(value);
  return Number.isFinite(date) ? dateFormatter.format(date) : value;
}

type BoundaryView = Extract<SharedQuestion, { area: 'boundaries' }>;

function BoundaryMap({ result, question, initialView, onNearbyRecords, onNewQuestion }: {
  result: BoundaryResult; question: string; initialView?: BoundaryView;
  onNearbyRecords: (location: MapLocation) => void; onNewQuestion: () => void;
}) {
  const [layerId, setLayerId] = useState(initialView?.layer ?? result.layerId);
  const [regionId, setRegionId] = useState(initialView ? initialView.region : result.regionId);
  const [citywide, setCitywide] = useState(initialView?.citywide ?? !(result.regionId || result.focusBoroughId));
  const mapId = useId();
  const mapDescriptionId = useId();
  const regionSelectId = useId();
  const regions = result.snapshot.layers;
  const layer = regions.find(item => item.id === layerId) ?? regions[0];
  const selected = layer.regions.find(region => region.id === regionId);
  const boroughs = regions.find(item => item.id === 'borough')?.regions ?? layer.regions;
  const focusedBorough = boroughs.find(region => region.id === result.focusBoroughId);
  const layerScope = focusedBorough && !citywide ? `${layer.label} in ${focusedBorough.name}` : layer.label;
  const searchedLocation = result.point && { label: result.title, point: result.point };
  const view = { area: 'boundaries', layer: layer.id, region: selected?.id, citywide } as const;
  const blocks = useMemo(() => {
    const projection = boundaryProjection(boroughs, citywide ? undefined : selected ?? focusedBorough, citywide ? undefined : result.point);
    const pin = result.point ? projection.project(result.point) : undefined;
    const zoomLabels: { name: string; point: readonly [number, number] }[] = [];
    if (!citywide) for (const region of [selected, ...layer.regions].filter(region => region !== undefined)) {
      const anchor = boundaryLabelPoint(region);
      if (!anchor || zoomLabels.length >= 8) continue;
      const [x, y] = projection.project(anchor);
      const label = [x, y] as const;
      if (!projection.contains(label) || (pin && Math.abs(pin[0] - x) < 40 && Math.abs(pin[1] - y) < 31)
        || zoomLabels.some(({ point: [lx, ly] }) => Math.abs(lx - x) < 76 && Math.abs(ly - y) < 29)) continue;
      zoomLabels.push({ name: shortRegionName(layer.id, region), point: label });
    }
    return {
      context: boroughs.map(region => ({ id: region.id, path: projection.path(region) })),
      regions: layer.regions.map(region => ({ id: region.id, name: region.name, path: projection.path(region) })),
      labels: citywide ? boroughLabels.map(label => ({ name: label.name, point: projection.project(label.point) }))
        .filter(label => projection.contains(label.point)) : zoomLabels,
      point: pin,
    };
  }, [boroughs, citywide, focusedBorough, layer, result.point, selected]);

  function chooseLayer(next: BoundaryLayerId) {
    setLayerId(next);
    const matchingRegions = result.matches?.filter(match => match.layerId === next) ?? [];
    const nextRegion = next === result.layerId ? result.regionId : matchingRegions.length === 1 ? matchingRegions[0].regionId : undefined;
    setRegionId(nextRegion);
    setCitywide(!(nextRegion || focusedBorough));
  }

  function chooseRegion(next?: string) {
    setRegionId(next);
    if (!next) setCitywide(!focusedBorough);
  }

  return <>
    <div className="district-answer" aria-live="polite">
      <div><span className="district-answer-label">{selected ? layer.label : 'NYC boundaries'}</span>
        <h3>{selected?.name ?? (result.kind === 'overview' ? layerScope : result.title)}</h3>
        {result.kind === 'address' && selected && <p><MapPin size={16} aria-hidden="true" />{result.title}</p>}
        {result.detail && !result.point && <p>{result.detail}</p>}
      </div>
      {(selected || focusedBorough) && <button type="button" className="district-zoom" aria-pressed={!citywide} aria-controls={mapId}
        onClick={() => setCitywide(value => !value)}><Focus size={17} aria-hidden="true" />{citywide ? 'Zoom to area' : 'Show all NYC'}</button>}
    </div>
    {searchedLocation && <button type="button" className="map-result-action" onClick={() => onNearbyRecords(searchedLocation)}>
      <MapPin size={16} aria-hidden="true" /> See nearby records
    </button>}
    <div className="district-map-tools">
      <div className="district-layers" role="group" aria-label="Boundary layers">
        {regions.map(item => <button type="button" key={item.id} aria-pressed={layer.id === item.id}
          onClick={() => chooseLayer(item.id)}>{item.label}</button>)}
      </div>
      <div className="district-select">
        <label htmlFor={regionSelectId}>Region</label>
        <select id={regionSelectId} value={regionId ?? ''} onChange={event => chooseRegion(event.target.value || undefined)}>
          <option value="">All regions</option>
          {layer.regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
      </div>
    </div>
    <figure className="district-map" aria-describedby={mapDescriptionId}>
      <div className="district-map-stage" id={mapId}>
        <svg viewBox={boundaryViewBox} role="img" aria-label={`Map of ${selected?.name ?? layer.label}`}>
          <g className="district-coast" fillRule="evenodd">
            {blocks.context.map(region => <path key={region.id} d={region.path} />)}
          </g>
          <g className="district-polygons" aria-hidden="true" fillRule="evenodd">
            {blocks.regions.filter(region => region.id !== selected?.id).map(region => <path data-region={region.id} key={region.id}
              d={region.path} onClick={() => chooseRegion(region.id)}><title>{region.name}</title></path>)}
            {selected && blocks.regions.filter(region => region.id === selected?.id).map(region => <path data-region={region.id} key={region.id}
              data-selected="true" d={region.path}><title>{region.name}</title></path>)}
          </g>
          <g className="district-map-labels" aria-hidden="true">
            {blocks.labels.map(({ name, point: [x, y] }, index) => <text key={`${name}:${index}`} x={x} y={y}>{name}</text>)}
          </g>
          {blocks.point && <g className="district-map-pin" aria-hidden="true" transform={`translate(${blocks.point[0]},${blocks.point[1]})`}>
            <circle r="12" className="district-pin-halo" /><path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
            <circle cy="-15" r="2.8" className="district-pin-center" />
          </g>}
        </svg>
        <span className="district-north" aria-hidden="true">N ↑</span>
      </div>
      <figcaption id={mapDescriptionId}>
        {selected ? <span><i className="district-highlight-key" aria-hidden="true" />{selected.name}</span>
          : <span><i className="district-outline-key" aria-hidden="true" />{layer.label}</span>}
        {blocks.point && <span><MapPin size={15} aria-hidden="true" />Searched location</span>}
        <span>Select an area on the map or in the Region menu.</span>
      </figcaption>
    </figure>
    {Boolean(result.matches?.length) && <div className="district-overlap">
      <h4>Districts at this location</h4>
      <ul role="list">{result.matches?.flatMap(match => {
        const matchingLayer = regions.find(item => item.id === match.layerId);
        const matchingRegion = matchingLayer?.regions.find(item => item.id === match.regionId);
        return matchingLayer && matchingRegion ? [<li key={`${match.layerId}:${match.regionId}`}>
          <button type="button" aria-pressed={layer.id === match.layerId && selected?.id === match.regionId}
            onClick={() => { setLayerId(match.layerId); setRegionId(match.regionId); setCitywide(false); }}>
            <span>{matchingLayer.label}</span><strong>{matchingRegion.name}</strong>
          </button>
        </li>] : [];
      })}</ul>
    </div>}
    {result.point && result.detail && <p className="district-geography-note">{result.detail}</p>}
    <p className="district-provenance">
      <span>Snapshot <time dateTime={result.snapshot.snapshotDate}>{dateLabel(result.snapshot.snapshotDate)}</time></span>
      <a href={layer.sourceUrl} target="_blank" rel="noreferrer">NYC Open Data source <ArrowUpRight size={14} aria-hidden="true" /></a>
      <a href="https://boundaries.beta.nyc/" target="_blank" rel="noreferrer">BetaNYC Boundaries Map <ArrowUpRight size={14} aria-hidden="true" /></a>
    </p>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { ...view, question, place: searchedLocation },
      withoutAddress: { ...view, question: `Show NYC ${layer.label.toLowerCase()}.` },
    }} />
  </>;
}

interface BoundaryResultsProps {
  run: BoundaryRun;
  initialView?: BoundaryView;
  onNewQuestion: () => void;
  onRetry: () => void;
  onSelect: (query: string) => void;
  onNearbyRecords: (location: MapLocation) => void;
}

export function BoundaryResults({ run, initialView, onNewQuestion, onRetry, onSelect, onNearbyRecords }: BoundaryResultsProps) {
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

  const mapped = run.state === 'ready' && run.result.kind !== 'unmatched' && run.result.kind !== 'ambiguous';
  return <section className="conversation-reply district-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Map size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>District map</h2>
    </div>
    {run.state === 'loading' && <PendingLine text="Finding the boundary on this device…" />}
    {run.state === 'error' && <div className="district-notice"><p role="alert">{run.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button></div>}
    {run.state === 'ready' && (run.result.kind === 'unmatched' || run.result.kind === 'ambiguous'
      ? <div className="district-notice"><h3>{run.result.title}</h3>
        {run.result.detail && <p>{run.result.detail}</p>}
        {Boolean(run.result.choices?.length) && <ul role="list">{run.result.choices?.map(choice => <li key={choice.query}>
          <button type="button" onClick={() => onSelect(choice.query)}>{choice.label}</button>
        </li>)}</ul>}
      </div>
      : <BoundaryMap key={run.id} result={run.result} question={run.question} initialView={initialView}
        onNearbyRecords={onNearbyRecords} onNewQuestion={onNewQuestion} />)}
    {!mapped && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
