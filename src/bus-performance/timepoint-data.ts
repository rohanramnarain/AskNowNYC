import type { BoundaryPoint } from '../boundaries/types';
import type { TimepointDay, TimepointDirection, TimepointQuery, TimepointSelection, TimepointService, TimepointWindow } from './timepoint-query';

type StopRow = [id: string, name: string, latitude: string, longitude: string];
type SegmentRow = [direction: TimepointDirection, borough: string, service: TimepointService, order: string, first: number, next: number];
type Observation = [segment: number, day: string, hour: string, miles: string, minutes: string, mph: string, trips: string];
export type TimepointBlock = { stops: StopRow[]; segments: SegmentRow[]; rows: Record<string, Observation[]> };
type Endpoint = TimepointSelection['from'] & { point?: BoundaryPoint };
type TimepointChoice = Omit<TimepointSelection, 'from' | 'to'> & { from: Endpoint; to: Endpoint; boroughs: string[]; months: string[] };
type Candidate = TimepointChoice & { indices: Set<number> };
type TimepointSample = { month: string; meanMinutes?: number; trips?: number; bins?: number };
export type TimepointResult =
  | { kind: 'bus-timepoint-download' }
  | { kind: 'bus-timepoint-picker'; query: TimepointQuery; candidates: TimepointChoice[]; message: string }
  | { kind: 'bus-timepoint-result'; query: TimepointQuery; segment: TimepointChoice;
      samples: TimepointSample[]; comparable: boolean; conflicts: number }
  | { kind: 'bus-timepoint-unavailable'; message: string };

const weekdays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
const windows = { all: [0, 24], morning: [7, 10], midday: [10, 16], evening: [16, 19] } as const;

function validPoint(latitude: string, longitude: string): BoundaryPoint | undefined {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (lat >= 40.3 && lat <= 41.2 && lon >= -74.5 && lon <= -73.5) return [lon, lat];
}

function endpoint([id, name, latitude, longitude]: StopRow): Endpoint {
  return { id, label: name.trim() || `Stop ${id}`, point: validPoint(latitude, longitude) };
}

function describe(candidate: Candidate): TimepointChoice {
  const { route, direction, service, order, from, to, boroughs, months } = candidate;
  return { route, direction, service, order, from, to, boroughs, months };
}

function normalizeStop(value: string) {
  return value.toUpperCase()
    .replace(/\b(?:STREET|AVENUE|AVE|BOULEVARD|ROAD|PLACE|PARKWAY|DRIVE|EAST|WEST|NORTH|SOUTH)\b/g, word =>
      ({ STREET: 'ST', AVENUE: 'AV', AVE: 'AV', BOULEVARD: 'BLVD', ROAD: 'RD', PLACE: 'PL', PARKWAY: 'PKWY', DRIVE: 'DR',
        EAST: 'E', WEST: 'W', NORTH: 'N', SOUTH: 'S' }[word] ?? word))
    .replace(/\b(\d+)(?:ST|ND|RD|TH)\b/g, '$1')
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
}

function matchesStop(stop: Endpoint, input?: string) {
  if (!input) return true;
  const explicit = /^(?:stop\s+)?(\d{5,7})$/i.exec(input.trim());
  if (explicit) return stop.id === explicit[1];
  const terms = normalizeStop(input).split(' ').filter(Boolean);
  if (!terms.length) return false;
  const names = new Set(normalizeStop(stop.label).split(' '));
  return terms.every(term => names.has(term));
}

function collectCandidates(route: string, block: TimepointBlock, query: TimepointQuery) {
  const groups = new Map<string, Candidate>();
  const monthsByIndex = new Map<number, string[]>();
  for (const month of query.months) {
    for (const index of new Set((block.rows[month] ?? []).map(row => row[0]))) {
      const months = monthsByIndex.get(index);
      if (months) months.push(month);
      else monthsByIndex.set(index, [month]);
    }
  }
  for (const [index, [direction, borough, service, order, first, next]] of block.segments.entries()) {
    const months = monthsByIndex.get(index);
    if (!months || query.direction && query.direction !== direction || query.service && query.service !== service) continue;
    const from = endpoint(block.stops[first]);
    const to = endpoint(block.stops[next]);
    const key = `${direction}/${service}/${order}/${from.id}/${to.id}`;
    const prior = groups.get(key);
    if (prior) {
      prior.indices.add(index);
      if (!prior.boroughs.includes(borough)) prior.boroughs.push(borough);
      for (const month of months) if (!prior.months.includes(month)) prior.months.push(month);
      continue;
    }
    groups.set(key, { route, direction, service, order, from, to, boroughs: [borough], months: [...months], indices: new Set([index]) });
  }
  return [...groups.values()];
}

function includesTime(day: string, hour: number, selectedDay: TimepointDay, selectedWindow: TimepointWindow) {
  const [start, end] = typeof selectedWindow === 'number' ? [selectedWindow, selectedWindow + 1] : windows[selectedWindow];
  if (hour < start || hour >= end) return false;
  if (selectedDay === 'all') return true;
  if (selectedDay === 'weekdays') return weekdays.has(day);
  if (selectedDay === 'weekends') return day === 'Saturday' || day === 'Sunday';
  return day === selectedDay;
}

type UsableBin = { minutes: number; miles: number; trips: number; from: Endpoint; to: Endpoint };
function collectBins(block: TimepointBlock, month: string, candidate: Candidate, query: TimepointQuery) {
  const bins = new Map<string, UsableBin | null>();
  for (const [index, day, hour, milesText, minutesText, speedText, tripsText] of block.rows[month] ?? []) {
    if (!candidate.indices.has(index) || !includesTime(day, Number(hour), query.day, query.window)) continue;
    const miles = Number(milesText);
    const minutes = Number(minutesText);
    const trips = Number(tripsText);
    const speed = Number(speedText);
    if (![miles, minutes, trips, speed].every(value => Number.isFinite(value) && value > 0)) continue;
    const [, , , , first, next] = block.segments[index];
    const from = endpoint(block.stops[first]);
    const to = endpoint(block.stops[next]);
    if (!from.point || !to.point) continue;
    const key = `${day}/${hour}`;
    bins.set(key, bins.has(key) ? null : { miles, minutes, trips, from, to });
  }
  return bins;
}

function sameStretch(bins: UsableBin[]) {
  const first = bins[0];
  if (!first) return false;
  const near = (left?: BoundaryPoint, right?: BoundaryPoint) => left && right
    && Math.abs(left[0] - right[0]) <= 0.0002 && Math.abs(left[1] - right[1]) <= 0.0002;
  return bins.every(bin => Math.abs(bin.miles - first.miles) <= 0.000001
    && near(bin.from.point, first.from.point) && near(bin.to.point, first.to.point));
}

function summarize(month: string, bins: UsableBin[]): TimepointSample {
  if (!sameStretch(bins)) return { month };
  const trips = bins.reduce((total, bin) => total + bin.trips, 0);
  return { month, trips, bins: bins.length,
    meanMinutes: bins.reduce((total, bin) => total + bin.minutes * bin.trips, 0) / trips };
}

function availableBins(bins: Map<string, UsableBin | null>) {
  return [...bins.values()].filter(bin => bin !== null);
}

export function compareTimepoints(query: TimepointQuery, blocks: Record<string, TimepointBlock>): TimepointResult {
  const choices = Object.entries(blocks).flatMap(([route, block]) => collectCandidates(route, block, query));
  if (!choices.length) return { kind: 'bus-timepoint-unavailable', message: `There are no published ${query.route} timepoints for those dates, service, or direction.` };
  const filtered = choices.filter(candidate => (!query.order || candidate.order === query.order)
    && (matchesStop(candidate.from, query.from) && matchesStop(candidate.to, query.to)
      || query.eitherDirection && matchesStop(candidate.to, query.from) && matchesStop(candidate.from, query.to)));
  if (filtered.length !== 1 || !query.from || !query.to) {
    const message = !filtered.length ? 'I couldn’t match those endpoints to a published timepoint pair. Choose a measured stretch below.'
      : query.from && query.to ? 'More than one published segment matches. Choose the measured stretch you meant.'
      : 'Choose the two MTA timing stops you want to compare.';
    return { kind: 'bus-timepoint-picker', query, message, candidates: (filtered.length ? filtered : choices).map(describe) };
  }

  const chosen = filtered[0];
  const groups = query.months.map(month => collectBins(blocks[chosen.route], month, chosen, query));
  const conflicts = groups.reduce((sum, group) => sum + [...group.values()].filter(bin => bin === null).length, 0);
  const remaining = groups.map(availableBins);
  const [before, after] = groups;
  const shared: [UsableBin[], UsableBin[]] = [[], []];
  if (after) {
    for (const [key, first] of before) {
      const last = after.get(key);
      if (first && last) {
        shared[0].push(first);
        shared[1].push(last);
      }
    }
  }
  const comparable = !!after && sameStretch([...shared[0], ...shared[1]]);
  const relevant = comparable ? shared : remaining;
  const samples = query.months.map((month, index) => summarize(month, relevant[index]));
  const segment = describe(chosen);
  const nearest = relevant.at(-1)?.[0] ?? relevant[0]?.[0];
  if (nearest) {
    segment.from = nearest.from;
    segment.to = nearest.to;
  }
  return { kind: 'bus-timepoint-result', query, segment, samples, comparable, conflicts };
}
