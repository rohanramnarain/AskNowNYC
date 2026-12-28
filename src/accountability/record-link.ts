// The fragment is a public meeting/item key. Never serialize search state.
const prefix = '#question-rabrc-v1=';
const key = /^\d{4}-\d{2}-\d{2}-(?:[a-f0-9]{10}|3[ab]\.[ivx]{1,5}|agenda)$/;

export function recordHash(id: string) {
  return key.test(id) ? prefix + id : undefined;
}

export function readRecordHash(hash: string) {
  if (!hash.startsWith(prefix) || hash.length > 52) return;
  const id = hash.slice(prefix.length);
  return recordHash(id) === hash ? id : undefined;
}
