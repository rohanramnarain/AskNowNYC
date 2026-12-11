import { useEffect, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import type { NeighborhoodRequestFilters, NeighborhoodResult, NeighborhoodRun } from './types';

type LookupReply = { id: number; result: NeighborhoodResult } | { id: number; error: string };

export function useNeighborhoodLookup() {
  const [run, setRun] = useState<NeighborhoodRun>();
  const worker = useRef<Worker | undefined>(undefined);
  const sequence = useRef(0);
  const lastRequest = useRef<{ question: string; address?: MapLocation; filters?: NeighborhoodRequestFilters } | undefined>(undefined);

  useEffect(() => () => worker.current?.terminate(), []);

  function clear() {
    sequence.current++;
    lastRequest.current = undefined;
    setRun(undefined);
  }

  function search(question: string, address?: MapLocation, filters?: NeighborhoodRequestFilters) {
    lastRequest.current = { question, address, filters };
    const id = ++sequence.current;
    setRun({ id, question, state: 'loading' });
    const fail = () => setRun(current => current?.id === id
      ? { id, question, state: 'error', message: 'Neighborhood search couldn’t start in this browser. Try again.' } : current);
    try {
      if (!worker.current) {
        const instance = new Worker(new URL('./neighborhood.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-neighborhood' });
        instance.onmessage = ({ data }: MessageEvent<LookupReply>) => {
          if (sequence.current !== data.id) return;
          setRun(current => current?.id !== data.id ? current : 'result' in data
            ? { id: data.id, question: current.question, state: 'ready', result: data.result }
            : { id: data.id, question: current.question, state: 'error', message: data.error });
        };
        instance.onerror = () => {
          instance.terminate();
          if (worker.current !== instance) return;
          worker.current = undefined;
          setRun(current => current?.state === 'loading'
            ? { ...current, state: 'error', message: 'Neighborhood search couldn’t start in this browser. Try again.' } : current);
        };
        worker.current = instance;
      }
      worker.current.postMessage({ id, question, ...(address ? { address } : {}), ...(filters ? { filters } : {}) });
    } catch {
      fail();
    }
  }

  function retry() {
    const request = lastRequest.current;
    if (request) search(request.question, request.address, request.filters);
  }

  return { run, search, clear, retry };
}
