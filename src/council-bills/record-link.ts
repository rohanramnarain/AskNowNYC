// A public Legistar matter ID is the entire share payload.
const prefix = '#question-council-bill-v1=';
const matterKey = /^[1-9]\d{0,9}$/;

export function billRecordHash(id: number) {
  const key = String(id);
  if (Number.isSafeInteger(id) && matterKey.test(key)) return prefix + key;
}

export function readBillRecordHash(hash: string) {
  if (!hash.startsWith(prefix)) return;
  const key = hash.slice(prefix.length);
  if (matterKey.test(key) && billRecordHash(Number(key)) === hash) return Number(key);
}
