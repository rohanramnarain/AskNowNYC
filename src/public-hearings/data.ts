import type { BoundaryPoint } from '../boundaries/types';
import { distanceMiles } from '../boundaries/geometry';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { cityRecordNotice, isNoticeId, type HearingBorough, type HearingQuery } from './query';
import snapshotUrl from './city-record-snapshot.json.gz?url';

export const hearingsRadius = 0.5;

export type HearingVenue = { address: string; borough: HearingBorough; point?: BoundaryPoint };
export type HearingSession = { at: string; end?: string; format?: 'remote' | 'hybrid' | 'in-person'; venue?: HearingVenue };
export type HearingNotice = {
  id: string; title: string; agency: string; published: [string, string]; sessions: HearingSession[];
  boroughs?: HearingBorough[];
  status?: 'corrected' | 'cancelled' | 'superseded' | 'date-conflict'; replacementId?: string;
};
export type HearingsSnapshot = {
  schema: 1; snapshotDate: string; firstDate: string; lastDate: string; notices: HearingNotice[];
};
export type HearingMatch = { key: string; notice: HearingNotice; session: HearingSession; distance?: number };
export type HearingsResult = {
  kind: 'public-hearings'; request: HearingQuery; matches: HearingMatch[]; unverifiedDates: HearingNotice[];
  cancellations: HearingMatch[];
  snapshotDate: string; firstDate: string; lastDate: string; total: number;
};

const loadSnapshot = retryableSnapshot(async () => {
  const snapshot: HearingsSnapshot = await readSnapshotJSON(snapshotUrl);
  if (snapshot.schema !== 1 || !Array.isArray(snapshot.notices)
    || snapshot.notices.some(notice => !isNoticeId(notice.id) || !Array.isArray(notice.sessions))) {
    throw new Error('Invalid City Record snapshot.');
  }
  return snapshot;
});

export function lookupHearings({ notices, snapshotDate, firstDate, lastDate }: HearingsSnapshot, request: HearingQuery): HearingsResult {
  const { scope, date } = request;
  const eligible = notices.filter(notice => notice.status !== 'superseded'
    && (notice.status !== 'cancelled' || date < snapshotDate)
    && (!('noticeId' in scope) || notice.id === scope.noticeId));
  const dated = eligible.flatMap(notice => notice.sessions.flatMap((session, index): HearingMatch[] => {
    if (date < firstDate || date > lastDate || !session.at.startsWith(`${date}T`)) return [];
    const distance = 'location' in scope && session.venue?.point
      ? distanceMiles(scope.location.point, session.venue.point) : undefined;
    if ('location' in scope && (distance === undefined || distance > hearingsRadius)) return [];
    if ('borough' in scope && session.venue?.borough !== scope.borough && !notice.boroughs?.includes(scope.borough)) return [];
    return [{ key: `${notice.id}:${index}`, notice, session, distance }];
  })).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0)
    || a.session.at.localeCompare(b.session.at) || a.notice.id.localeCompare(b.notice.id));
  // These notices did not establish a hearing date. Their publication dates only select the separate source list.
  const unverifiedDates = 'citywide' in scope && firstDate <= date && date <= lastDate
    ? eligible.filter(notice => !notice.sessions.length && notice.published[0] <= date && date <= notice.published[1])
    : [];
  const matches = dated.filter(({ notice }) => notice.status !== 'cancelled');
  const cancellations = dated.filter(({ notice }) => notice.status === 'cancelled');
  return { kind: 'public-hearings', request, matches: matches.slice(0, 20), cancellations, total: matches.length,
    unverifiedDates, snapshotDate, firstDate, lastDate };
}

export async function searchPublicHearings(request: HearingQuery) {
  return lookupHearings(await loadSnapshot(), request);
}

export const hearingSource = (notice: HearingNotice) => ({ label: 'Official City Record notice', url: cityRecordNotice(notice.id) });
