import { searchRestaurantSnapshot, type RestaurantResult } from './data';
import type { RestaurantQuery } from './query';

export type RestaurantWorkerRequest = { id: number; query: RestaurantQuery };
export type RestaurantWorkerReply = { id: number; result: RestaurantResult } | { id: number; error: true };

self.onmessage = async ({ data: { id, query } }: MessageEvent<RestaurantWorkerRequest>) => {
  try {
    self.postMessage({ id, result: await searchRestaurantSnapshot(query) } satisfies RestaurantWorkerReply);
  } catch {
    self.postMessage({ id, error: true } satisfies RestaurantWorkerReply);
  }
};
