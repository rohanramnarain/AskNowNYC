import { isNoticeId } from '../public-hearings/query';

const prefix = '#question-city-contract-v1=';

export function contractRecordHash(id: string) {
  return isNoticeId(id) ? prefix + id : undefined;
}

export function readContractRecordHash(hash: string) {
  if (!hash.startsWith(prefix)) return;
  const id = hash.slice(prefix.length);
  if (isNoticeId(id)) return id;
}
