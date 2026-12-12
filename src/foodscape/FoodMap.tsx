import { MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { loadBikeBackdrop } from '../bikestat/data';
import { boundaryProjection, boundaryViewBox, packedLinework } from '../boundaries/boundary-map-layout';
import type { BoundaryPoint, BoundaryRegion } from '../boundaries/types';
import { foodRadiusMiles, type FoodResult } from './data';

function addressView([lon, lat]: BoundaryPoint) {
  const y = foodRadiusMiles / 69.05;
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

export function FoodMap({ result, label, selected }: { result: FoodResult; label: string; selected?: number }) {
  const title = useId();
  const description = useId();
  const center = result.request.area.kind === 'address' ? result.request.area.location.point : undefined;
  const [streets, setStreets] = useState<number[][]>();
  const layout = useMemo(() => {
    const view = center ? addressView(center) : result.region;
    if (!view) return;
    const projection = boundaryProjection([], view, center, .008);
    const districts = result.boundaries.layers.find(layer => layer.id === 'community')?.regions ?? [];
    const boroughs = result.boundaries.layers.find(layer => layer.id === 'borough')?.regions ?? [];
    return { ...projection,
      districts: districts.filter(region => visible(region, projection.project)),
      boroughs: boroughs.filter(region => visible(region, projection.project)) };
  }, [result, center]);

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
  return <figure className="district-map food-map">
    <div className="district-map-stage">
      <svg role="img" aria-labelledby={title} aria-describedby={description} viewBox={boundaryViewBox} fillRule="evenodd">
        <title id={title}>Food help map for {label}</title>
        <desc id={description}>The numbered sites match the location list below the map.</desc>
        <path className="food-map-land" d={layout.boroughs.map(layout.path).join('')} />
        {result.region && <path className="food-map-region" d={layout.path(result.region)} />}
        {streetPath && <path className="food-map-streets" d={streetPath} />}
        {pin && <g className="district-map-pin" transform={`translate(${pin.join(' ')})`}>
          <circle r="12" className="district-pin-halo" />
          <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
          <circle cy="-15" r="2.8" className="district-pin-center" />
        </g>}
        {result.shown.map(({site, matching}, index) => {
          const [x, y] = layout.project(site.point);
          return <g key={site.id} className="food-marker" data-unknown={!matching.length} data-selected={selected === site.id} transform={`translate(${x} ${y})`}>
            <title>{index + 1}. {site.name}</title>
            <circle r={selected === site.id ? 15 : 12} /><text y=".06em" textAnchor="middle" dominantBaseline="middle">{index + 1}</text>
          </g>;
        })}
      </svg>
      <span className="district-north" aria-hidden="true">N ↑</span>
    </div>
    <figcaption>
      <span>{result.shown.length} listed {result.shown.length === 1 ? 'site' : 'sites'}</span>
      {pin && <span><MapPin size={15} aria-hidden="true" />Searched address</span>}
      {streets?.length === 0 && <span>Street backdrop unavailable</span>}
    </figcaption>
  </figure>;
}
