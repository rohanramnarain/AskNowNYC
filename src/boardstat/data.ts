import { boardStatDistrictLabel, isBoardStatMonth } from './query';
import type { BoardStatCitation, BoardStatParameters, BoardStatResult, BoardStatSnapshot } from './types';

const directory = `${import.meta.env.BASE_URL}boardstat/`;
let snapshotRequest: Promise<BoardStatSnapshot> | undefined;

function safeHttps(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function validDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const instant = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0, 10) === date;
}

function serialMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  return year * 12 + number;
}

export function validateBoardStatSnapshot(value: unknown): BoardStatSnapshot {
  const record = value as Partial<BoardStatSnapshot> | null;
  if (!record || record.schema !== 1 || typeof record.version !== 'string' || !record.version.trim()
    || typeof record.snapshotDate !== 'string' || !validDay(record.snapshotDate)
    || !Array.isArray(record.months) || !record.months.length || !record.districts || !record.sources
    || ![record.sources.boardstatUrl, record.sources.dataUrl, record.sources.licenseUrl].every(safeHttps)) throw new Error('Invalid BoardStat snapshot');
  const { months, districts, snapshotDate } = record;
  if (months.some((month, index) => !isBoardStatMonth(month) || month >= snapshotDate.slice(0, 7)
    || index > 0 && serialMonth(month) !== serialMonth(months[index - 1]) + 1)) throw new Error('Invalid BoardStat date coverage');
  const rows = Object.entries(districts);
  if (!rows.length || rows.some(([id, row]) => !boardStatDistrictLabel(id) || !row
    || typeof row.label !== 'string' || !row.label.trim() || !Array.isArray(row.counts) || row.counts.length !== months.length
    || row.counts.some(count => count !== null && (!Number.isSafeInteger(count) || count < 0)))) throw new Error('Invalid BoardStat district counts');
  return record as BoardStatSnapshot;
}

export function loadBoardStat() {
  snapshotRequest ??= fetch(`${directory}monthly-311.json`).then(async response => {
    if (!response.ok) throw new Error('BoardStat snapshot unavailable');
    return validateBoardStatSnapshot(await response.json());
  }).catch(error => { snapshotRequest = undefined; throw error; });
  return snapshotRequest;
}

function publisherLink(source: string, districtId: string, month: string) {
  const [year, number] = month.split('-').map(Number);
  const ending = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  const directory = new URL(source);
  directory.pathname = directory.pathname.replace(/\/?$/, '/');
  const url = new URL('district.html', directory);
  url.search = new URLSearchParams({ geo: 'cd', id: districtId, start: `${month}-01`, end: ending }).toString();
  return url.href;
}

export function lookupBoardStat({ districtId, month }: BoardStatParameters, snapshot: BoardStatSnapshot): BoardStatResult {
  const district = snapshot.districts[districtId];
  const index = snapshot.months.indexOf(month);
  const citation: BoardStatCitation = {
    label: 'BetaNYC BoardStat',
    sourceUrl: district && index >= 0 ? publisherLink(snapshot.sources.boardstatUrl, districtId, month) : snapshot.sources.boardstatUrl,
    dataUrl: snapshot.sources.dataUrl,
    licenseUrl: snapshot.sources.licenseUrl,
    provenanceUrl: `${directory}PROVENANCE.json`,
    snapshotDate: snapshot.snapshotDate,
    version: snapshot.version,
  };
  const districtLabel = district?.label ?? boardStatDistrictLabel(districtId) ?? 'NYC community district';
  const count = district?.counts[index];
  if (typeof count === 'number') return { kind: 'count', count, districtLabel, month, citation };
  return { kind: 'unavailable', reason: !district ? 'district' : index < 0 ? 'period' : 'missing', districtLabel, month, citation,
    coverage: { from: snapshot.months[0], through: snapshot.months.at(-1)! } };
}
