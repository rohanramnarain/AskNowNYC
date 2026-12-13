import { MapPin } from 'lucide-react';
import { useId, useMemo } from 'react';
import { boundaryProjection, boundaryViewBox } from '../boundaries/boundary-map-layout';
import type { BoundaryPoint } from '../boundaries/types';
import { commonTreeName, treeBounds, type StreetTree, type StreetTreeResult } from './data';

type Result = StreetTreeResult;
type Project = ReturnType<typeof boundaryProjection>['project'];

function streetLayout(result: Result, project: Project) {
  const lines: string[] = [];
  const segments: { name: string; x: number; y: number; length: number; angle: number }[] = [];
  for (const [name, ...coordinates] of result.streets) {
    const points = [];
    for (let index = 0; index < coordinates.length; index += 2) {
      points.push(project([coordinates[index] / 100_000, coordinates[index + 1] / 100_000]));
    }
    if (points.every(([x]) => x < -4) || points.every(([x]) => x > 664)
      || points.every(([, y]) => y < -4) || points.every(([, y]) => y > 444)) continue;
    lines.push(`M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`);
    for (let index = 1; index < points.length; index++) {
      const [a, b] = [points[index - 1], points[index]];
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (x < 82 || x > 578 || y < 37 || y > 400 || Math.hypot(x - 330, y - 208) < 52 || length < name.length * 6) continue;
      const bearing = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      const angle = ((bearing + 270) % 180) - 90;
      segments.push({ name, x, y, length, angle });
    }
  }
  const labels: typeof segments = [];
  for (const segment of segments.sort((a, b) => b.length - a.length)) {
    if (labels.some(label => label.name === segment.name || Math.hypot(label.x - segment.x, label.y - segment.y) < 89)) continue;
    labels.push(segment);
    if (labels.length === 7) break;
  }
  return { lines: lines.join(''), labels };
}

export function StreetTreeMap({ result, selected, onSelect }: { result: Result; selected?: number; onSelect: (id: number) => void }) {
  const title = useId();
  const description = useId();
  const layout = useMemo(() => {
    const { west, south, east, north } = treeBounds(result.location.point);
    const outline: BoundaryPoint[] = [[west, south], [east, south], [east, north], [west, north]];
    const projection = boundaryProjection([], { polygons: [[outline]] }, result.location.point, .001);
    const [x, y] = projection.project(result.location.point);
    const radius = projection.project([east, result.location.point[1]])[0] - x;
    return { ...projection, x, y, radius, street: streetLayout(result, projection.project) };
  }, [result]);
  const markers = new Map<string, StreetTree[]>();
  for (const tree of [...result.confirmed, ...result.newer]) {
    const key = tree.point.join(',');
    const group = markers.get(key) ?? [];
    group.push(tree);
    markers.set(key, group);
  }
  const positionOf = ([tree, ...rest]: StreetTree[]) => {
    const [x, y] = layout.project(tree.point);
    const mixed = rest.some(other => Boolean(other.planted) !== Boolean(tree.planted));
    return { y, confirmedX: x - (mixed ? 7 : 0), newerX: x + (mixed ? 7 : 0) };
  };
  return <figure className="district-map street-tree-map">
    <div className="district-map-stage">
      <svg role="img" aria-labelledby={title} aria-describedby={description} viewBox={boundaryViewBox} fillRule="evenodd">
        <title id={title}>Street tree map near {result.location.label}</title>
        <desc id={description}>A 500-foot circle around the searched address. Green dots show confirmed trees. Gold diamonds show newer plantings. All records are listed below the map.</desc>
        <path className="street-tree-land" d={layout.path({ polygons: result.land })} />
        <path className="street-tree-roads" d={layout.street.lines} />
        <circle className="street-tree-radius" cx={layout.x} cy={layout.y} r={layout.radius} />
        <g aria-hidden="true" className="street-tree-road-labels">{layout.street.labels.map(({ name, x, y, angle }) =>
          <text key={name} transform={`translate(${x} ${y}) rotate(${angle})`} y="-5">{name}</text>)}</g>
        {[...markers.values()].flatMap(group => {
          const { y, confirmedX, newerX } = positionOf(group);
          return [{ rows: group.filter(tree => !tree.planted), x: confirmedX, status: 'confirmed' },
            { rows: group.filter(tree => tree.planted), x: newerX, status: 'newer' }].flatMap(({ rows, x, status }) => {
            const [tree] = rows;
            if (!tree) return [];
            const selectedIndex = rows.findIndex(row => row.id === selected);
            const shared = rows.length > 1;
            return <g key={tree.id} className="street-tree-marker" data-status={status} data-tree={tree.id} data-count={rows.length}
              data-selected={selectedIndex >= 0} transform={`translate(${x} ${y})`} onClick={() => onSelect(rows[(selectedIndex + 1) % rows.length].id)}>
              <title>{shared ? `${rows.length} street-tree records at this position` : `${commonTreeName(tree.species)} · ${Math.round(tree.feet)} ft`}</title>
              {tree.planted ? <path d={shared ? 'M0 -11L11 0 0 11 -11 0Z' : 'M0 -7L7 0 0 7 -7 0Z'} /> : <circle r={shared ? 9 : 4.6} />}
              {shared && <text className="street-tree-marker-count" textAnchor="middle" dominantBaseline="central">{rows.length}</text>}
              {selectedIndex >= 0 && <circle className="street-tree-selected" r={shared ? 14 : 10} />}
            </g>;
          });
        })}
        <g className="district-map-pin" transform={`translate(${layout.x} ${layout.y})`}>
          <circle r="10" className="district-pin-halo" />
          <path d="M0 0C-3 -4 -9 -10 -9 -15A9 9 0 1 1 9 -15C9 -10 3 -4 0 0Z" />
          <circle cy="-15" r="2.8" className="district-pin-center" />
        </g>
        <g className="street-tree-scale" transform="translate(24 401)" aria-hidden="true">
          <path d={`M0 -5V0H${layout.radius / 5}V-5`} /><text y="22">100 ft</text>
        </g>
      </svg>
      <span className="district-north" aria-hidden="true">N ↑</span>
    </div>
    <figcaption>
      <span><i className="tree-key tree-key-confirmed" aria-hidden="true" />Confirmed tree</span>
      {result.newer.length > 0 && <span><i className="tree-key tree-key-newer" aria-hidden="true" />Newer planting</span>}
      {[...markers.values()].some(group => group.length > 1) && <span>Numbered markers show shared positions</span>}
      <span><MapPin size={14} aria-hidden="true" />Searched address</span>
    </figcaption>
  </figure>;
}
