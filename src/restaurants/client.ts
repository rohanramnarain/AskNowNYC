import type { RestaurantQuery } from './query';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { RestaurantResult } from './data';
import type { RestaurantWorkerRequest } from './restaurants.worker';

const lookup = createSnapshotWorkerClient<RestaurantWorkerRequest, RestaurantResult>(
  () => new Worker(new URL('./restaurants.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-restaurants' }),
  'The restaurant inspection snapshot couldn’t load.',
  'restaurants',
);

export function searchRestaurants(query: RestaurantQuery) {
  return lookup({ query });
}
