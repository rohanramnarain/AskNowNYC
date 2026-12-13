import { useEffect, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import { loadFoodDirectory, lookupFood, type FoodResult } from './data';
import { parseFoodQuestion } from './query';

type Request = { id: number; question: string; address?: MapLocation; districtId?: string; asOf: number };
export type FoodRun = Request & (
  | { state: 'loading' | 'error' }
  | { state: 'detail'; message: string }
  | { state: 'ready'; result: FoodResult }
);

export function useFoodLookup() {
  const [run, setRun] = useState<FoodRun>();
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);

  function search(question: string, address?: MapLocation, districtId?: string, asOf = Date.now()) {
    const run = { id: ++sequence.current, question, address, districtId, asOf };
    const query = parseFoodQuestion(question, address, districtId, new Date(asOf));
    if (query.kind === 'detail') {
      setRun({ ...run, state: 'detail', message: query.message });
      return;
    }
    setRun({ ...run, state: 'loading' });
    void Promise.all([loadFoodDirectory(), loadLocalMapBoundaries()]).then(([directory, boundaries]) => {
      if (run.id === sequence.current) setRun({ ...run, state: 'ready', result: lookupFood(directory, boundaries, query.request) });
    }).catch(() => {
      if (run.id === sequence.current) setRun({ ...run, state: 'error' });
    });
  }

  return {
    run, search,
    clear() { sequence.current++; setRun(undefined); },
    retry() { if (run) search(run.question, run.address, run.districtId, run.asOf); },
  };
}
