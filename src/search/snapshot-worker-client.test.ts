import { idleLawWorkerMs, idleWorkerMs, releaseIdleWorkers } from './worker-lifetime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSnapshotWorkerClient } from './snapshot-worker-client';

function worker() {
  return { postMessage: vi.fn(), terminate: vi.fn(),
    onerror: undefined as (() => void) | undefined,
    onmessageerror: undefined as (() => void) | undefined,
    onmessage: undefined as ((event: { data: { id: number; result: string } }) => void) | undefined,
  };
}

describe('snapshot worker client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    releaseIdleWorkers();
    vi.useRealTimers();
  });

  it('drains concurrent requests on switch, then starts fresh and ignores late errors', async () => {
    const before = worker();
    const after = worker();
    const factory = vi.fn().mockReturnValueOnce(before).mockReturnValueOnce(after);
    const get = createSnapshotWorkerClient<{ id: number }, string>(factory, 'unavailable', 'trees');
    const first = get({});
    const second = get({});
    releaseIdleWorkers('laws');
    before.onmessage!({ data: { id: 2, result: 'b' } });
    expect(before.terminate).not.toHaveBeenCalled();
    before.onmessage!({ data: { id: 1, result: 'a' } });
    expect(await Promise.all([first, second])).toEqual(['a', 'b']);
    expect(before.terminate).toHaveBeenCalledOnce();
    await expect(get({}, { allowStart: false })).rejects.toThrow(/unavailable/);
    const third = get({});
    before.onerror!();
    after.onmessage!({ data: { id: 3, result: 'c' } });
    expect(await third).toBe('c');
    releaseIdleWorkers('trees');
    expect(after.terminate).not.toHaveBeenCalled();
    releaseIdleWorkers();
    expect(after.terminate).toHaveBeenCalledOnce();
  });

  it('restarts the timeout after reuse and never times out a pending request', async () => {
    vi.useFakeTimers();
    const instance = worker();
    const get = createSnapshotWorkerClient<{ id: number }, string>(() => instance as unknown as Worker, 'failed');
    const first = get({});
    instance.onmessage!({ data: { id: 1, result: 'a' } });
    await first;
    vi.advanceTimersByTime(idleWorkerMs - 1);
    const next = get({});
    vi.advanceTimersByTime(2 * idleWorkerMs);
    expect(instance.terminate).not.toHaveBeenCalled();
    instance.onmessage!({ data: { id: 2, result: 'b' } });
    await next;
    vi.advanceTimersByTime(idleWorkerMs);
    expect(instance.terminate).toHaveBeenCalledOnce();
  });

  it('lets the heavy law worker go early once the result is complete', async () => {
    vi.useFakeTimers();
    const instance = worker();
    const get = createSnapshotWorkerClient<{ id: number }, string>(() => instance as unknown as Worker, 'failed', 'laws');
    const lookup = get({});
    vi.advanceTimersByTime(idleWorkerMs);
    expect(instance.terminate).not.toHaveBeenCalled();
    instance.onmessage!({ data: { id: 1, result: 'a' } });
    await lookup;
    vi.advanceTimersByTime(idleLawWorkerMs);
    expect(instance.terminate).toHaveBeenCalledOnce();
  });

  it('keeps a warm offline worker available until reconnection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const instance = worker();
    const get = createSnapshotWorkerClient<{ id: number }, string>(() => instance as unknown as Worker, 'failed');
    const lookup = get({});
    instance.onmessage!({ data: { id: 1, result: 'a' } });
    await lookup;
    releaseIdleWorkers();
    expect(instance.terminate).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });
    releaseIdleWorkers();
    expect(instance.terminate).toHaveBeenCalledOnce();
  });

  it('matches concurrent replies to their requests even when they arrive out of order', async () => {
    const instance = worker();
    const load = createSnapshotWorkerClient<{ id: number; query: string }, string>(() => instance as unknown as Worker, 'Snapshot unavailable');
    const first = load({ query: 'first' });
    const second = load({ query: 'second' });
    expect(instance.postMessage.mock.calls).toEqual([[{ id: 1, query: 'first' }], [{ id: 2, query: 'second' }]]);
    instance.onmessage?.({ data: { id: 2, result: 'second result' } });
    instance.onmessage?.({ data: { id: 1, result: 'first result' } });
    await expect(Promise.all([first, second])).resolves.toEqual(['first result', 'second result']);
  });

  it('rejects outstanding lookups on failure and ignores replies from the retired worker', async () => {
    const [before, after] = [worker(), worker()];
    const factory = vi.fn().mockReturnValueOnce(before).mockReturnValueOnce(after);
    const load = createSnapshotWorkerClient<{ id: number; query: string }, string>(factory, 'Snapshot unavailable');
    const first = expect(load({ query: 'first' })).rejects.toThrow('Snapshot unavailable');
    const second = expect(load({ query: 'second' })).rejects.toThrow('Snapshot unavailable');
    before.onmessageerror?.();
    await Promise.all([first, second]);
    expect(before.terminate).toHaveBeenCalledOnce();
    const retry = load({ query: 'retry' });
    before.onmessage?.({ data: { id: 3, result: 'stale' } });
    after.onmessage?.({ data: { id: 3, result: 'new result' } });
    await expect(retry).resolves.toBe('new result');
    expect(factory).toHaveBeenCalledTimes(2);
  });
});
