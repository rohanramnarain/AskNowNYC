import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPermitHash } from './permit-record';
import { parseBuildingRecordsQuestion } from './query';

// Small test-only citywide-file fixtures in the same wire format as the public release.
const fixture = JSON.parse(readFileSync('evaluation/b30/375-pearl.json', 'utf8'));
const entries = fixture.rows.map((row: Record<string, string>) => [
  row.bbl, row.job_filing_number, row.work_permit, row.sequence_number, row.tracking_number, row.permit_status,
  row.issued_date.slice(0, 10), row.expired_date.slice(0, 10), row.job_description, [row.work_type],
]);
const [dataCenter, sprinkler, scaffold] = entries;
const bis = ['1001137501', '140925088/01', '3997431', '07', null, 'ISSUED', '2026-04-01', '2027-04-01', null, ['AL']];
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const root = '/permit-history/';
const catalog = root + 'PROVENANCE.json';

function release(rows: unknown[][], date: string, bin = '1001389') {
  const header = JSON.stringify([bin, [['375', 'PEARL STREET']], ['1001137501']]);
  const data = Buffer.from(header + '\t' + JSON.stringify(rows) + '\n');
  const bytes = new Uint8Array(gzipSync(data));
  const version = sha(bytes).slice(0, 16);
  const meta = { schema: 1, date, version, file: 'permits-' + version + '.tsv.gz', sha256: sha(bytes), decodedSha256: sha(data),
    bytes: bytes.length, decodedBytes: data.length, counts: { buildings: 1 }, window: { from: '2026-01-01', through: '2026-12-18' } };
  return { meta, bytes };
}

const original = release([scaffold, sprinkler, dataCenter, bis], '2026-12-20');
const later = release([bis, ...entries], '2026-12-21');
const record = readPermitHash('#question-permit-v1=rbx6-tga4/M01415768-I1-GC/1/470007496/' + original.meta.version + '/' + original.meta.date)!;

async function setup(manifest: object, ...files: (typeof original)[]) {
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    requests.push(url);
    expect(options).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
    if (url === catalog) return Response.json(manifest);
    const asset = files.find(file => root + file.meta.file === url);
    return asset ? new Response(asset.bytes) : new Response(null, { status: 404 });
  });
  const { replayPermit } = await import('./permit-replay');
  return { requests, replayPermit };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('replaying a shared DOB permit from the fixed catalog', () => {
  it('uses the verified key for replay and resolves the exact BIS issuance including its leading zero', async () => {
    const { replayPermit, requests } = await setup(original.meta, original);
    const bisRecord = { ...record, key: { source: 'ipu4-2q9a' as const, permitSiNo: '3997431' } };
    expect(parseBuildingRecordsQuestion('What changed?', { permitRecord: bisRecord })).toEqual({
      kind: 'ready', parameters: { lookup: 'shared-permit', record: bisRecord },
    });
    const result = await replayPermit(bisRecord);
    expect(result).toMatchObject({ address: '375 PEARL STREET, Manhattan', comparison: { kind: 'same-snapshot' },
      item: { sequence: '07', filing: '140925088/01', record: bisRecord } });
    expect(result.buildingPermits).toHaveLength(4);
    expect(requests).toEqual([catalog, root + original.meta.file]);
  });

  it('validates capture dates before requesting any file and never fetches an unknown version', async () => {
    const { replayPermit, requests } = await setup(original.meta, original);
    for (const change of [{ date: '2026-12-19' }, { version: 'ffffffffffffffff' }]) {
      const result = await replayPermit({ ...record, ...change });
      expect(result.comparison).toMatchObject({ kind: 'unavailable', side: 'archive', reason: 'revision' });
      expect(result.item).toBeUndefined();
      expect(result.buildingPermits).toBeUndefined();
    }
    expect(requests).toEqual([catalog, catalog]);
  });

  it('rejects redirects, invalid dates, mismatched digests, oversized files and duplicate release IDs before downloading', async () => {
    for (const change of [{ file: 'https://example.org/search' }, { file: '../private' }, { date: '2026-02-30' },
      { sha256: 'a'.repeat(64) }, { decodedBytes: 100_000_001 }, { archives: [original.meta] }]) {
      const { replayPermit, requests } = await setup({ ...original.meta, ...change });
      await expect(replayPermit(record)).rejects.toThrow();
      expect(requests).toEqual([catalog]);
    }
  });

  it('does not use another sequence or tracking number as the original', async () => {
    const { replayPermit } = await setup({ ...later.meta, archives: [original.meta] }, original, later);
    if (record.key.source !== 'rbx6-tga4') throw new Error('Test requires DOB NOW');
    for (const change of [{ sequence: '2' }, { tracking: '470007497' }]) {
      const result = await replayPermit({ ...record, key: { ...record.key, ...change } });
      expect(result.comparison).toMatchObject({ kind: 'unavailable', side: 'archive', reason: 'missing' });
      expect(result.item).toBeUndefined();
    }
  });

  it('retains the signed-off original if the latest file is absent or damaged', async () => {
    const { replayPermit, requests } = await setup({ ...later.meta, archives: [original.meta] }, original);
    for (const bytes of [undefined, new Uint8Array([1, 2, 3])]) {
      if (bytes) await setup({ ...later.meta, archives: [original.meta] }, original, { ...later, bytes });
      const result = await replayPermit(record);
      expect(result).toMatchObject({ comparison: { kind: 'unavailable', side: 'latest', reason: 'revision' },
        item: { record, status: 'Signed-off' } });
    }
    expect(requests).toEqual([catalog, root + original.meta.file, root + later.meta.file]);
  });

  it('never replaces a missing, damaged or stale archive with the newer file', async () => {
    for (const archive of [original.meta, { ...original.meta, stale: true }, { ...original.meta, decodedSha256: 'b'.repeat(64) }]) {
      const { replayPermit, requests } = await setup({ ...later.meta, archives: [archive] },
        ...(archive === original.meta ? [later] : [original, later]));
      const result = await replayPermit(record);
      expect(result.comparison).toMatchObject({ kind: 'unavailable', side: 'archive',
        reason: 'stale' in archive ? 'stale' : 'revision' });
      expect(result.item).toBeUndefined();
      expect(requests).not.toContain(root + later.meta.file);
    }
  });

  it('keeps stale and out-of-window data distinct from missing issuances', async () => {
    const absent = release([sprinkler, scaffold], later.meta.date);
    for (const [reason, change] of [
      ['stale', { stale: true }], ['outside-coverage', { window: { from: '2026-06-25', through: '2026-12-18' } }], ['missing', {}],
    ] as const) {
      const { replayPermit } = await setup({ ...absent.meta, ...change, archives: [original.meta] }, original, absent);
      const result = await replayPermit(record);
      expect(result).toMatchObject({ comparison: { kind: 'unavailable', side: 'latest', reason }, item: { record } });
    }
  });

  it('compares all five fields and cites both checked files without leaking the key in a request', async () => {
    const revised = release([[...dataCenter.slice(0, 5), 'Permit Issued', '2026-06-25', null, 'Changed description',
      ['Structural', 'General Construction']]], later.meta.date);
    const { replayPermit, requests } = await setup({ ...revised.meta, archives: [original.meta] }, original, revised);
    const result = await replayPermit(record);
    expect(result).toMatchObject({ comparison: { kind: 'compared', changed: ['status', 'issued', 'expires', 'description', 'workTypes'],
      before: { record, status: 'Signed-off' }, after: { status: 'Permit Issued', expires: null } },
      item: { record: { key: record.key, version: revised.meta.version } },
      archive: { url: root + original.meta.file }, latest: { url: root + revised.meta.file } });
    expect(requests).toEqual([catalog, root + original.meta.file, root + revised.meta.file]);
  });

  it('keeps the archived identity if a later release moves the key to a different building', async () => {
    const conflict = release([dataCenter], later.meta.date, '1001390');
    const { replayPermit } = await setup({ ...conflict.meta, archives: [original.meta] }, original, conflict);
    expect(await replayPermit(record)).toMatchObject({
      comparison: { kind: 'unavailable', side: 'latest', reason: 'conflict' }, item: { record, bin: '1001389' },
    });
  });
});
