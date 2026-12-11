import { describe, expect, it } from 'vitest';
import { createStreetMap, mapViewport, type GeoPoint } from './street-map-layout';

const center: GeoPoint = [40.72, -74.01];
const metersPerDegree = Math.PI * 6_371_000 / 180;
const metersPerLongitude = metersPerDegree * Math.cos(center[0] * Math.PI / 180);

function offset(east: number, north: number): GeoPoint {
  return [center[0] + north / metersPerDegree, center[1] + east / metersPerLongitude];
}

describe('local street map layout', () => {
  it('projects the radius uniformly and puts north above the searched address', () => {
    const map = createStreetMap([], center, 300, '379 Greenwich Street, Manhattan');
    const midpoint = { x: mapViewport.width / 2, y: mapViewport.height / 2 };
    expect(map.project(center)).toEqual(midpoint);
    expect(map.project(offset(300, 0)).x).toBeCloseTo(midpoint.x + map.radiusPixels);
    expect(map.project(offset(0, 300)).y).toBeCloseTo(midpoint.y - map.radiusPixels);
  });

  it('clips crossing lines to the viewport and drops fully hidden segments', () => {
    const map = createStreetMap([
      { name: 'Greenwich Street', points: [offset(-2_000, 0), center, offset(2_000, 0)] },
      { name: 'Remote Road', points: [offset(-2_000, 2_000), offset(2_000, 2_000)] },
    ], center, 300, '379 Greenwich Street, Manhattan');
    expect(map.paths).toEqual([{ id: '0', d: 'M0 200L280 200L560 200' }]);
    expect(map.labels[0]?.name).toBe('Greenwich St');
  });

  it('prefers the searched street, deduplicates its segments, and skips colliding labels', () => {
    const map = createStreetMap([
      { name: 'NORTH MOORE ST', points: [offset(-220, 62), offset(220, 62)] },
      { name: 'GREENWICH ST', points: [offset(-220, 65), offset(220, 65)] },
      { name: 'Greenwich Street', points: [offset(-180, 69), offset(180, 69)] },
      { name: 'FRANKLIN ST', points: [offset(220, -85), offset(-220, -85)] },
    ], center, 300, '379 Greenwich Street, Manhattan');
    expect(map.labels.map(({ name }) => name)).toEqual(['Greenwich St', 'Franklin St']);
    expect(map.labels.every(({ angle }) => Math.abs(angle) <= 90)).toBe(true);
  });

  it('labels the searched street when the centerline splits it into short blocks', () => {
    const map = createStreetMap([
      { name: 'Greenwich St', points: [offset(0, 75), offset(0, 144)] },
      { name: 'Greenwich St', points: [offset(0, 144), offset(0, 213)] },
      { name: 'Franklin Street', points: [offset(-200, -90), offset(200, -90)] },
    ], center, 300, '375 Greenwich Street, Manhattan');
    expect(map.labels[0]).toMatchObject({ name: 'Greenwich St', angle: -90 });
    expect(map.labels.map(({ name }) => name)).toEqual(['Greenwich St', 'Franklin St']);
  });

  it('continues linework through unnamed segments and caps labels at ten', () => {
    const heights = [-345, -300, -255, -210, -165, -120, -75, 75, 120, 165, 210, 255, 300, 345];
    const streets = heights.map((north, index) => ({ name: `Street ${index + 1}`, points: [offset(-460, north), offset(460, north)] }));
    const map = createStreetMap([...streets, { name: '', points: [offset(-275, -200), offset(-275, 200)] }], center, 300, '100 Main St, Manhattan');
    expect(map.paths).toHaveLength(streets.length + 1);
    expect(map.labels).toHaveLength(10);
    expect(map.labels.every(({ name }) => name.length > 0)).toBe(true);
  });
});
