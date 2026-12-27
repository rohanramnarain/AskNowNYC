import { searchBusTimepoints } from './timepoint-client';
import type { TimepointResult } from './timepoint-data';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { busFirstMonth, busLatestMonth, hasPublishedRoute, type BusQuery, type BusService } from './query';

type MonthlyQuery = Extract<BusQuery, { kind: 'monthly' }>;
type CorridorQuery = Extract<BusQuery, { kind: 'corridor' }>;
type Row = [routeId: string, borough: string, service: BusService, day: '1' | '2', peak: 'Peak' | 'Off-Peak',
  miles: string, hours: string, speed: string];
export type MonthlySnapshot = { version: 1; months: Record<string, Row[]> };
type TripStats = [trips: number, observedDays: number, median: number, p10: number, p90: number];
type CorridorSnapshot = { version: 1; groups: Record<string, [TripStats, TripStats]>; geometry: BoundaryPoint[] };
type ServiceSpeed = { service: BusService; boroughs: string[]; samples: { month: string; mph?: number }[] };
export type BusResult = { kind: 'bus-monthly'; query: MonthlyQuery; series: ServiceSpeed[] }
  | { kind: 'bus-corridor'; query: CorridorQuery; stats: [TripStats, TripStats]; geometry: BoundaryPoint[] }
  | { kind: 'unsupported'; message: string; corridor?: true }
  | TimepointResult;

export const serviceLabels: Record<BusService, string> = {
  'LCL/LTD': 'Local / Limited', SBS: 'Select Bus Service', EXP: 'Express',
};
export const windowLabels = { morning: '7–10 a.m.', midday: '10 a.m.–4 p.m.', evening: '4–7 p.m.' } as const;
export const directionLabels = ['Toward Downtown', 'Away from Downtown'] as const;

function snapshot<T extends { version: number }>(filename: string) {
  return retryableSnapshot(async () => {
    const value = await readSnapshotJSON(`${import.meta.env.BASE_URL}bus-performance/${filename}`) as T;
    if (value.version !== 1) throw new Error('Unexpected bus snapshot version');
    return value;
  }, { keepInTab: true }); // Unversioned monthly file and private audit stay in this tab.
}

const loadMonthly = snapshot<MonthlySnapshot>('monthly-v1.json.gz');
const loadCorridor = snapshot<CorridorSnapshot>('b41-audit-v1.json');

export function compareMonthlyBusSpeeds(snapshot: MonthlySnapshot, query: MonthlyQuery): BusResult {
  const { months, route, service, day, peak } = query;
  if (!hasPublishedRoute(route)) return { kind: 'unsupported', message: `The snapshot has no route ID matching ${route}. Check the route ID in MTA Bus Time.` };
  if (months.some(month => !snapshot.months[month])) {
    return { kind: 'unsupported', message: `The route-speed snapshot covers ${busFirstMonth} through ${busLatestMonth}. One or more requested months are outside that window.` };
  }

  const rowsByMonth = months.map(month => snapshot.months[month].filter(
    ([id, , group, dayType, time]) => id.replace(/\+$/, '') === route && (!service || group === service)
      && dayType === day && (peak === 'all' || time === peak)));
  const services = new Set(rowsByMonth.flat().map(row => row[2]));
  const series = [...services].map(group => {
    const boroughs = [...new Set(rowsByMonth.flat().filter(row => row[2] === group).map(row => row[1]))];
    const samples = rowsByMonth.map((rows, index) => {
      const matching = rows.filter(row => row[2] === group);
      if (!matching.length) return { month: months[index] };
      const mileage = matching.reduce((total, row) => total + Number(row[5]), 0);
      const hours = matching.reduce((total, row) => total + Number(row[6]), 0);
      return { month: months[index], mph: mileage / hours };
    });
    return { service: group, boroughs, samples };
  });
  if (!series.length) {
    return { kind: 'unsupported', message: `No matching ${route} rows for those months, days, hours, and service. Try another month or service group.` };
  }
  return { kind: 'bus-monthly', query, series };
}

export async function searchBusPerformance(query: BusQuery): Promise<BusResult> {
  if (query.kind === 'monthly') return compareMonthlyBusSpeeds(await loadMonthly(), query);
  if (query.kind === 'timepoints') return searchBusTimepoints(query);
  if (import.meta.env.MODE !== 'bus-audit') {
    return { kind: 'unsupported', corridor: true, message: 'For trip times on this stretch, open the B41 Busway Explorer. AskNowNYC has whole-route monthly speeds.' };
  }
  const snapshot = await loadCorridor();
  const stats = snapshot.groups[`${query.direction}:${query.period}`];
  if (!stats?.every(([trips]) => trips >= 30)) return { kind: 'unsupported', corridor: true, message: 'Too few matching B41 trips to make a comparison for that window.' };
  return { kind: 'bus-corridor', query, stats, geometry: snapshot.geometry };
}

export function shareBusComparison(query: MonthlyQuery | CorridorQuery) {
  if (query.kind === 'corridor') {
    return `Compare B41 Flatbush busway trip times, ${directionLabels[query.direction].toLowerCase()}, ${query.period === 'evening' ? 'evening rush' : query.period}.`;
  }
  const time = query.peak === 'all' ? '' : ` ${query.peak.toLowerCase()}`;
  const day = query.day === '1' ? 'weekday' : 'weekend';
  const service = query.service ? ` ${query.service === 'LCL/LTD' ? 'local' : query.service}` : '';
  return `Show ${day}${time} bus speeds for ${query.route}${service} in ${query.months.join(' and ')}.`;
}
