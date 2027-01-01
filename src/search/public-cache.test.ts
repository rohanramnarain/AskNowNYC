import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearPublicDownloads, readPublicAsset, snapshotCache, verifyDigest } from './public-cache';
import { releaseDecodedSnapshots, retryableSnapshot } from './snapshot-assets';

const original = '/street-trees/trees-aaaaaaaaaaaaaaaa.bin.gz';
const current = '/street-trees/trees-bbbbbbbbbbbbbbbb.bin.gz';
const meta = '/street-trees/PROVENANCE.json';
const read = (url: string) => readPublicAsset(url, async response => {
  const text = await response.text();
  if (text !== 'ok') throw new Error('Invalid file');
  return text;
});

function setup() {
  const files = new Map<string, Response>();
  const path = (key: string | URL | Request) => new URL(key instanceof Request ? key.url : key, 'https://example.org').pathname;
  const cache = {
    put: vi.fn(async (key: string, value: Response) => { files.set(path(key), value); }),
    match: vi.fn(async (key: string) => files.get(path(key))?.clone()),
    keys: async () => [...files.keys()].map(key => new Request('https://example.org' + key)),
    delete: vi.fn(async (key: string | Request) => files.delete(path(key))),
  };
  const storage = { open: vi.fn(async () => cache) };
  const fetch = vi.fn(async () => new Response('ok'));
  vi.stubGlobal('caches', storage);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('navigator', { onLine: true });
  return { files, cache, storage, fetch };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  releaseDecodedSnapshots();
});

describe('public downloads', () => {
  it('reuses the exact asset and replaces its older version only after validation', async () => {
    const { files, fetch } = setup();
    await read(original);
    await read(original);
    expect(fetch).toHaveBeenCalledOnce();
    fetch.mockResolvedValueOnce(new Response('invalid'));
    await expect(read(current)).rejects.toThrow('Invalid file');
    expect([...files.keys()]).toEqual([original]);
    await read(current);
    expect([...files.keys()]).toEqual([current]);
  });

  it('keeps separate dataset parts and archived permit versions', async () => {
    const { files } = setup();
    for (const file of ['blocks', 'calendar']) await read('/alternate-parking/' + file + '-1234567890abcdef.json.gz');
    for (const version of ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb']) await read('/permit-history/permits-' + version + '.tsv.gz');
    expect(files.size).toBe(4);
  });

  it('always checks the manifest online, including after reading it offline', async () => {
    const { fetch } = setup();
    await read(meta);
    await read(original);
    vi.stubGlobal('navigator', { onLine: false });
    await read(meta);
    await read(original);
    await expect(read(current)).rejects.toThrow(/offline/);
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.stubGlobal('navigator', { onLine: true });
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(read(meta)).rejects.toThrow(/503/);
    await read(meta);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('reads bundled manifests and snapshots on an offline first launch without Cache Storage', async () => {
    const { fetch, storage } = setup();
    vi.stubEnv('MODE', 'ios');
    vi.stubGlobal('navigator', { onLine: false });
    expect(await read(meta)).toBe('ok');
    expect(await read(original)).toBe('ok');
    expect(storage.open).not.toHaveBeenCalled();
    expect(fetch.mock.calls).toEqual([[meta, { redirect: 'error' }], [original, { redirect: 'error' }]]);
  });

  it('reopens a fingerprinted funding download offline and evicts only its superseded version', async () => {
    const { files, fetch } = setup();
    const first = '/assets/fy27-awards.json-oLd_FiLe.gz';
    const second = '/assets/fy27-awards.json-ja6bdAgs.gz';
    await read(first);
    await read(second);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await read(second)).toBe('ok');
    expect(Array.from(files.keys())).toEqual([second]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('recovers from a corrupt entry and from eviction', async () => {
    const { fetch, files } = setup();
    files.set(original, new Response('corrupt'));
    await read(original);
    await read(original);
    files.clear();
    await read(original);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('works when storage is blocked, throws on access or fills up', async () => {
    const { storage, cache, fetch } = setup();
    storage.open.mockRejectedValueOnce(new Error('denied'));
    await read(original);
    cache.put.mockRejectedValueOnce(new Error('quota'));
    await read(original);
    vi.stubGlobal('caches', { open() { throw new Error('policy'); } });
    await read(original);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('skips unversioned, external, query-specific and local audit files', async () => {
    const { storage } = setup();
    for (const path of [original + '?address=private', original + '#private', 'https://other.example' + original,
      '/bus-performance/b41-audit-v1.json', '/bus-performance/monthly-v1.json.gz']) await read(path);
    expect(storage.open).not.toHaveBeenCalled();
  });

  it('clears only app-managed downloads', async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal('caches', { keys: async () => [snapshotCache, 'asknownyc-corpus', 'other'], delete: remove });
    await clearPublicDownloads();
    expect(remove.mock.calls).toEqual([[snapshotCache], ['asknownyc-corpus']]);
  });

  it('rejects a modified file even at the correct size', async () => {
    await expect(verifyDigest(new Uint8Array([1, 2]).buffer, '0'.repeat(64))).rejects.toThrow(/manifest/);
  });

  it('drops decoded data without allowing a slow failing request to displace the next one', async () => {
    vi.stubGlobal('window', {});
    let fail!: () => void;
    const load = vi.fn(async () => 'new').mockImplementationOnce(() => new Promise<string>((_, reject) => {
      fail = () => reject(new Error('interrupted'));
    }));
    const get = retryableSnapshot(load);
    const first = get();
    expect(get()).toBe(first);
    releaseDecodedSnapshots();
    const second = get();
    fail();
    await expect(first).rejects.toThrow(/interrupted/);
    expect(get()).toBe(second);
    expect(await second).toBe('new');
  });
});
