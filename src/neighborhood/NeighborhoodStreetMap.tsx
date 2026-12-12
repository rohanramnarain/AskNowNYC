import { ArrowDown, ArrowUpRight, Cannabis, GlassWater, MapPin, Store, Utensils } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createStreetMap, mapViewport, type GeoPoint, type StreetSnapshot } from './street-map-layout';
import type { FoundActivity } from './types';

const streetDataUrl = `${import.meta.env.BASE_URL}neighborhood/slam-streets.json`;
const streetProvenanceUrl = `${import.meta.env.BASE_URL}neighborhood/SLAM-STREETS-PROVENANCE.json`;

let data: Promise<StreetSnapshot> | undefined;

function loadStreets() {
  data ??= fetch(streetDataUrl).then(async response => {
    if (!response.ok) throw new Error('Could not load street data');
    const snapshot = await response.json() as StreetSnapshot;
    if (snapshot.schema !== 1 || !snapshot.streets?.length) throw new Error('Unexpected street data');
    return snapshot;
  }).catch(error => {
    data = undefined;
    throw error;
  });
  return data;
}

const pinStyle = {
  business: { label: 'Business license', Icon: Store },
  liquor: { label: 'Liquor', Icon: GlassWater },
  cannabis: { label: 'Cannabis', Icon: Cannabis },
  dining: { label: 'Outdoor dining', Icon: Utensils },
} as const;

type MappedRecord = FoundActivity & { point: GeoPoint; category: keyof typeof pinStyle };
type ScreenPoint = { x: number; y: number };
type StreetMarker = { at: ScreenPoint; shown: ScreenPoint; records: MappedRecord[] };

const centerPoint = { x: mapViewport.width / 2, y: mapViewport.height / 2 };
const screenDistance = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function mapMarkers(records: readonly FoundActivity[], project: (point: GeoPoint) => ScreenPoint, stageWidth: number) {
  const tapWidth = 44 * mapViewport.width / stageWidth;
  const gutter = tapWidth / 2 + 1;
  const close = (a: ScreenPoint, b: ScreenPoint) => Math.abs(a.x - b.x) < tapWidth && Math.abs(a.y - b.y) < tapWidth;
  const clamp = (at: ScreenPoint) => ({
    x: Math.max(gutter, Math.min(at.x, mapViewport.width - gutter)),
    y: Math.max(gutter, Math.min(at.y, mapViewport.height - gutter)),
  });
  const markers: StreetMarker[] = [];
  for (const record of records) {
    if (record.category === 'events' || !record.point || record.distanceMeters === undefined) continue;
    const item = record as MappedRecord;
    const at = project(item.point);
    const offset = screenDistance(centerPoint, at) < gutter
      ? { x: centerPoint.x + gutter + 13, y: centerPoint.y + 10 } : at;
    const shown = clamp(offset);
    const nearby = markers.find(marker => screenDistance(marker.at, at) < Math.max(27, gutter) || close(marker.shown, shown));
    if (nearby) {
      nearby.records.push(item);
      continue;
    }
    markers.push({ at, shown, records: [item] });
  }
  return markers;
}

function markerTitle(records: readonly MappedRecord[]) {
  return records.length === 1 ? `${pinStyle[records[0].category].label}: ${records[0].name}`
    : `${records.length} nearby records: ${records.map(record => record.name).join(', ')}`;
}

export function NeighborhoodStreetMap({ center, radius, records, address, onOpenRecord }: {
  center: GeoPoint;
  radius: number;
  records: FoundActivity[];
  address: string;
  onOpenRecord: (id: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<StreetSnapshot | 'error'>();
  const [selectedId, setSelectedId] = useState<string>();
  const [stageWidth, setStageWidth] = useState(mapViewport.width as number);
  const stageElement = useRef<HTMLDivElement>(null);
  const selection = useRef<HTMLDivElement>(null);
  const selectionTrigger = useRef<HTMLButtonElement>(null);
  const selectionNavigation = useRef<'keyboard' | 'pointer'>(undefined);
  const helpId = useId();
  const selectionId = useId();

  useEffect(() => {
    let mounted = true;
    void loadStreets().then(streets => { if (mounted) setSnapshot(streets); })
      .catch(() => { if (mounted) setSnapshot('error'); });
    return () => { mounted = false; };
  }, []);

  const layout = useMemo(() => snapshot && snapshot !== 'error' ? createStreetMap(snapshot.streets, center, radius, address) : undefined,
    [snapshot, center, radius, address]);
  const markers = useMemo(() => layout ? mapMarkers(records, layout.project, stageWidth) : [], [layout, records, stageWidth]);
  const hasMarkers = markers.length > 0;

  useLayoutEffect(() => {
    const stage = stageElement.current;
    if (!stage) return;
    const measure = () => { if (stage.clientWidth) setStageWidth(stage.clientWidth); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [hasMarkers]);

  useLayoutEffect(() => {
    if (!selectedId || !selectionNavigation.current) return;
    const navigation = selectionNavigation.current;
    selectionNavigation.current = undefined;
    const firstAction = selection.current?.querySelector('button');
    if (navigation === 'keyboard') firstAction?.focus({ preventScroll: true });
    firstAction?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [selectedId]);

  if (snapshot === 'error' || (layout && !layout.paths.length)) {
    return <p className="street-map-unavailable" role="status">Street map unavailable for this address. The public records are below.</p>;
  }
  if (!layout) return <p className="street-map-unavailable" role="status">Loading the local street map…</p>;
  if (!markers.length) return null;

  const selected = markers.find(marker => marker.records.some(record => record.id === selectedId));
  const addressLine = address.split(',')[0];
  const feet250 = layout.radiusPixels * 76.2 / radius;
  const displayCategories = (Object.keys(pinStyle) as (keyof typeof pinStyle)[]).filter(category =>
    markers.some(marker => marker.records.some(record => record.category === category)));

  return <section className="neighborhood-street-map" aria-label={`Street map around ${address}`} aria-describedby={helpId}>
    <div className="street-map-head">
      <h3>Around {addressLine}</h3>
      <p id={helpId}>Select a pin to see the public record.</p>
    </div>
    <div className="neighborhood-map-stage" ref={stageElement}>
      <svg className="street-map-base" viewBox={`0 0 ${mapViewport.width} ${mapViewport.height}`} aria-hidden="true">
        <g className="street-map-casing">{layout.paths.map(path => <path key={path.id} d={path.d} />)}</g>
        <g className="street-map-roads">{layout.paths.map(path => <path key={path.id} d={path.d} />)}</g>
        <g>{layout.labels.map(label => <text key={label.name} x={label.x} y={label.y}
          transform={`rotate(${label.angle} ${label.x} ${label.y})`} className="street-map-label">{label.name}</text>)}</g>
        {markers.filter(marker => screenDistance(marker.at, marker.shown) > 1).map(marker => <path key={marker.records[0].id}
          className="street-map-leader" d={`M${marker.at.x},${marker.at.y}L${marker.shown.x},${marker.shown.y}`} />)}
        <path className="street-map-scale" d={`M19,${mapViewport.height - 29}v6h${feet250}v-6`} />
        <text className="street-map-label street-map-scale-text" textAnchor="start" x="19" y={mapViewport.height - 33}>250 ft</text>
      </svg>
      <span className="street-map-north" aria-hidden="true">N ↑</span>
      <span className="street-map-address" aria-hidden="true"><MapPin size={15} />{addressLine}</span>
      <span className="street-map-anchor" aria-hidden="true"><MapPin size={25} fill="currentColor" /></span>
      {markers.map(marker => {
        const first = marker.records[0];
        const { Icon } = pinStyle[first.category];
        const group = marker.records.length > 1;
        return <button type="button" key={first.id} className="street-marker" data-category={group ? 'group' : first.category}
          aria-label={markerTitle(marker.records)} aria-pressed={selected === marker} aria-controls={selectionId}
          onClick={event => {
            selectionTrigger.current = event.currentTarget;
            selectionNavigation.current = event.detail === 0 ? 'keyboard' : 'pointer';
            setSelectedId(selected === marker ? undefined : first.id);
          }}
          style={{ left: `${100 * marker.shown.x / mapViewport.width}%`, top: `${100 * marker.shown.y / mapViewport.height}%` }}>
          <span>{group ? marker.records.length : <Icon size={15} aria-hidden="true" />}</span>
        </button>;
      })}
    </div>
    <div className="street-map-selection" id={selectionId} aria-live="polite" ref={selection} onKeyDown={event => {
      if (event.key === 'Escape') {
        setSelectedId(undefined);
        selectionTrigger.current?.focus();
      }
    }}>
      {selected ? <ul role="list">{selected.records.map(record => <li key={record.id}>
        <div><strong>{record.name}</strong><span>{[pinStyle[record.category].label, record.status, record.address].filter(Boolean).join(' · ')}</span></div>
        <button type="button" className="text-button" aria-label={`Open record for ${record.name}`} onClick={() => onOpenRecord(record.id)}>Open record <ArrowDown size={15} aria-hidden="true" /></button>
      </li>)}</ul> : null}
    </div>
    <div className="street-map-key">
      <ul className="neighborhood-legend" role="list">
        <li><MapPin size={15} aria-hidden="true" />Searched address</li>
        {displayCategories.map(category => <li key={category}><span className="street-map-swatch" data-category={category} aria-hidden="true" />{pinStyle[category].label}</li>)}
        {markers.some(marker => marker.records.length > 1) && <li>Numbered pins group nearby records</li>}
      </ul>
      <a href={streetProvenanceUrl} className="street-map-credit" target="_blank" rel="noreferrer">Streets from NYC Open Data <ArrowUpRight size={12} aria-hidden="true" /></a>
    </div>
  </section>;
}
