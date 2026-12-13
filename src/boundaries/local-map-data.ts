import type { BoundarySnapshot } from './types';

let snapshot: Promise<BoundarySnapshot> | undefined;

async function readBoundaries() {
  const response = await fetch(`${import.meta.env.BASE_URL}boundaries/districts.json`, { redirect: 'error' });
  if (!response.ok) throw new Error('Could not load NYC boundaries');
  const data: BoundarySnapshot = await response.json();
  if (data.schema !== 1 || !data.layers.some(layer => layer.id === 'community' && layer.regions.length === 59)) {
    throw new Error('Community district data unavailable');
  }
  return data;
}

export function loadLocalMapBoundaries() {
  return snapshot ??= readBoundaries().catch(error => { snapshot = undefined; throw error; });
}
