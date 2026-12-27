import { readPublicAsset, verifyDigest } from '../search/public-cache';
import { decodeTimepointBlock, timepointDirectory } from './timepoint-pack';
import manifest from './timepoints-manifest.json';
import { compareTimepoints, type TimepointBlock, type TimepointResult } from './timepoint-data';
import type { TimepointQuery } from './timepoint-query';
import { retryableSnapshot } from '../search/snapshot-assets';

export type TimepointRequest = { id: number; query: TimepointQuery };
type TimepointReply = { id: number; result: TimepointResult } | { id: number; error: true };

const snapshot = retryableSnapshot(() => readPublicAsset(
  `${import.meta.env.BASE_URL}bus-performance/${manifest.asset.file}`, async response => {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== manifest.asset.bytes) throw new Error('Unexpected timepoint file size.');
    await verifyDigest(bytes, manifest.asset.sha256);
    return { bytes, ...timepointDirectory(new Uint8Array(bytes), manifest.routeIds) };
  },
));

let decoded: { route: string; block: TimepointBlock } | undefined;
async function loadRoute(route: string, file: Awaited<ReturnType<typeof snapshot>>) {
  if (decoded?.route === route) return decoded.block;
  if (!Object.hasOwn(file.routes, route)) throw new Error('Unknown timepoint route.');
  const [offset, length] = file.routes[route];
  const start = file.offset + offset;
  const stream = new Blob([new Uint8Array(file.bytes, start, length)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const block = decodeTimepointBlock(new Uint8Array(await new Response(stream).arrayBuffer()));
  decoded = { route, block };
  return block;
}

self.onmessage = async ({ data }: MessageEvent<TimepointRequest>) => {
  try {
    const { query } = data;
    const file = await snapshot();
    const routes = [query.route, ...(query.route.endsWith('+') ? [] : [query.route + '+'])];
    const entries = await Promise.all(routes.filter(route => Object.hasOwn(file.routes, route))
      .map(async route => [route, await loadRoute(route, file)] as const));
    const result = compareTimepoints(query, Object.fromEntries(entries));
    self.postMessage({ id: data.id, result } satisfies TimepointReply);
  } catch {
    self.postMessage({ id: data.id, error: true } satisfies TimepointReply);
  }
};
