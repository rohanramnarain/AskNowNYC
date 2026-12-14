import { useEffect, useState } from 'react';
import { loadLocalMapBoundaries } from './local-map-data';
import type { BoundarySnapshot } from './types';

export function useLocalMapSnapshot(enabled = true) {
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void loadLocalMapBoundaries().then(data => {
      if (active) setBoundaries(data);
    }, () => {
      if (active) setBoundaries(null);
    });
    return () => { active = false; };
  }, [enabled, attempt]);
  return { boundaries, retry: () => {
    setBoundaries(undefined);
    setAttempt(current => current + 1);
  } };
}
