import { checkHpdBuilding, hpdProvenanceUrl } from './data';
import { isPermitDate } from '../after-hours/query';
import { loadPermitIndex, permitAsset, permitCatalog, permitProvenance, permitsByBin } from './permit-history';
import { permitKeyParts } from './permit-record';
import { validBin, watchBaseline, type FollowedBuilding, type PermitFacts } from './watchlist';

type Source = { date: string; href: string; version: string };
type FieldChange = { label: string; before: string; after: string };
export type WatchChange = {
  title: string;
  record?: string;
  fields: FieldChange[];
};
export type WatchComparison =
  | { kind: 'offline' }
  | { kind: 'unavailable'; message: string; source?: Source }
  | { kind: 'same'; source: Source }
  | { kind: 'compared'; source: Source; changes: WatchChange[]; next: FollowedBuilding };

const labels = ['Class A', 'Class B', 'Class C', 'Class I', 'Other open records'];
const key = (item: PermitFacts) => permitKeyParts(item.key).join('/');
const record = (item: PermitFacts) => item.key.source === 'rbx6-tga4'
  ? item.key.workPermit + ' · Sequence ' + item.sequence : 'BIS ' + item.key.permitSiNo;

export function describePermitChanges(before: PermitFacts[], after: PermitFacts[]): WatchChange[] {
  const seen = new Map(before.map(item => [key(item), item]));
  return after.flatMap(item => {
    const previous = seen.get(key(item));
    if (!previous) {
      const renewal = before.some(older => item.key.source === 'rbx6-tga4' && older.key.source === item.key.source
        && older.filing === item.filing && older.key.workPermit === item.key.workPermit
        && Number(item.sequence) > Number(older.sequence) && item.issued >= older.issued);
      return [{ title: renewal ? 'Renewal listed' : 'Permit newly listed', record: record(item),
        fields: [{ label: 'Issued', before: '—', after: item.issued }, { label: 'Status', before: '—', after: item.status || 'Unlisted' }] }];
    }

    const fields: FieldChange[] = ([
      ['Status', previous.status, item.status],
      ['Issue date', previous.issued, item.issued],
      ['Listed expiration', previous.expires, item.expires],
      ['Work types', previous.workTypes.join(', '), item.workTypes.join(', ')],
    ] as const).flatMap(([label, old, current]) => old === current ? []
      : [{ label, before: old || 'Unlisted', after: current || 'Unlisted' }]);
    if (previous.descriptionHash !== item.descriptionHash) {
      fields.push({ label: 'Work description', before: previous.descriptionHash ? 'Published text' : 'Unlisted',
        after: item.descriptionHash ? 'Revised text' : 'Unlisted' });
    }
    if (!fields.length) return [];
    return [{ title: item.status === 'Signed-off' && previous.status !== item.status ? 'Permit signed off' : 'Permit updated',
      record: record(item), fields }];
  });
}

async function compareDob(saved: Extract<FollowedBuilding, { source: 'dob' }>): Promise<WatchComparison> {
  const { latest, archives, offline } = await permitCatalog(true);
  if (offline) return { kind: 'offline' };
  const source = { date: latest.date, version: latest.version, href: permitProvenance };
  const older = latest.date < saved.date;
  const sameDateUnordered = latest.date === saved.date && latest.version !== saved.version
    && !archives.some(entry => entry.date === saved.date && entry.version === saved.version);
  if (latest.stale || older || sameDateUnordered || latest.version === saved.version && latest.date !== saved.date) {
    return { kind: 'unavailable', source, message: 'The latest catalog could not establish a current snapshot to compare.' };
  }
  if (latest.version === saved.version) return { kind: 'same', source };
  const permits = permitsByBin(await loadPermitIndex(latest), saved.bin);
  if (!permits?.length) {
    return { kind: 'unavailable', source, message: 'The latest release could not verify records for this building. Your saved snapshot is kept.' };
  }
  const next = await watchBaseline({ bin: saved.bin, permits });
  if (next.source !== 'dob') throw new Error('Expected DOB baseline');
  const current = new Map(next.permits.map(item => [key(item), item]));
  const missing = saved.permits.filter(item => current.get(key(item))?.filing !== item.filing);
  if (missing.length || next.permits.some(item => item.issued < latest.window.from || item.issued > latest.window.through)) {
    const outside = missing.filter(item => item.issued < latest.window.from || item.issued > latest.window.through).length;
    const unverified = missing.length - outside;
    const details = [
      outside ? outside + ' outside the latest date range' : '',
      unverified ? unverified + ' missing or conflicting in the latest file' : '',
    ].filter(Boolean).join(' and ');
    return { kind: 'unavailable', source, message: details
      ? 'Some saved permits could not be compared. The app found ' + details + '. Your saved snapshot is kept.'
      : 'The latest file contains a permit outside its stated date range. Your saved snapshot is kept.' };
  }
  return { kind: 'compared', source: { ...source, href: permitAsset(latest) },
    changes: describePermitChanges(saved.permits, next.permits), next };
}

async function compareHpd(saved: Extract<FollowedBuilding, { source: 'hpd' }>): Promise<WatchComparison> {
  const { provenance, counts } = await checkHpdBuilding(saved.bin, saved.hpdId);
  const { version, violationsUpdatedAt } = provenance;
  const date = violationsUpdatedAt.slice(0, 10);
  const source = { date, version, href: hpdProvenanceUrl };
  if (!isPermitDate(date)) return { kind: 'unavailable', message: 'The HPD release date could not be verified.' };
  if (!counts) return { kind: 'unavailable', source, message: 'HPD could not verify the saved building in this release.' };
  if (date < saved.date || date === saved.date && version !== saved.version) {
    return { kind: 'unavailable', source, message: 'The HPD release could not establish a newer date for the comparison.' };
  }
  if (version === saved.version && date === saved.date) return { kind: 'same', source };
  const fields = labels.flatMap((label, i) => counts[i] === saved.counts[i] ? []
    : [{ label, before: String(saved.counts[i]), after: String(counts[i]) }]);
  const changes = fields.length ? [{ title: 'Open HPD record counts changed', fields }] : [];
  return { kind: 'compared', source, changes, next: { bin: saved.bin, source: 'hpd', version, date, hpdId: saved.hpdId, counts } };
}

export async function compareWatchedBuilding(saved: FollowedBuilding): Promise<WatchComparison> {
  if (!validBin(saved.bin)) return { kind: 'unavailable', message: 'The saved building ID could not be verified.' };
  if (globalThis.navigator?.onLine === false) return { kind: 'offline' };
  try {
    return await (saved.source === 'dob' ? compareDob(saved) : compareHpd(saved));
  } catch {
    return { kind: 'unavailable', message: 'The latest snapshot couldn’t be verified. Try again when it’s available.' };
  }
}
