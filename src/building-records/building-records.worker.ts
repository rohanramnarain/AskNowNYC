import { searchBuildingRecords, type BuildingRecordsRequest, type BuildingRecordsResult } from './data';
import { searchRentStabilization, type RentStabilizationResult } from './rent-stabilization';
import { searchPermitHistory, type PermitHistory, type PermitRequest } from './permit-history';
import { replayPermit, type PermitReplay, type ReplayRequest } from './permit-replay';

export type BuildingRequest = { id: number; request: BuildingRecordsRequest | PermitRequest | ReplayRequest };
export type BuildingLookupResult = BuildingRecordsResult | RentStabilizationResult | PermitHistory | PermitReplay;
export type BuildingReply = { id: number; result: BuildingLookupResult } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<BuildingRequest>) => {
  try {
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
