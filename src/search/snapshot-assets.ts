import { readPublicAsset, verifyDigest } from './public-cache';

// Page-level snapshots can outlive their results. Drop our references on
// tool changes. In-flight callers still own their promises, including retries.
const decoded = new Set<() => void>();
export function releaseDecodedSnapshots() {
  if (globalThis.navigator?.onLine === false) return;
  for (const release of decoded) release();
  decoded.clear();
}

export function retryableSnapshot<T>(load: () => Promise<T>, { keepInTab = false } = {}) {
  let snapshot: Promise<T> | undefined;
  function release() { snapshot = undefined; }
  return () => {
    if (!snapshot) {
      if (!keepInTab && typeof window !== 'undefined') decoded.add(release);
      const current = load().catch(error => {
        if (snapshot === current) snapshot = undefined;
        throw error;
      });
      snapshot = current;
    }
    return snapshot;
  };
}

export async function readSnapshotJSON(url: string, decodedSha256?: string) {
  return readPublicAsset(url, async response => {
    const bytes = new Uint8Array(await response.arrayBuffer());
    // Static hosts may decompress the response before fetch returns it.
    const uncompressed = bytes[0] === 31 && bytes[1] === 139
      ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))) : undefined;
    if (!decodedSha256 && uncompressed) return uncompressed.json();
    const decoded = uncompressed ? await uncompressed.arrayBuffer() : bytes.buffer;
    if (decodedSha256) await verifyDigest(decoded, decodedSha256);
    return JSON.parse(new TextDecoder().decode(decoded));
  });
}
