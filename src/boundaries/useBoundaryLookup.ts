import { useEffect, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import type { BoundaryResult, BoundaryRun } from './types';

type WorkerReply = { id: number; result: BoundaryResult } | { id: number; error: string };
const workerError = 'District maps couldn’t start in this browser. Try again.';

export function useBoundaryLookup() {
  const [run, setRun] = useState<BoundaryRun>();
  const worker = useRef<Worker | undefined>(undefined);
  const sequence = useRef(0);
  const lastRequest = useRef<{ question: string; address?: MapLocation } | undefined>(undefined);

  useEffect(() => () => worker.current?.terminate(), []);

  function clear() {
    sequence.current++;
    lastRequest.current = undefined;
    setRun(undefined);
  }

  function search(question: string, address?: MapLocation) {
    lastRequest.current = { question, address };
    const id = ++sequence.current;
    setRun({ id, question, state: 'loading' });
    try {
      if (!worker.current) {
        const instance = new Worker(new URL('./boundaries.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-boundaries' });
        instance.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          if (sequence.current !== data.id) return;
          setRun(current => current?.id !== data.id ? current : 'result' in data
            ? { id: data.id, question: current.question, state: 'ready', result: data.result }
            : { id: data.id, question: current.question, state: 'error', message: data.error });
        };
        instance.onerror = () => {
          if (worker.current !== instance) return;
          instance.terminate();
          worker.current = undefined;
          setRun(current => current?.state === 'loading' ? { ...current, state: 'error', message: workerError } : current);
        };
        worker.current = instance;
      }
      worker.current.postMessage({ id, question, ...(address ? { address } : {}) });
    } catch {
      setRun(current => current?.id === id ? { id, question, state: 'error', message: workerError } : current);
    }
  }

  function retry() {
    const request = lastRequest.current;
    if (request) search(request.question, request.address);
  }

  return { run, search, clear, retry };
}
