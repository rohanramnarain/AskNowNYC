const prefix = '#question-capital-funding-v1=';
const recordKey = /^2027-i-[a-z]+-cc\d{4}-[a-z]+-[a-z0-9]+$/;

export function capitalRecordHash(key: string) {
  return recordKey.test(key) ? prefix + key : undefined;
}

export function readCapitalRecordHash(hash: string) {
  if (!hash.startsWith(prefix)) return;
  const key = hash.slice(prefix.length);
  if (recordKey.test(key)) return key;
}
