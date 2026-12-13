import { MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { loadBikeBackdrop } from '../bikestat/data';
import { boundaryProjection, boundaryViewBox, packedLinework } from './boundary-map-layout';
import type { BoundaryPoint, BoundaryRegion, BoundarySnapshot } from './types';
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
    return left < 660 && right > 0 && top < 440 && bottom > 0;
  });
}

type Marker = { id: string | number; name: string; point: BoundaryPoint; unknown?: boolean };

export function LocalResultsMap({ boundaries, region, center, radius, markers, selected, label, descriptionText, showRadius }: {
  boundaries: BoundarySnapshot; region?: BoundaryRegion; center?: BoundaryPoint; radius: number;
  markers: Marker[]; selected?: Marker['id']; label: string; descriptionText: string; showRadius?: boolean;
}) {
  const title = useId();
  const description = useId();
  const [streets, setStreets] = useState<number[][]>();
  const layout = useMemo(() => {
    const view = center ? addressView(center, radius) : region;
    if (!view) return;
    const projection = boundaryProjection([], view, center, .008);
    const districts = boundaries.layers.find(layer => layer.id === 'community')?.regions ?? [];
    const boroughs = boundaries.layers.find(layer => layer.id === 'borough')?.regions ?? [];
    return { ...projection,
      districts: districts.filter(region => visible(region, projection.project)),
      boroughs: boroughs.filter(region => visible(region, projection.project)) };
  }, [boundaries, center, radius, region]);

  useEffect(() => {
    if (!layout) return;
    let active = true;
    void Promise.all(layout.districts.map(region => loadBikeBackdrop(region.id))).then(backdrops => {
      if (active) setStreets(backdrops.flatMap(backdrop => backdrop?.streets ?? []));
    }).catch(() => {
      if (active) setStreets([]);
    });
    return () => { active = false; };
  }, [layout]);
  const streetPath = useMemo(() => layout && streets ? packedLinework(streets, layout.project) : undefined, [layout, streets]);
  if (!layout) return null;

  const pin = center && layout.project(center);
  const rim = center && layout.project([center[0], center[1] + radius / 69.05]);
  const ordered = markers.map((marker, index) => ({ marker, index }));
  if (selected !== undefined) ordered.sort((a, b) => Number(a.marker.id === selected) - Number(b.marker.id === selected));
  return <figure className="district-map local-results-map">
    <div className="district-map-stage">
      <svg role="img" aria-labelledby={title} aria-describedby={description} viewBox={boundaryViewBox} fillRule="evenodd">
        <title id={title}>{label}</title>
        <desc id={description}>{descriptionText}</desc>
        <path className="local-map-land" d={layout.boroughs.map(layout.path).join('')} />
        {region && <path className="local-map-region" d={layout.path(region)} />}
        {streetPath && <path className="local-map-streets" d={streetPath} />}
        {showRadius && pin && rim && <circle className="local-map-radius" cx={pin[0]} cy={pin[1]} r={pin[1] - rim[1]} />}
        {pin && <g className="district-map-pin" transform={`translate(${pin.join(' ')})`}>
          <circle r="12" className="district-pin-halo" />
          <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
          <circle cy="-15" r="2.8" className="district-pin-center" />
        </g>}
        {ordered.map(({ marker, index }) => {
          const [x, y] = layout.project(marker.point);
          return <g key={marker.id} className="local-marker" data-unknown={marker.unknown} data-selected={selected === marker.id} transform={`translate(${x} ${y})`}>
            <title>{index + 1}. {marker.name}</title>
            <circle r={selected === marker.id ? 15 : 12} /><text y=".06em" textAnchor="middle" dominantBaseline="middle">{index + 1}</text>
          </g>;
        })}
      </svg>
      <span className="district-north" aria-hidden="true">N ↑</span>
    </div>
    <figcaption>
      <span>{markers.length} listed {markers.length === 1 ? 'site' : 'sites'}</span>
      {pin && <span><MapPin size={15} aria-hidden="true" />Searched address</span>}
      {streets?.length === 0 && <span>Street backdrop unavailable</span>}
    </figcaption>
  </figure>;
}
