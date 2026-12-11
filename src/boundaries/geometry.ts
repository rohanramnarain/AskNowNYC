import type { BoundaryPoint, BoundaryRegion } from './types';

function inRing([lon, lat]: BoundaryPoint, ring: BoundaryPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > lat) !== (by > lat) && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function containsPoint(region: BoundaryRegion, point: BoundaryPoint) {
  return region.polygons.some(([outer, ...holes]) => Boolean(outer && inRing(point, outer) && !holes.some(hole => inRing(point, hole))));
}

export function nearBoundary(region: BoundaryRegion, [lon, lat]: BoundaryPoint) {
  const latitudeScale = 111_195;
  const longitudeScale = latitudeScale * Math.cos(lat * Math.PI / 180);
  const radius = 20;
  return region.polygons.some(polygon => polygon.some(ring => ring.slice(1).some(([east, north], index) => {
    const [west, south] = ring[index];
    const ax = (west - lon) * longitudeScale;
    const ay = (south - lat) * latitudeScale;
    const bx = (east - lon) * longitudeScale;
    const by = (north - lat) * latitudeScale;
    if (Math.min(ax, bx) > radius || Math.max(ax, bx) < -radius || Math.min(ay, by) > radius || Math.max(ay, by) < -radius) return false;
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const along = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    return (ax + along * dx) ** 2 + (ay + along * dy) ** 2 <= radius ** 2;
  })));
}
