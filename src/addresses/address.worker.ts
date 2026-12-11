import { parseAddressIndex, searchAddressIndex, type AddressIndex } from './index';
import type { AddressReply, AddressRequest } from './types';

let index: Promise<AddressIndex> | undefined;
const directory = `${import.meta.env.BASE_URL}addresses/`;

function loadIndex() {
  index ??= (async () => {
    const manifest = await fetch(`${directory}manifest.json`);
    if (!manifest.ok) throw new Error('Address manifest unavailable');
    const { schema, asset } = await manifest.json();
    if (schema !== 1 || typeof asset !== 'string' || !/^nyc-[a-z0-9-]+\.tsv\.gz$/i.test(asset)) throw new Error('Unsupported address index');
    const response = await fetch(directory + asset);
    if (!response.ok || !response.body) throw new Error('Address download failed');
    const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
    return parseAddressIndex(text);
  })().catch(error => { index = undefined; throw error; });
  return index;
}

self.addEventListener('message', async ({ data }: MessageEvent<AddressRequest>) => {
  const { id, text, exact } = data;
  let reply: AddressReply;
  try {
    reply = { id, matches: searchAddressIndex(await loadIndex(), text, exact) };
  } catch {
    reply = { id, error: 'The local NYC address index could not load. You can still submit your question.' };
  }
  self.postMessage(reply);
});
