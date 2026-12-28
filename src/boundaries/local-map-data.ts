import { readPublicAsset } from '../search/public-cache';
import { retryableSnapshot } from '../search/snapshot-assets';
import type { BoundarySnapshot } from './types';
import type { NeighborhoodSnapshot } from '../neighborhood/types';

export const loadLocalMapBoundaries = retryableSnapshot(() => readPublicAsset(
  `${import.meta.env.BASE_URL}boundaries/districts.json`, async response => {
    const data: BoundarySnapshot = await response.json();
    if (data.schema !== 1 || !data.layers?.some(layer => layer.id === 'community' && layer.regions.length === 59)) {
      throw new Error('Community district data unavailable');
    }
    return data;
  }));

export const loadNeighborhoodSnapshot = retryableSnapshot(() => readPublicAsset(
  `${import.meta.env.BASE_URL}neighborhood/slam-snapshot.json`, async response => {
    const data: NeighborhoodSnapshot = await response.json();
    if (data.schema !== 1 || !data.snapshotDate || !Array.isArray(data.districts) || !data.districts.length) {
      throw new Error('Neighborhood snapshot format is unsupported');
    }
    return data;
  }));
