type Point = [longitude: number, latitude: number];
type Polygons = Point[][][];

export const mapWidth = 660;
export const mapHeight = 440;
export const boundaryViewBox = `0 0 ${mapWidth} ${mapHeight}`;

type Shape = { polygons: Polygons };
type Bounds = { west: number; east: number; south: number; north: number };

function boundsOf(shapes: readonly Shape[], point?: Point) {
  const bounds: Bounds = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
  const add = ([longitude, latitude]: Point) => {
    bounds.west = Math.min(bounds.west, longitude);
    bounds.east = Math.max(bounds.east, longitude);
    bounds.south = Math.min(bounds.south, latitude);
    bounds.north = Math.max(bounds.north, latitude);
  };
  if (point) add(point);
  for (const shape of shapes) for (const polygon of shape.polygons) {
    for (const coordinate of polygon[0] ?? []) add(coordinate);
  }
  return bounds;
}

function ringArea(ring: readonly Point[]) {
  let area = 0;
  for (let index = 0; index < ring.length; index++) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area / 2);
}

export function boundaryLabelPoint(shape: Shape): Point | undefined {
  const polygon = shape.polygons.reduce<{ rings: Point[][]; area: number } | undefined>((best, rings) => {
    const area = ringArea(rings[0] ?? []);
    return !best || area > best.area ? { rings, area } : best;
  }, undefined);
  if (!polygon?.area) return;
  const { north, south } = boundsOf([{ polygons: [polygon.rings] }]);
  let anchor: Point | undefined;
  let room = 0;
  for (const interval of [.5, .4, .6]) {
    const latitude = south + (north - south) * interval;
    const crossings = polygon.rings.flatMap(ring => ring.flatMap((a, index) => {
      const b = ring[(index + 1) % ring.length];
      return (a[1] > latitude) === (b[1] > latitude) ? [] : [a[0] + (b[0] - a[0]) * (latitude - a[1]) / (b[1] - a[1])];
    })).sort((a, b) => a - b);
    for (let index = 0; index < crossings.length - 1; index += 2) {
      const west = crossings[index];
      const east = crossings[index + 1];
      if (east - west <= room) continue;
      room = east - west;
      anchor = [(east + west) / 2, latitude];
    }
  }
  return anchor;
}

export function boundaryProjection(context: readonly Shape[], selected?: Shape, point?: Point, minimumSelectedSpan = .043) {
  const bounds = boundsOf(selected ? [selected] : context, point);
  const longitude = (bounds.west + bounds.east) / 2;
  const latitude = (bounds.south + bounds.north) / 2;
  const longitudeFactor = Math.cos(latitude * Math.PI / 180);
  const minimumSpan = selected ? minimumSelectedSpan : .001;
  const width = Math.max(minimumSpan, (bounds.east - bounds.west) * longitudeFactor);
  const height = Math.max(minimumSpan, bounds.north - bounds.south);
  const scale = Math.min((mapWidth - 120) / width, (mapHeight - 108) / height);
  const project = ([lon, lat]: Point) => [mapWidth / 2 + (lon - longitude) * longitudeFactor * scale,
    mapHeight / 2 - (lat - latitude) * scale] as const;
  const path = ({ polygons }: Shape) => polygons.map(polygon => polygon.map(ring => {
    if (!ring.length) return '';
    const positions = ring.map(coordinate => project(coordinate).map(value => value.toFixed(1)).join(' '));
    return `M${positions.join('L')}Z`;
  }).join('')).join('');
  const contains = ([x, y]: readonly [number, number]) => x > 38 && x < mapWidth - 38 && y > 48 && y < mapHeight - 44;
  return { project, path, contains };
}

export function packedLinework(lines: number[][], project: ReturnType<typeof boundaryProjection>['project']) {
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
