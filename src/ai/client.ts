import type { EvidencePassage, GroundedAnswer, GroundedClaim } from './grounding';
import type { AIEvent, AIRequest, LocalReply, ModelProgress } from './protocol';

export type { EvidencePassage, GroundedAnswer, GroundedClaim, ModelProgress };

interface LocalAICapability {
  supported: boolean;
  reason?: string;
}

interface WebGPU {
  requestAdapter: () => Promise<{ features: ReadonlySet<string> } | null>;
}

export interface LocalAI {
  answer(
    question: string,
    passages: readonly EvidencePassage[],
    onClaim: (claim: GroundedClaim) => void,
  ): Promise<LocalReply>;
  interrupt(): void;
  dispose(): void;
}

export async function checkLocalAI(): Promise<LocalAICapability> {
  if (!globalThis.isSecureContext) return { supported: false, reason: 'Local AI needs HTTPS or localhost.' };

  const gpu = (navigator as Navigator & { gpu?: WebGPU }).gpu;
  if (!gpu || typeof Worker === 'undefined') {
    return { supported: false, reason: 'WebGPU or browser workers are unavailable in this browser.' };
  }

  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { supported: false, reason: 'This browser could not access a WebGPU adapter.' };
    if (adapter.features.has('shader-f16')) return { supported: true };
    return { supported: false, reason: 'The available GPU does not support the model’s 16-bit shaders.' };
  } catch {
    return { supported: false, reason: 'Your browser could not initialize a WebGPU adapter.' };
  }
}

function canceled() {
  return new DOMException('Local AI generation was stopped.', 'AbortError');
}

interface PendingAnswer {
  id: number;
  resolve: (answer: LocalReply) => void;
  reject: (error: Error) => void;
  onClaim: (claim: GroundedClaim) => void;
}

export async function createLocalAI(
  onProgress: (report: ModelProgress) => void,
  options: { signal?: AbortSignal } = {},
): Promise<LocalAI> {
  if (options.signal?.aborted) throw canceled();

  const worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-local-ai' });

  return new Promise((resolve, reject) => {
    let disposed = false;
    let nextId = 0;
    let pending: PendingAnswer | undefined;

    function post(request: AIRequest) {
      worker.postMessage(request);
    }

    function beginCleanup(error: Error) {
      disposed = true;
      options.signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      pending?.reject(error);
      pending = undefined;
      reject(error);
    }

    function onAbort() {
      beginCleanup(canceled());
    }

    const client: LocalAI = {
      async answer(question, passages, onClaim) {
        if (disposed) throw new Error('Local AI has been closed.');
        client.interrupt();
        if (!question.trim() || !passages.some(({ text }) => text.trim())) return { status: 'insufficient' };

        return new Promise((resolveAnswer, rejectAnswer) => {
          const id = ++nextId;
          pending = { id, resolve: resolveAnswer, reject: rejectAnswer, onClaim };
          post({ type: 'answer', id, question, passages });
        });
      },
      interrupt() {
        if (!pending) return;
        post({ type: 'interrupt', id: pending.id });
        pending.reject(canceled());
        pending = undefined;
      },
      dispose: onAbort,
    };

    worker.onmessage = ({ data }: MessageEvent<AIEvent>) => {
      if (data.type === 'progress') onProgress(data.report);
      else if (data.type === 'ready') {
        options.signal?.removeEventListener('abort', onAbort);
        resolve(client);
      } else if (data.type === 'error' && data.id === undefined) {
        beginCleanup(new Error(data.message));
      } else if ('id' in data && pending && pending.id === data.id) {
        if (data.type === 'claim') pending.onClaim(data.claim);
        else {
          if (data.type === 'answer') pending.resolve(data.answer);
          else pending.reject(new Error(data.message));
          pending = undefined;
        }
      }
    };
    worker.onerror = event => {
      beginCleanup(new Error(event.message || 'The local AI worker could not start.'));
    };
    worker.onmessageerror = () => {
      beginCleanup(new Error('The local AI worker returned an unreadable message.'));
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    post({ type: 'initialize' });
  });
}
