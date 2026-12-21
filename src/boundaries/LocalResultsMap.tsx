import { ArrowUpRight, MapPin, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { loadBikeBackdrop } from '../bikestat/data';
import { boundaryProjection, boundaryViewBox, mapHeight, mapWidth, packedLinework } from './boundary-map-layout';
import type { BoundaryPoint, BoundaryRegion, BoundarySnapshot } from './types';
import type { useMapPreview } from './useMapPreview';
import './local-results-map.css';

function addressView([lon, lat]: BoundaryPoint, radius: number) {
  const y = radius / 69.05;
  const x = y / Math.cos(lat * Math.PI / 180);
  const outline: BoundaryPoint[] = [[lon - x, lat - y], [lon + x, lat - y], [lon + x, lat + y], [lon - x, lat + y]];
  return { polygons: [[outline]] };
}

function visible(region: BoundaryRegion, project: ReturnType<typeof boundaryProjection>['project']) {
  return region.polygons.some(([outline]) => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const point of outline) {
      const [x, y] = project(point);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return left < mapWidth && right > 0 && top < mapHeight && bottom > 0;
  });
}

type Marker<Id> = {
  id: Id; name: string; point: BoundaryPoint; unknown?: boolean; lines?: BoundaryPoint[][];
  summary: ReactNode; sources: readonly { label: string; url: string }[];
};

type MapPoint = readonly [x: number, y: number];
const markerDiameter = 36;
const spacingDirections: MapPoint[] = [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];

function spaceMarkers(points: MapPoint[], width: number, pin?: MapPoint) {
  const spacing = (markerDiameter + 3) * mapWidth / width;
  const inset = spacing / 2;
  const placed: MapPoint[] = pin ? [pin] : [];
  const clamp = ([x, y]: MapPoint): MapPoint => [
    Math.max(inset, Math.min(mapWidth - inset, x)), Math.max(inset, Math.min(mapHeight - inset, y)),
  ];
  return points.map(([x, y]) => {
    const candidates = [[x, y] as MapPoint, ...[1, 2, 3].flatMap(step => spacingDirections.map(([dx, dy]): MapPoint =>
      [x + dx * step * spacing, y + dy * step * spacing]))].map(clamp);
    const position = candidates.find(([left, top]) => placed.every(([px, py]) =>
      Math.abs(px - left) >= spacing - .1 || Math.abs(py - top) >= spacing - .1)) ?? candidates[0];
    placed.push(position);
    return position;
  });
}

export function LocalResultsMap<Id extends string | number>({ boundaries, region, center, radius, markers, interaction, label, descriptionText, markerCountLabel, showRadius, showCenterPin = true, centerPinLabel = 'Searched address', overlays, viewPoints, minStageWidth, streetBackdrop = true }: {
  boundaries: BoundarySnapshot; region?: BoundaryRegion; center?: BoundaryPoint; radius: number;
  markers: Marker<Id>[]; interaction: ReturnType<typeof useMapPreview<Id>>; label: string; descriptionText: string; showRadius?: boolean;
  markerCountLabel?: string;
  showCenterPin?: boolean;
  centerPinLabel?: string;
  viewPoints?: BoundaryPoint[];
  overlays?: readonly { className: string; polygons: BoundaryPoint[][][] }[];
  minStageWidth?: number;
  streetBackdrop?: boolean;
}) {
  const title = useId();
  const description = useId();
  const detailsTitle = useId();
  const reveal = useRef<'focus' | 'scroll'>(undefined);
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(mapWidth);
  const [overflowing, setOverflowing] = useState(false);
  const { preview, selected, details, detailsId, tooltipId, hoverProps, buttonProps, close } = interaction;
  const [streets, setStreets] = useState<number[][]>();
  const layout = useMemo(() => {
    const view = center ? addressView(center, radius) : region ?? (viewPoints?.length ? { polygons: [[viewPoints]] } : undefined);
    if (!view) return;
    const projection = boundaryProjection([], view, center, .008);
    const districts = boundaries.layers.find(layer => layer.id === 'community')?.regions ?? [];
    const boroughs = boundaries.layers.find(layer => layer.id === 'borough')?.regions ?? [];
    return { ...projection,
      districts: districts.filter(region => visible(region, projection.project)),
      landPath: boroughs.filter(region => visible(region, projection.project)).map(projection.path).join(''),
      regionPath: region && projection.path(region) };
  }, [boundaries, center, radius, region, viewPoints]);

  useEffect(() => {
    if (!streetBackdrop || !layout) return;
    let active = true;
    void Promise.all(layout.districts.map(region => loadBikeBackdrop(region.id))).then(backdrops => {
      if (active) setStreets(backdrops.flatMap(backdrop => backdrop?.streets ?? []));
    }).catch(() => {
      if (active) setStreets([]);
    });
    return () => { active = false; };
  }, [layout, streetBackdrop]);
  const streetPath = useMemo(() => streetBackdrop && layout && streets ? packedLinework(streets, layout.project) : undefined, [layout, streetBackdrop, streets]);
  const overlayPaths = useMemo(() => layout && overlays?.flatMap(shape => shape.polygons.length
    ? [{ className: shape.className, path: layout.path(shape) }] : []), [layout, overlays]);
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const viewport = scroller.current;
    let wasScrollable = false;
    const measure = () => {
      if (element.clientWidth) setWidth(element.clientWidth);
      if (!viewport) return;
      const overflow = viewport.scrollWidth - viewport.clientWidth;
      if (overflow > 0 && !wasScrollable) viewport.scrollLeft = overflow / 2;
      wasScrollable = overflow > 0;
      setOverflowing(wasScrollable);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (viewport) observer.observe(viewport);
    return () => observer.disconnect();
  }, [minStageWidth]);
  const active = markers.find(marker => marker.id === selected);
  useLayoutEffect(() => {
    const action = reveal.current;
    reveal.current = undefined;
    if (!action || selected === undefined) return;
    if (action === 'focus') details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [details, selected]);
  if (!layout) return null;

  const origin = center && layout.project(center);
  const pin = showCenterPin ? origin : undefined;
  const rim = center && layout.project([center[0], center[1] + radius / 69.05]);
  const anchors = markers.map(marker => layout.project(marker.point));
  const positions = spaceMarkers(anchors, width, pin).map(([x, y], index) => {
    const [anchorX, anchorY] = anchors[index];
    return { marker: markers[index], above: y >= mapHeight / 2,
      leader: x !== anchorX || y !== anchorY ? `M${anchorX},${anchorY}L${x},${y}` : undefined,
      style: { '--marker-x': `${x / mapWidth * 100}%`, '--marker-y': `${y / mapHeight * 100}%` } as CSSProperties };
  });
  const hovered = positions.find(({ marker }) => marker.id === preview && marker.id !== selected);
  const mapStage = <div className="district-map-stage" ref={stage} style={minStageWidth ? { minWidth: minStageWidth } : undefined}>
      <svg role="img" aria-labelledby={title} aria-describedby={description} viewBox={boundaryViewBox} fillRule="evenodd">
        <title id={title}>{label}</title>
        <desc id={description}>{descriptionText}</desc>
        <path className="local-map-land" d={layout.landPath} />
        {layout.regionPath && <path className="local-map-region" d={layout.regionPath} />}
        {overlayPaths?.map(({ className, path }) => <path key={className} className={className} d={path} />)}
        {streetPath && <path className="local-map-streets" d={streetPath} />}
        {markers.filter(marker => marker.lines?.length).map(marker =>
          <path key={marker.id} className="local-map-corridor" fill="none" data-active={(preview ?? selected) === marker.id}
            d={marker.lines?.map(line => `M${line.map(point => layout.project(point).join(',')).join('L')}`).join('')} />)}
        {showRadius && origin && rim && <circle className="local-map-radius" cx={origin[0]} cy={origin[1]} r={origin[1] - rim[1]} />}
        {positions.flatMap(({ marker, leader }) => leader ? <path className="local-map-leader" key={marker.id} d={leader} /> : [])}
        {pin && <g className="district-map-pin" transform={`translate(${pin.join(' ')})`}>
          <circle r="12" className="district-pin-halo" />
          <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
          <circle cy="-15" r="2.8" className="district-pin-center" />
        </g>}
      </svg>
      <span className="district-north" aria-hidden="true">N ↑</span>
      {positions.map(({ marker, style }, index) => {
        const button = buttonProps(marker.id);
        return <button key={marker.id} type="button" className="local-marker" style={style}
          aria-label={`${index + 1}. ${marker.name}`} data-unknown={marker.unknown}
          data-active={(preview ?? selected) === marker.id} data-selected={selected === marker.id}
          {...hoverProps(marker.id)} {...button} onClick={event => {
            if (selected !== marker.id) reveal.current = event.detail === 0 ? 'focus' : 'scroll';
            button.onClick(event);
          }}><span aria-hidden="true">{index + 1}</span></button>;
      })}
      {hovered && <div className="local-map-tooltip" id={tooltipId} role="tooltip" data-above={hovered.above}
        style={hovered.style} {...hoverProps(hovered.marker.id)}>
        <strong>{hovered.marker.name}</strong>
        {hovered.marker.summary}
      </div>}
    </div>;
  return <figure className="district-map local-results-map">
    {overflowing && <p className="local-map-scroll-hint">Scroll sideways to explore all map points.</p>}
    {minStageWidth ? <div className="local-map-scroll" ref={scroller} tabIndex={overflowing ? 0 : undefined}
      role={overflowing ? 'region' : undefined} aria-label={overflowing ? `Scrollable ${label.toLowerCase()}` : undefined}>
      {mapStage}
    </div> : mapStage}
    <section className="local-map-details" id={detailsId} ref={details} aria-labelledby={detailsTitle} tabIndex={-1} hidden={!active}>
      {active && <>
        <div className="local-map-details-heading">
          <h4 id={detailsTitle}>{active.name}</h4>
          <button type="button" className="local-map-close" aria-label="Close map details" onClick={close}><X size={18} aria-hidden="true" /></button>
        </div>
        {active.summary}
        {active.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
          {source.label}<ArrowUpRight size={14} aria-hidden="true" />
        </a>)}
      </>}
    </section>
    <figcaption>
      {markers.length > 0 && <span>{markerCountLabel ?? `${markers.length} listed ${markers.length === 1 ? 'site' : 'sites'}`}</span>}
      {pin && <span><MapPin size={15} aria-hidden="true" />{centerPinLabel}</span>}
      {streetBackdrop && streets?.length === 0 && <span>Street backdrop unavailable</span>}
    </figcaption>
  </figure>;
}
