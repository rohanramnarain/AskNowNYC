import { searchBuildingRecords, type BuildingRecordsRequest, type BuildingRecordsResult } from './data';

export type BuildingRequest = { id: number; request: BuildingRecordsRequest };
export type BuildingReply = { id: number; result: BuildingRecordsResult } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<BuildingRequest>) => {
  try {
    const result = await searchBuildingRecords(data.request);
    self.postMessage({ id: data.id, result } satisfies BuildingReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies BuildingReply);
  }
};
