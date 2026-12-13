import type { MapLocation } from '../addresses/types';
import { loadStreetTrees, lookupStreetTrees, type StreetTreeResult } from './data';

export type TreeRequest = { id: number; location: MapLocation };
export type TreeReply = { id: number; result: StreetTreeResult } | { id: number; error: true };

self.onmessage = async ({ data }: MessageEvent<TreeRequest>) => {
  try {
    const result = lookupStreetTrees(data.location, await loadStreetTrees());
    self.postMessage({ id: data.id, result } satisfies TreeReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies TreeReply);
  }
};
