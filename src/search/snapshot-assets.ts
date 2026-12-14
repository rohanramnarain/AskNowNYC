export function retryableSnapshot<T>(load: () => Promise<T>) {
  let snapshot: Promise<T> | undefined;
  return () => snapshot ??= load().catch(error => { snapshot = undefined; throw error; });
}

export async function readSnapshotJSON(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error(`Snapshot download failed (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Static hosts may decompress the response before fetch returns it.
  return bytes[0] === 31 && bytes[1] === 139
    ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
    : JSON.parse(new TextDecoder().decode(bytes));
}
