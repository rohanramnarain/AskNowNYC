import { hpdLabels, searchBuildingRecords, type BuildingRecordsRequest, type BuildingRecordsResult } from './data';
import { searchRentStabilization, type RentStabilizationResult } from './rent-stabilization';
import { permitLabels, searchPermitHistory, type PermitHistory, type PermitRequest } from './permit-history';
import { replayPermit, type PermitReplay, type ReplayRequest } from './permit-replay';
import { compareWatchedBuilding, type WatchComparison } from './watch-changes';
import type { FollowedBuilding } from './watchlist';

type LabelRequest = { lookup: 'watch-labels'; dob: string[]; hpd: Map<string, number> };
type WatchRequest = { lookup: 'watch-changes'; saved: FollowedBuilding };
export type BuildingRequest = { id: number; request: BuildingRecordsRequest | PermitRequest | ReplayRequest | LabelRequest | WatchRequest };
export type BuildingLookupResult = BuildingRecordsResult | RentStabilizationResult | PermitHistory | PermitReplay;
export type BuildingResponse = BuildingLookupResult | { kind: 'labels'; labels: Map<string, string> }
  | { kind: 'watch-comparison'; comparison: WatchComparison };
export type BuildingReply = { id: number; result: BuildingResponse } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<BuildingRequest>) => {
  try {
    if (data.request.lookup === 'watch-changes') {
      const comparison = await compareWatchedBuilding(data.request.saved);
      self.postMessage({ id: data.id, result: { kind: 'watch-comparison', comparison } } satisfies BuildingReply);
      return;
    }
    if (data.request.lookup === 'watch-labels') {
      const sources = await Promise.allSettled([permitLabels(data.request.dob), hpdLabels(data.request.hpd)]);
      const labels = new Map(sources.flatMap(source => source.status === 'fulfilled' ? [...source.value] : []));
      self.postMessage({ id: data.id, result: { kind: 'labels', labels } } satisfies BuildingReply);
      return;
    }
    const result = data.request.lookup === 'shared-permit' ? await replayPermit(data.request.record)
      : data.request.lookup === 'permits' ? await searchPermitHistory(data.request)
      : data.request.lookup === 'rent-stabilization'
      ? await searchRentStabilization(data.request.address)
      : await searchBuildingRecords(data.request);
    self.postMessage({ id: data.id, result } satisfies BuildingReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies BuildingReply);
  }
};
