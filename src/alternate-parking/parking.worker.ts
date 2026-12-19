import { searchParkingSnapshot, type ParkingResult } from './data';
import type { ParkingQuery } from './query';

export type ParkingWorkerRequest = { id: number; query: ParkingQuery };
type Reply = { id: number; result: ParkingResult } | { id: number; error: true };

self.onmessage = async ({ data: { id, query } }: MessageEvent<ParkingWorkerRequest>) => {
  try {
    self.postMessage({ id, result: await searchParkingSnapshot(query) } satisfies Reply);
  } catch {
    self.postMessage({ id, error: true } satisfies Reply);
  }
};
