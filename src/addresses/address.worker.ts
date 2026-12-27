import { readPublicAsset, verifyDigest } from '../search/public-cache';
import { parseAddressIndex, searchAddressIndex, type AddressIndex } from './index';
import type { AddressReply, AddressRequest } from './types';

let index: Promise<{ index: AddressIndex; asset: string }> | undefined;
const directory = `${import.meta.env.BASE_URL}addresses/`;

function loadIndex() {
  index ??= (async () => {
    const manifest = await readPublicAsset(directory + 'manifest.json', async response => {
      const value = await response.json();
      if (value.schema !== 2 || !/^nyc-oti-\d{8}-[a-f0-9]{12}\.tsv\.gz$/.test(value.asset)
        || !/^[a-f0-9]{64}$/.test(value.decodedSha256)
        || !/^[a-f0-9]{64}$/.test(value.sha256) || !value.asset.endsWith(value.sha256.slice(0, 12) + '.tsv.gz')) {
        throw new Error('Unsupported address index');
      }
      return value;
    });
    const { asset } = manifest;
    return readPublicAsset(directory + asset, async response => {
      const bytes = await response.arrayBuffer();
      // Vite sometimes serves this file with HTTP gzip decoding already applied.
      const compressed = new Uint8Array(bytes)[0] === 31;
      if (bytes.byteLength !== (compressed ? manifest.bytes : manifest.decodedBytes)) throw new Error('Incomplete address file');
      await verifyDigest(bytes, compressed ? manifest.sha256 : manifest.decodedSha256);
      const text = compressed
        ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
        : new TextDecoder().decode(bytes);
      const index = parseAddressIndex(text);
      if (index.groups.length !== manifest.groups || index.count !== manifest.count) throw new Error('Incomplete address index');
      return { index, asset };
    });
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
