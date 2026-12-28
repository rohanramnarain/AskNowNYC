// Keep decoded indexes only while they are useful. A tool can have more than
// one request in flight, so its client signals when the last reply has arrived.
export const idleWorkerMs = 60_000;
// The law worker can hold the full text index, vectors and inference runtime.
// Its finished answer and citations are already available in the UI.
export const idleLawWorkerMs = 15_000;
const workers = new Map<Worker, {
  area: string;
  release: () => void;
  idle: boolean;
  retiring: boolean;
  timer?: ReturnType<typeof setTimeout>;
}>();

export function forgetWorker(worker: Worker) {
  clearTimeout(workers.get(worker)?.timer);
  workers.delete(worker);
}

export function activateWorker(worker: Worker, area: string, release: () => void) {
  forgetWorker(worker);
  workers.set(worker, { area, release, idle: false, retiring: false });
}

function retire(worker: Worker) {
  const entry = workers.get(worker);
  if (!entry) return;
  entry.retiring = true;
  // An offline tab may have no way to restart the worker script.
  if (!entry.idle || globalThis.navigator?.onLine === false) return;
  forgetWorker(worker);
  worker.terminate();
  entry.release();
}

export function idleWorker(worker: Worker) {
  const entry = workers.get(worker);
  if (!entry || entry.idle) return;
  entry.idle = true;
  if (entry.retiring) retire(worker);
  else entry.timer = setTimeout(() => retire(worker), entry.area === 'laws' ? idleLawWorkerMs : idleWorkerMs);
}

export function releaseIdleWorkers(nextArea?: string) {
  for (const [worker, { area }] of workers) {
    if (nextArea === area || (area === 'addresses' && nextArea && nextArea !== 'laws')) continue;
    retire(worker);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    for (const [worker, entry] of workers) if (entry.retiring) retire(worker);
  });
}
