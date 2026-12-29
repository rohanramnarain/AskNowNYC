import { isNoticeId } from '../public-hearings/query';
import asset from './asset.json';

export type AwardTarget = { kind: 'notice' | 'bid'; id: string };
const prefix = '#question-city-awards-v1=';
const version = `${asset.date.replaceAll('-', '')}.${asset.decodedSha256.slice(0, 12)}`;

export function awardRecordHash({ kind, id }: AwardTarget) {
  if (isNoticeId(id)) return `${prefix}${version}:${kind}:${id}`;
}

export function readAwardRecordHash(hash: string): AwardTarget | undefined {
  if (!hash.startsWith(prefix)) return;
  const [release, kind, id, extra] = hash.slice(prefix.length).split(':');
  if (release === version && (kind === 'notice' || kind === 'bid') && isNoticeId(id) && extra === undefined) return { kind, id };
}
