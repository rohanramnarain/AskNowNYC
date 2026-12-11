export type GeoPoint = [latitude: number, longitude: number];

export interface StreetSnapshot {
  schema: 1;
  sourceUrl: string;
  sourceDate?: string;
  streets: { name: string; points: GeoPoint[] }[];
}

export const mapViewport = { width: 560, height: 400 } as const;

type PlotPoint = { x: number; y: number };
type Segment = { start: PlotPoint; end: PlotPoint };
type Bounds = { left: number; top: number; right: number; bottom: number };
type StreetLabel = PlotPoint & { name: string; angle: number };
type LabelCandidate = StreetLabel & { key: string; bounds: Bounds; addressStreet: boolean; score: number };

const mapCenter = { x: mapViewport.width / 2, y: mapViewport.height / 2 };
const radiusPixels = Math.min(mapViewport.width, mapViewport.height) * .39;
const metersPerDegree = Math.PI * 6_371_000 / 180;
const streetSuffixes: Record<string, string> = {
  avenue: 'Ave', boulevard: 'Blvd', court: 'Ct', drive: 'Dr', lane: 'Ln',
  parkway: 'Pkwy', place: 'Pl', road: 'Rd', square: 'Sq', street: 'St', terrace: 'Ter', way: 'Way',
};

function streetName(raw: string) {
  const name = raw.trim().replace(/\s+/g, ' ');
  const formatted = name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()) : name;
  return formatted.replace(/\b([a-z]+)$/i, suffix => {
    const key = suffix.toLowerCase();
    return Object.hasOwn(streetSuffixes, key) ? streetSuffixes[key] : suffix;
  });
}

function streetKey(name: string) {
  return streetName(name).toLowerCase()
    .replace(/\b(east|west|north|south)\b/g, direction => direction[0])
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1').replace(/\./g, '');
}

function clipSegment(start: PlotPoint, end: PlotPoint): Segment | undefined {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return;
  const stepX = end.x - start.x;
  const stepY = end.y - start.y;
  if (stepX === 0 && stepY === 0) return;

  let enter = 0;
  let exit = 1;
  for (const [position, step, limit] of [[start.x, stepX, mapViewport.width], [start.y, stepY, mapViewport.height]]) {
    if (step === 0) {
      if (position < 0 || position > limit) return;
      continue;
    }
    const intersections = [-position / step, (limit - position) / step];
    enter = Math.max(enter, Math.min(...intersections));
    exit = Math.min(exit, Math.max(...intersections));
    if (enter >= exit) return;
  }

  return {
    start: { x: start.x + stepX * enter, y: start.y + stepY * enter },
    end: { x: start.x + stepX * exit, y: start.y + stepY * exit },
  };
}

function formatPoint(point: PlotPoint) {
  return `${Math.round(point.x * 10) / 10} ${Math.round(point.y * 10) / 10}`;
}

function overlaps(a: Bounds, b: Bounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function labelPositions(name: string, key: string, addressStreet: boolean, { start, end }: Segment): LabelCandidate[] {
  const stepX = end.x - start.x;
  const stepY = end.y - start.y;
  const length = Math.hypot(stepX, stepY);
  const halfWidth = name.length * 3.45 + 6;
  const halfHeight = 9;
  // NYC centerlines split a continuous street at intersections. Let the text
  // span a short block when that block still gives a reliable direction.
  if (length < Math.max(19, halfWidth * .7)) return [];

  const cosine = Math.abs(stepX / length);
  const sine = Math.abs(stepY / length);
  const boundX = halfWidth * cosine + halfHeight * sine;
  const boundY = halfWidth * sine + halfHeight * cosine;
  const lineAngle = Math.atan2(stepY, stepX) * 180 / Math.PI;
  const angle = lineAngle > 90 ? lineAngle - 180 : lineAngle < -90 ? lineAngle + 180 : lineAngle;
  const room = Math.max(0, .5 - halfWidth / length);
  const candidates: LabelCandidate[] = [];
  for (const step of room ? [0, -room, room] : [0]) {
    const fraction = .5 + step;
    const x = start.x + stepX * fraction;
    const y = start.y + stepY * fraction;
    const bounds = { left: x - boundX, right: x + boundX, top: y - boundY, bottom: y + boundY };
    if (bounds.left < 10 || bounds.top < 10 || bounds.right > mapViewport.width - 10 || bounds.bottom > mapViewport.height - 10) continue;
    const fromCenter = Math.hypot(x - mapCenter.x, y - mapCenter.y);
    const score = Math.min(length, 220) - .6 * fromCenter - 25 * Math.abs(step);
    candidates.push({ name, key, x, y, angle, bounds, addressStreet, score });
  }
  return candidates;
}

export function createStreetMap(streets: StreetSnapshot['streets'], center: GeoPoint, radiusMeters: number, displayAddress: string) {
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) throw new RangeError('Street map radius must be positive');
  const [latitude, longitude] = center;
  const pixelsPerMeter = radiusPixels / radiusMeters;
  const northScale = metersPerDegree * pixelsPerMeter;
  const eastScale = northScale * Math.cos(latitude * Math.PI / 180);
  const project = ([pointLatitude, pointLongitude]: GeoPoint): PlotPoint => ({
    x: mapCenter.x + (pointLongitude - longitude) * eastScale,
    y: mapCenter.y - (pointLatitude - latitude) * northScale,
  });
  const addressStreet = streetKey(displayAddress.split(',')[0].replace(/^\s*\d+[a-z-\d]*\s+/i, ''));
  const paths: { id: string; d: string }[] = [];
  const candidates: LabelCandidate[] = [];

  for (const [index, street] of streets.entries()) {
    const name = streetName(street.name);
    const key = streetKey(name);
    const commands: string[] = [];
    let previousPoint: PlotPoint | undefined;
    let previousEnd = '';
    for (const point of street.points) {
      const currentPoint = project(point);
      const visible = previousPoint && clipSegment(previousPoint, currentPoint);
      previousPoint = currentPoint;
      if (!visible) continue;

      const start = formatPoint(visible.start);
      const end = formatPoint(visible.end);
      if (start === end) continue;
      if (start !== previousEnd) commands.push(`M${start}`);
      commands.push(`L${end}`);
      previousEnd = end;
      if (name) candidates.push(...labelPositions(name, key, key === addressStreet, visible));
    }
    if (commands.length) paths.push({ id: String(index), d: commands.join('') });
  }

  const labels: StreetLabel[] = [];
  const usedStreets = new Set<string>();
  const occupied = [
    { left: mapCenter.x - 15, top: mapCenter.y - 17, right: mapCenter.x + 15, bottom: mapCenter.y + 17 },
    { left: mapViewport.width - 44, top: 0, right: mapViewport.width, bottom: 44 },
  ];
  candidates.sort((a, b) => Number(b.addressStreet) - Number(a.addressStreet) || b.score - a.score);
  for (const { name, key, x, y, angle, bounds } of candidates) {
    if (usedStreets.has(key) || occupied.some(area => overlaps(area, bounds))) continue;
    labels.push({ name, x, y, angle });
    usedStreets.add(key);
    occupied.push(bounds);
    if (labels.length === 10) break;
  }

  return { paths, labels, radiusPixels, project };
}
