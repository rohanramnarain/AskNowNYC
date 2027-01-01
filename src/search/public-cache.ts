import { usesBundledSnapshots } from '../platform';

// Only public, fixed citywide files belong here. Never cache a search, a
// generated result, a watchlist entry, or the private B41 audit.
export const snapshotCache = 'asknownyc-snapshots-v1';
const downloadCaches = [snapshotCache, 'asknownyc-corpus', 'asknownyc-urban-heat-v1', 'transformers-cache'];
const versioned = /(?:-(?:[a-f0-9]{12}|[a-f0-9]{16})\.(?:json|bin|(?:json|tsv|bin)\.gz)|\.json-[A-Za-z0-9_-]{8}\.gz)$/;
// These older feeds have fixed filenames. Refresh online and allow a validated
// cached copy for an offline lookup, just like a manifest.
const namedSnapshots = new Set(['/boundaries/districts.json', '/neighborhood/slam-snapshot.json']);
const metadata = /\/(?:PROVENANCE|manifest)\.json$/;

export async function openPublicCache(name: string) {
  try {
    return await globalThis.caches?.open(name);
  } catch {
    // Private browsing and storage policies can disable Cache Storage entirely.
    return undefined;
  }
}

export async function clearPublicDownloads() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => downloadCaches.includes(name)).map(name => caches.delete(name)));
}

function family(path: string) {
  return path.replace(/nyc-oti-\d{8}-/, 'nyc-oti-').replace(versioned, '');
}

async function save(cache: Cache, path: string, copy: Response) {
  try {
    await cache.put(path, copy);
    // Keep distinct files in multi-file datasets and historical permit releases.
    if (!versioned.test(path) || path.includes('/permit-history/')) return;
    for (const key of await cache.keys()) {
      const other = new URL(key.url).pathname;
      if (other !== path && versioned.test(other) && family(other) === family(path)) await cache.delete(key);
    }
  } catch {
    // A full or evicted cache must never turn a good lookup into an error.
  }
}

export async function readPublicAsset<T>(path: string, decode: (response: Response) => Promise<T>, options: RequestInit = {}) {
  if (usesBundledSnapshots()) {
    const response = await fetch(path, { redirect: 'error', ...options });
    if (!response.ok || !response.body) throw new Error(`Bundled snapshot could not load (${response.status}).`);
    return decode(response);
  }
  const immutable = versioned.test(path);
  const eligible = /^\/[a-z0-9-]+\/[\w.-]+$/.test(path) && (immutable || metadata.test(path) || namedSnapshots.has(path));
  const cache = eligible ? await openPublicCache(snapshotCache) : undefined;
  const offline = globalThis.navigator?.onLine === false;
  // Always check current manifests online. A failed refresh cannot silently
  // substitute yesterday's manifest during a watchlist comparison.
  if (cache && (immutable || offline)) {
    const hit = await cache.match(path).catch(() => undefined);
    if (hit) {
      try { return await decode(hit); }
      catch { await cache.delete(path).catch(() => false); }
    }
  }
  if (offline && eligible) throw new Error('This download is unavailable offline.');
  const response = await fetch(path, { redirect: 'error', ...options });
  if (!response.ok || !response.body) throw new Error(`Snapshot download failed (${response.status}).`);
  const copy = cache && response.clone();
  const value = await decode(response);
  if (cache && copy) await save(cache, path, copy);
  return value;
}

export async function verifyDigest(bytes: ArrayBuffer, sha256: string) {
  if (!globalThis.crypto?.subtle) return; // HTTP development servers
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
  if (hex !== sha256) throw new Error('Snapshot content does not match the manifest.');
}
