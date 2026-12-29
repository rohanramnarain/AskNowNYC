import { capitalRecordHash } from '../capital-funding/record-link';
import { timelineReleases } from './query';

export type TimelineTarget =
  | { kind: 'line'; id: string }
  | { kind: 'project'; id: string; line?: string }
  | { kind: 'funding'; id: string };

const prefix = '#question-capital-timeline-v1=';
const releaseTag = timelineReleases.join('.');
const lineId = /^[A-Z]{1,2}[A-Z0-9]{2,9}$/;
const projectId = /^\d{3}[A-Z0-9&_.\/-]{2,34}$/;

export function timelineRecordHash(target: TimelineTarget) {
  const suffix = target.kind === 'project' && target.line ? '~' + target.line : '';
  return prefix + releaseTag + ':' + target.kind + ':' + encodeURIComponent(target.id) + suffix;
}

export function readTimelineRecordHash(hash: string): TimelineTarget | undefined {
  if (!hash.startsWith(prefix) || hash.length > 175) return;
  const [edition, kind, raw, extra] = hash.slice(prefix.length).split(':');
  if (edition !== releaseTag || !raw || extra !== undefined) return;
  const [encodedId, line, overflow] = raw.split('~');
  if (overflow !== undefined) return;
  let id: string;
  try { id = decodeURIComponent(encodedId); } catch { return; }
  if (kind === 'line' && line === undefined && lineId.test(id)) return { kind, id };
  if (kind === 'project' && projectId.test(id) && (line === undefined || lineId.test(line))) return { kind, id, line };
  if (kind === 'funding' && line === undefined && capitalRecordHash(id)) return { kind, id };
}
