import { activateWorker, forgetWorker, idleWorker } from '../search/worker-lifetime';
import type { AddressMatch, AddressReply, AddressRequest } from './types';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<number, (result: AddressMatch[] | Error) => void>();

function getWorker() {
  if (worker) return worker;
  const instance = new Worker(new URL('./address.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-addresses' });
  instance.onmessage = ({ data }: MessageEvent<AddressReply>) => pending.get(data.id)?.('matches' in data ? data.matches : new Error(data.error));
  instance.onerror = instance.onmessageerror = () => {
    if (worker !== instance) return;
    forgetWorker(instance);
    instance.terminate();
    worker = undefined;
    for (const resolve of pending.values()) resolve(new Error('Local address search could not start.'));
  };
  worker = instance;
  return worker;
}

function askWorker(text: string, exact: boolean, signal?: AbortSignal, includeIndexRow = false) {
  return new Promise<AddressMatch[]>((resolve, reject) => {
    signal?.throwIfAborted();
    const instance = getWorker();
    activateWorker(instance, 'addresses', () => { worker = undefined; });
    const id = ++sequence;
    function abort() { complete(new DOMException('Address search was canceled.', 'AbortError')); }
    function complete(result: AddressMatch[] | Error) {
      pending.delete(id);
      if (!pending.size) idleWorker(instance);
      signal?.removeEventListener('abort', abort);
      if (result instanceof Error) reject(result);
      else resolve(result);
    }
    pending.set(id, complete);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const request: AddressRequest = { id, text, exact, includeIndexRow };
      instance.postMessage(request);
    } catch (error) {
      complete(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export function suggestAddresses(text: string, signal?: AbortSignal) {
  return askWorker(text, false, signal);
}

export function resolveAddresses(text: string, signal?: AbortSignal) {
  return askWorker(text, true, signal);
}

export function resolveIndexedAddresses(text: string) {
  return askWorker(text, true, undefined, true);
}
