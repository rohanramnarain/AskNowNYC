type WorkerReply<Result> = { id: number; result: Result } | { id: number; error: true };

export function createSnapshotWorkerClient<Request extends { id: number }, Result>(createWorker: () => Worker, message: string) {
  let worker: Worker | undefined;
  let sequence = 0;
  const pending = new Map<number, { resolve: (result: Result) => void; reject: (error: Error) => void }>();

  function startWorker() {
    const instance = createWorker();
    instance.onmessage = ({ data }: MessageEvent<WorkerReply<Result>>) => {
      if (worker !== instance) return;
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if ('result' in data) request.resolve(data.result);
      else request.reject(new Error(message));
    };
    const fail = () => {
      if (worker !== instance) return;
      worker = undefined;
      instance.terminate();
      for (const request of pending.values()) request.reject(new Error(message));
      pending.clear();
    };
    instance.onerror = fail;
    instance.onmessageerror = fail;
    return instance;
  }

  return (payload: Omit<Request, 'id'>, { allowStart = true } = {}) => new Promise<Result>((resolve, reject) => {
    if (!worker && !allowStart) {
      reject(new Error(message));
      return;
    }
    const instance = worker ??= startWorker();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    try {
      instance.postMessage({ ...payload, id });
    } catch {
      pending.delete(id);
      reject(new Error(message));
    }
  });
}
