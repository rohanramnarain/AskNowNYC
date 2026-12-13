import type { MapLocation } from '../addresses/types';
import { searchStormwater, type StormwaterResult } from './data';

export type StormwaterRequest = { id: number; location: MapLocation };
export type StormwaterReply = { id: number; result: StormwaterResult } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<StormwaterRequest>) => {
  try {
    const result = await searchStormwater(data.location);
    self.postMessage({ id: data.id, result } satisfies StormwaterReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies StormwaterReply);
  }
};
