// A Blob stream can fail to read in offline WebKit even when the bytes are
// already in memory. Use a byte-backed response as the stream source.
export function gunzip(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  return new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip')));
}
