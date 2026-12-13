import type { BuildingRecordsRequest, BuildingRecordsResult } from './data';
import type { BuildingReply, BuildingRequest } from './building-records.worker';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<number, { resolve: (result: BuildingRecordsResult) => void; reject: (reason: Error) => void }>();
const lookupError = () => new Error('The HPD building snapshot couldn’t load.');

function startWorker() {
  const instance = new Worker(new URL('./building-records.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-building-records' });
  instance.onmessage = ({ data }: MessageEvent<BuildingReply>) => {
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

export function searchBuildingRecords(request: BuildingRecordsRequest) {
  return new Promise<BuildingRecordsResult>((resolve, reject) => {
    const instance = worker ??= startWorker();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    try {
      instance.postMessage({ id, request } satisfies BuildingRequest);
    } catch {
      pending.delete(id);
      reject(lookupError());
    }
  });
}
