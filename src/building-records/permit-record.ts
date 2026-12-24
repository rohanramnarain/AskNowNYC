import { isPermitDate } from '../after-hours/query';

export type PermitKey =
  | { source: 'rbx6-tga4'; workPermit: string; sequence: string; tracking: string }
  | { source: 'ipu4-2q9a'; permitSiNo: string };

export type PermitRevision = { version: string; date: string };
export type PermitSourceRecord = PermitRevision & { key: PermitKey };

// B30.2 supplies normalized local rows. BIS filing includes the document number.
export type PermitRow = {
  key: PermitKey;
  filing: string;
  bin: string;
  bbl: string | null;
  workType: string;
  description: string | null;
  status: string | null;
  issued: string;
  expires: string | null;
};

export type PermitSnapshot = PermitRevision & {
  rows: Iterable<PermitRow>;
  unavailable?: 'stale' | 'outside-coverage';
};

const prefix = '#question-permit-v1=';
const matches = (value: unknown, pattern: RegExp) => typeof value === 'string' && pattern.test(value);

function validRevision({ version, date }: PermitRevision) {
  return matches(version, /^[a-f0-9]{16}$/) && typeof date === 'string' && isPermitDate(date);
}

function validKey(key: PermitKey) {
  if (key?.source === 'ipu4-2q9a') return matches(key.permitSiNo, /^\d{1,10}$/);
  return key?.source === 'rbx6-tga4'
    && matches(key.workPermit, /^[BMQSX]\d{8}-[A-Z]\d(?:-[A-Z0-9]{1,4}){1,2}$/)
    && matches(key.sequence, /^\d{1,2}$/) && matches(key.tracking, /^\d{9}$/);
}

export function permitKeyParts(key: PermitKey) {
  return key.source === 'rbx6-tga4'
    ? [key.source, key.workPermit, key.sequence, key.tracking]
    : [key.source, key.permitSiNo];
}

// A fixed field order prevents arbitrary question, location or row fields from entering the URL.
export function exactPermitHash(record: PermitSourceRecord) {
  if (!validRevision(record) || !validKey(record.key)) return;
  const { key, version, date } = record;
  return prefix + [...permitKeyParts(key), version, date].join('/');
}

export function readPermitHash(hash: string): PermitSourceRecord | undefined {
  if (!hash.startsWith(prefix) || hash.length > 128) return;
  const [source, id, ...parts] = hash.slice(prefix.length).split('/');
  const [version, date] = parts.slice(-2);
  let key: PermitKey;
  if (source === 'rbx6-tga4' && parts.length === 4) {
    key = { source, workPermit: id, sequence: parts[0], tracking: parts[1] };
  } else if (source === 'ipu4-2q9a' && parts.length === 2) {
    key = { source, permitSiNo: id };
  } else return;
  const record = { key, version, date };
  return exactPermitHash(record) === hash ? record : undefined;
}

export function sameKey(a: PermitKey, b: PermitKey) {
  if (a.source === 'ipu4-2q9a') return b.source === a.source && a.permitSiNo === b.permitSiNo;
  return b.source === a.source && a.workPermit === b.workPermit && a.sequence === b.sequence && a.tracking === b.tracking;
}

const facts = ['status', 'issued', 'expires', 'description'] as const;
// BIN and BBL borough codes 1–5 correspond to the first letter of a DOB NOW filing.
const filingBoroughs = 'MXBQS';

function consistentBuilding(row: PermitRow) {
  if (!matches(row.bin, /^[1-5]\d{6}$/) || row.bin.endsWith('000000') || !row.filing) return false;
  if (row.bbl !== null && (!matches(row.bbl, /^\d{10}$/) || row.bbl[0] !== row.bin[0])) return false;
  return row.key.source === 'ipu4-2q9a'
    || (row.filing === row.key.workPermit.slice(0, 12) && filingBoroughs[Number(row.bin[0]) - 1] === row.filing[0]);
}

// One DOB NOW issuance can repeat for different work types. Never pick the first
// row to settle a disagreement about any other published field.
export function selectPermit(snapshot: PermitSnapshot, key: PermitKey) {
  if (!validRevision(snapshot) || !validKey(key)) return { kind: 'invalid' } as const;
  if (snapshot.unavailable) return { kind: snapshot.unavailable } as const;
  let first: PermitRow | undefined;
  const workTypes = new Set<string>();
  for (const row of snapshot.rows) {
    if (!sameKey(key, row.key)) continue;
    if (!consistentBuilding(row)) return { kind: 'conflict' } as const;
    const previous = first;
    if (previous && (row.bin !== previous.bin || row.bbl !== previous.bbl || row.filing !== previous.filing
      || facts.some(field => row[field] !== previous[field]))) return { kind: 'conflict' } as const;
    first ??= row;
    if (row.workType) workTypes.add(row.workType);
  }
  if (!first) return { kind: 'missing' } as const;
  const { version, date } = snapshot;
  const { filing, bin, bbl, status, issued, expires, description } = first;
  return { kind: 'matched', record: { key, version, date }, filing, bin, bbl,
    status, issued, expires, description, workTypes: [...workTypes].sort() } as const;
}

// Both inputs come from trusted local manifest entries. Never fetch a file
// named by the fragment or compare two anonymous "latest" rows.
export function comparePermit(record: PermitSourceRecord, archive?: PermitSnapshot, latest?: PermitSnapshot) {
  if (!exactPermitHash(record)) return { kind: 'invalid' } as const;
  if (!archive || archive.version !== record.version || archive.date !== record.date) {
    return { kind: 'unavailable', side: 'archive', reason: 'revision' } as const;
  }
  const before = selectPermit(archive, record.key);
  if (before.kind !== 'matched') return { kind: 'unavailable', side: 'archive', reason: before.kind } as const;
  if (!latest || !validRevision(latest) || latest.date < archive.date
    || (latest.version === archive.version && latest.date !== archive.date)) {
    return { kind: 'unavailable', side: 'latest', reason: 'revision', before } as const;
  }
  if (latest.unavailable) return { kind: 'unavailable', side: 'latest', reason: latest.unavailable, before } as const;
  if (latest.version === archive.version) return { kind: 'same-snapshot', before } as const;
  const after = selectPermit(latest, record.key);
  if (after.kind !== 'matched') return { kind: 'unavailable', side: 'latest', reason: after.kind, before } as const;
  if (before.bin !== after.bin || before.filing !== after.filing || (before.bbl && after.bbl && before.bbl !== after.bbl)) {
    return { kind: 'unavailable', side: 'latest', reason: 'conflict', before } as const;
  }
  const changes = [...facts, 'workTypes'] as const;
  const changed = changes.filter(field => field === 'workTypes'
    ? before.workTypes.length !== after.workTypes.length || before.workTypes.some((type, i) => type !== after.workTypes[i])
    : before[field] !== after[field]);
  return { kind: 'compared', before, after, changed } as const;
}
