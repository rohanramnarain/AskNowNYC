import asset from './asset.json';

export type SpendingKey = { agency: string; id: string };
export type SpendingTarget = { kind: 'record'; key: SpendingKey } | { kind: 'planning'; id: string };

const prefix = '#question-capital-spending-v1=';
const release = `${asset.reportingPeriod}.${asset.decodedSha256.slice(0, 12)}`;
const agencyCode = /^[A-Z0-9]{2,8}$/;
const projectId = /^[A-Z0-9][A-Z0-9 &/-]{1,16}$/;

export function spendingRecordHash({ agency, id }: SpendingKey) {
  return `${prefix}${release}:${agency}:${encodeURIComponent(id)}`;
}

export function readSpendingRecordHash(hash: string): SpendingKey | undefined {
  if (!hash.startsWith(prefix) || hash.length > 150) return;
  const [version, agency, encodedId, extra] = hash.slice(prefix.length).split(':');
  if (version !== release || !agencyCode.test(agency ?? '') || !encodedId || extra !== undefined) return;
  let id: string;
  try { id = decodeURIComponent(encodedId); } catch { return; }
  if (projectId.test(id) && spendingRecordHash({ agency, id }) === hash) return { agency, id };
}
