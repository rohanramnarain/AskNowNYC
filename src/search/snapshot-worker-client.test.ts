import { describe, expect, it, vi } from 'vitest';
import { createSnapshotWorkerClient } from './snapshot-worker-client';

function worker() {
  return { postMessage: vi.fn(), terminate: vi.fn(),
    onerror: undefined as (() => void) | undefined,
    onmessageerror: undefined as (() => void) | undefined,
    onmessage: undefined as ((event: { data: { id: number; result: string } }) => void) | undefined,
  };
}

describe('snapshot worker client', () => {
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
