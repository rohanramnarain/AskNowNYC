import { ChevronDown, MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { boundaryProjection, boundaryViewBox } from '../boundaries/boundary-map-layout';
import type { BoundaryPoint, BoundaryRegion } from '../boundaries/types';
import { loadBikeBackdrop, type BikeCount, type DistrictBackdrop } from './data';

type Marker = Extract<BikeCount, { kind: 'count' }>['markers'][number];
type Project = ReturnType<typeof boundaryProjection>['project'];

function linework(lines: number[][], project: Project) {
  return lines.map(([lon, lat, ...offsets]) => {
    const positions = [project([lon / 100_000, lat / 100_000])];
    for (let i = 0; i < offsets.length; i += 2) {
      lon += offsets[i];
      lat += offsets[i + 1];
      positions.push(project([lon / 100_000, lat / 100_000]));
    }
    return `M${positions.map(point => point.map(value => value.toFixed(1)).join(' ')).join('L')}`;
  }).join('');
}

export function BikeStatMap({ region, label, markers, address }: {
  region: BoundaryRegion; label: string; markers: Marker[]; address?: MapLocation;
}) {
  const titleId = useId();
  const descId = useId();
  const [backdrop, setBackdrop] = useState<DistrictBackdrop | 'unavailable'>();
  const [selected, setSelected] = useState<BoundaryPoint>();
  const projection = useMemo(() => boundaryProjection([], region, address?.point, .008), [region, address]);
  const terrain = useMemo(() => ({
    district: projection.path(region),
    streets: backdrop && backdrop !== 'unavailable' ? linework(backdrop.streets, projection.project) : '',
    routes: backdrop && backdrop !== 'unavailable' ? linework(backdrop.routes, projection.project) : '',
  }), [backdrop, projection, region]);
  const pin = address && projection.project(address.point);
  const active = markers.find(marker => marker.point[0] === selected?.[0] && marker.point[1] === selected[1]);
  const focus = active && projection.project(active.point);

  useEffect(() => {
    let current = true;
    void loadBikeBackdrop(region.id).then(data => {
      if (current) setBackdrop(data ?? 'unavailable');
    }).catch(() => { if (current) setBackdrop('unavailable'); });
    return () => { current = false; };
  }, [region.id]);

  return <>
    <figure className="district-map bikestat-map">
      <div className="district-map-stage">
        <svg role="img" aria-labelledby={titleId} aria-describedby={descId} viewBox={boundaryViewBox} fillRule="evenodd">
          <title id={titleId}>BikeStat summons map for {label}</title>
          <desc id={descId}>{markers.length} mapped locations{pin ? ' and the searched address' : ''}. The location list includes counts for each map marker.</desc>
          <path className="bikestat-map-district" d={terrain.district} />
          <path className="bikestat-map-streets" d={terrain.streets} />
          <path className="bikestat-map-routes" d={terrain.routes} />
          {[...markers].reverse().map(marker => {
            const [cx, cy] = projection.project(marker.point);
            const radius = 4.3 + Math.min(10, Math.sqrt(marker.count) * 1.65);
            return <circle key={marker.point.join(',')} className="bikestat-marker" cx={cx} cy={cy} r={radius}>
              <title>{marker.label} · {marker.count} {marker.count === 1 ? 'summons' : 'summonses'}</title>
            </circle>;
          })}
          {active && focus && <circle className="bikestat-marker-focus" cx={focus[0]} cy={focus[1]} r={8 + Math.min(10, Math.sqrt(active.count) * 1.65)} />}
          {pin && <g className="district-map-pin" transform={`translate(${pin.join(' ')})`}>
            <circle r="12" className="district-pin-halo" />
            <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
            <circle cy="-15" r="2.8" className="district-pin-center" />
          </g>}
        </svg>
        <span className="district-north" aria-hidden="true">N ↑</span>
      </div>
      <figcaption>
        <span><i className="bikestat-legend-marker" aria-hidden="true" />Reported summonses · larger dots show higher counts</span>
        {terrain.streets && <span><i className="bikestat-legend-street" aria-hidden="true" />Streets</span>}
        {terrain.routes && <span><i className="bikestat-legend-route" aria-hidden="true" />Current bike routes</span>}
        {pin && <span><MapPin size={15} aria-hidden="true" />Searched address</span>}
        {backdrop === 'unavailable' && <span role="status">Street and bike-route backdrop unavailable.</span>}
      </figcaption>
    </figure>
    {markers.length > 0 && <details className="bikestat-locations">
      <summary><span>{markers.length.toLocaleString('en-US')} mapped {markers.length === 1 ? 'location' : 'locations'}</span><ChevronDown size={16} aria-hidden="true" /></summary>
      <ul>
        {markers.map(marker => <li key={marker.point.join(',')}>
          <button type="button" aria-pressed={active === marker} onClick={() => setSelected(active === marker ? undefined : marker.point)}>
            <span>{marker.label}</span><span>{marker.count.toLocaleString('en-US')} {marker.count === 1 ? 'summons' : 'summonses'}</span>
          </button>
        </li>)}
      </ul>
    </details>}
  </>;
}
