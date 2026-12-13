import type { MapLocation } from '../addresses/types';
import type { StreetTreeResult } from './data';
import type { TreeReply, TreeRequest } from './street-trees.worker';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<number, { resolve: (result: StreetTreeResult) => void; reject: (reason: Error) => void }>();
const lookupError = () => new Error('The NYC Parks inventory couldn’t load.');

function startWorker() {
  const instance = new Worker(new URL('./street-trees.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-street-trees' });
  instance.onmessage = ({ data }: MessageEvent<TreeReply>) => {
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

export function searchStreetTrees(location: MapLocation) {
  return new Promise<StreetTreeResult>((resolve, reject) => {
    const instance = worker ??= startWorker();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    try {
      instance.postMessage({ id, location } satisfies TreeRequest);
    } catch {
      pending.delete(id);
      reject(lookupError());
    }
  });
}
