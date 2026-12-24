import type { BuildingRecordsResult, Counts } from './data';
import { isPermitDate } from '../after-hours/query';
import type { Issuance } from './permit-history';
import { exactPermitHash, readPermitHash, type PermitKey } from './permit-record';

type HpdResult = Extract<BuildingRecordsResult, { kind: 'building' }>;
export type FollowTarget = { bin: string; permits: Issuance[] } | { bin: string; hpd: HpdResult };
export type PermitFacts = {
  key: PermitKey; filing: string; sequence: string; issued: string;
  expires: string | null; status: string | null; workTypes: string[]; descriptionHash: string | null;
};
export type FollowedBuilding = { bin: string; version: string; date: string } & (
  | { source: 'dob'; permits: PermitFacts[] }
  | { source: 'hpd'; hpdId: number; counts: Counts }
);
export type WatchEntry = FollowedBuilding & { followId?: string; lastCheckedAt?: string };

export function validBin(value: unknown): value is string {
  return typeof value === 'string' && /^[1-5]\d{6}$/.test(value) && !value.endsWith('000000');
}

async function fingerprint(description: string | null) {
  if (description === null) return null;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(description));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

// Project only fields needed for a future comparison. Work descriptions can contain
// addresses, so retain a change fingerprint instead of saving the source text.
export async function watchBaseline(target: FollowTarget): Promise<FollowedBuilding> {
  const { bin } = target;
  if (!validBin(bin)) throw new Error('Unverified building');
  if ('hpd' in target) {
    const { building, violationsUpdatedAt, version } = target.hpd;
    const date = violationsUpdatedAt.slice(0, 10);
    if (String(building.bin) !== bin || !/^[a-f0-9]{16}$/.test(version) || !isPermitDate(date)) {
      throw new Error('Unverified HPD record');
    }
    return { bin, source: 'hpd', version, date, hpdId: building.id, counts: building.counts };
  }
  const first = target.permits[0];
  if (!first) throw new Error('No permit records');
  const { version, date } = first.record;
  const seen = new Set<string>();
  const permits = await Promise.all(target.permits.map(async item => {
    const { record, filing, sequence, issued, expires, status, workTypes } = item;
    const hash = exactPermitHash(record);
    if (item.bin !== bin || record.version !== version || record.date !== date || !hash || seen.has(hash)) {
      throw new Error('Inconsistent permit history');
    }
    seen.add(hash);
    // The round trip strips any additional fields from a caller's key.
    return { key: readPermitHash(hash)!.key, filing, sequence, issued, expires, status,
      workTypes, descriptionHash: await fingerprint(item.description) };
  }));
  return { bin, source: 'dob', version, date, permits };
}

const dbName = 'asknownyc-watchlist';
const storeName = 'buildings';

// Keep actions atomic across tabs. Close each handle and acknowledge writes only
// on transaction completion, including when the browser rejects a write for quota.
function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    let blocked = false;
    open.onblocked = () => { blocked = true; reject(new Error('Storage blocked')); };
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName, { keyPath: 'bin' });
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction(storeName, mode);
        tx.onabort = () => reject(tx.error);
        const request = run(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function readWatchlist(): Promise<WatchEntry[]> {
  return transaction('readonly', store => store.getAll());
}

export async function follow(target: FollowTarget) {
  const record = await watchBaseline(target);
  // Never replace a previous baseline on a repeated click or from a second tab.
  await transaction('readwrite', store => store.add({ ...record, followId: crypto.randomUUID() }));
}

export function sameReview(a: WatchEntry | undefined, b: WatchEntry) {
  return a?.bin === b.bin && a.source === b.source && a.version === b.version
    && a.date === b.date && a.followId === b.followId;
}

function updateReviewedEntry(expected: WatchEntry, update: (current: WatchEntry) => WatchEntry) {
  return transaction('readwrite', store => {
    const read = store.get(expected.bin);
    read.onsuccess = () => {
      const current: WatchEntry | undefined = read.result;
      if (!current || !sameReview(current, expected)) {
        store.transaction.abort();
        return;
      }
      try {
        store.put(update(current));
      } catch {
        store.transaction.abort();
      }
    };
    return read;
  });
}

export function saveWatchCheck(expected: WatchEntry, checkedAt: string) {
  return updateReviewedEntry(expected, current => ({
    ...current, lastCheckedAt: current.lastCheckedAt && current.lastCheckedAt > checkedAt ? current.lastCheckedAt : checkedAt,
  }));
}

export function markWatchReviewed(expected: WatchEntry, next: FollowedBuilding) {
  if (expected.bin !== next.bin || expected.source !== next.source
    || expected.version === next.version && expected.date === next.date || next.date < expected.date) {
    return Promise.reject(new Error('Invalid watchlist revision'));
  }
  return updateReviewedEntry(expected, current => ({
    ...next, followId: current.followId ?? crypto.randomUUID(), lastCheckedAt: current.lastCheckedAt,
  }));
}

export function unfollow(bin: string) {
  return transaction('readwrite', store => store.delete(bin));
}

export function clearWatchlist() {
  return transaction('readwrite', store => store.clear());
}
