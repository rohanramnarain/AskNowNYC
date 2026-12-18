import { parseAddressIndex, searchAddressIndex, type AddressIndex } from './index';
import type { AddressReply, AddressRequest } from './types';

let index: Promise<{ index: AddressIndex; asset: string }> | undefined;
const directory = `${import.meta.env.BASE_URL}addresses/`;

function loadIndex() {
  index ??= (async () => {
    const manifest = await fetch(`${directory}manifest.json`);
    if (!manifest.ok) throw new Error('Address manifest unavailable');
    const { schema, asset } = await manifest.json();
    if (schema !== 1 || typeof asset !== 'string' || !/^nyc-[a-z0-9-]+\.tsv\.gz$/i.test(asset)) throw new Error('Unsupported address index');
    const response = await fetch(directory + asset);
    if (!response.ok || !response.body) throw new Error('Address download failed');
    // Vite can serve the TSV with HTTP gzip encoding, which fetch has already decoded.
    const decodedByFetch = response.headers.get('Content-Encoding') === 'gzip'
      && response.headers.get('Content-Type')?.startsWith('text/tab-separated-values');
    const decoded = decodedByFetch ? response.body : response.body.pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(decoded).text();
    return { index: parseAddressIndex(text), asset };
  })().catch(error => { index = undefined; throw error; });
  return index;
}

self.addEventListener('message', async ({ data }: MessageEvent<AddressRequest>) => {
  const { id, text, exact, includeIndexRow } = data;
  let reply: AddressReply;
  try {
    const { index, asset } = await loadIndex();
    reply = { id, matches: searchAddressIndex(index, text, exact, includeIndexRow ? asset : undefined) };
  } catch {
    reply = { id, error: 'The local NYC address index could not load. You can still submit your question.' };
  }
  self.postMessage(reply);
});
