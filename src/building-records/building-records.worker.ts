import { searchBuildingRecords, type BuildingRecordsRequest, type BuildingRecordsResult } from './data';
import { searchRentStabilization, type RentStabilizationResult } from './rent-stabilization';

export type BuildingRequest = { id: number; request: BuildingRecordsRequest };
export type BuildingLookupResult = BuildingRecordsResult | RentStabilizationResult;
export type BuildingReply = { id: number; result: BuildingLookupResult } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<BuildingRequest>) => {
  try {
    const result = data.request.lookup === 'rent-stabilization'
      ? await searchRentStabilization(data.request.address)
      : await searchBuildingRecords(data.request);
    self.postMessage({ id: data.id, result } satisfies BuildingReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies BuildingReply);
  }
};
