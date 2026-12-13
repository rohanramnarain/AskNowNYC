import type { MapLocation } from '../addresses/types';
import type { StormwaterResult } from './data';
import type { StormwaterReply, StormwaterRequest } from './stormwater.worker';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<number, { resolve: (result: StormwaterResult) => void; reject: (reason: Error) => void }>();
const lookupError = () => new Error('The stormwater snapshot couldn’t load.');

function startWorker() {
  const instance = new Worker(new URL('./stormwater.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-stormwater' });
  instance.onmessage = ({ data }: MessageEvent<StormwaterReply>) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if ('result' in data) request.resolve(data.result);
    else request.reject(lookupError());
  };
  instance.onerror = () => {
    if (worker !== instance) return;
    worker = undefined;
    instance.terminate();
    for (const request of pending.values()) request.reject(lookupError());
    pending.clear();
  };
  return instance;
}

export function searchStormwater(location: MapLocation) {
  return new Promise<StormwaterResult>((resolve, reject) => {
    const instance = worker ??= startWorker();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    try {
      instance.postMessage({ id, location } satisfies StormwaterRequest);
    } catch {
      pending.delete(id);
      reject(lookupError());
    }
  });
}
