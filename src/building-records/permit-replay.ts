import { findIssuance, loadPermitIndex, permitAsset, permitCatalog, readBuilding, type Issuance, type Manifest, type PermitPlace } from './permit-history';
import { comparePermit, exactPermitHash, selectPermit, type PermitSourceRecord, type PermitSnapshot } from './permit-record';

export type ReplayRequest = { lookup: 'shared-permit'; record: PermitSourceRecord };
type Citation = { date: string; version: string; url: string; bytes: number };
export type PermitReplay = PermitPlace & {
  kind: 'shared-permit';
  comparison: ReturnType<typeof comparePermit>;
  archive?: Citation;
  latest?: Citation;
  item?: Issuance;
  buildingPermits?: Issuance[];
  offline?: boolean;
};

function cite(release: Manifest): Citation {
  const { date, version, bytes } = release;
  return { date, version, bytes, url: permitAsset(release) };
}

async function resolveRelease(release: Manifest, record: PermitSourceRecord) {
  if (release.stale) {
    const snapshot: PermitSnapshot = { version: release.version, date: release.date, rows: [], unavailable: 'stale' };
    return { snapshot, sequence: undefined, place: undefined };
  }
  const index = await loadPermitIndex(release);
  return { ...findIssuance(index, record.key), index };
}

export async function replayPermit(record: PermitSourceRecord): Promise<PermitReplay> {
  const result: PermitReplay = { kind: 'shared-permit', comparison: comparePermit(record) };
  if (!exactPermitHash(record)) return result;
  // The fragment selects an existing catalog entry. Only the entry can name a file.
  const { archives, latest, offline } = await permitCatalog(true);
  const archive = [latest, ...archives].find(entry => entry.version === record.version && entry.date === record.date);
  if (!archive) return result;
  result.offline = offline;
  result.archive = cite(archive);
  const original = await resolveRelease(archive, record).catch(() => undefined);
  if (!original) return result;
  const before = selectPermit(original.snapshot, record.key);
  if (before.kind !== 'matched') {
    result.comparison = comparePermit(record, original.snapshot);
    return result;
  }

  const current = latest === archive ? original : await resolveRelease(latest, record).catch(() => undefined);
  result.latest = cite(latest);
  if (current && !current.snapshot.unavailable && !Array.from(current.snapshot.rows).length
    && (before.issued < latest.window.from || before.issued > latest.window.through)) {
    current.snapshot.unavailable = 'outside-coverage';
  }
  const comparison = comparePermit(record, original.snapshot, current?.snapshot);
  result.comparison = comparison;
  // If a replacement cannot be verified, keep the cited original on screen.
  const matched = comparison.kind === 'compared' ? comparison.after : before;
  const detail = comparison.kind === 'compared' ? current : original;
  result.item = { ...matched, sequence: detail?.sequence || 'unlisted' };
  // Following a shared result covers the whole verified building, never just the linked row.
  if ((comparison.kind === 'same-snapshot' || comparison.kind === 'compared') && current && 'index' in current) {
    try {
      result.buildingPermits = readBuilding(current.index, matched.bin);
    } catch {
      // An unrelated invalid issuance blocks a building baseline, not a verified shared record.
    }
  }
  return { ...result, ...detail?.place };
}
