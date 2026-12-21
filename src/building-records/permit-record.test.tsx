// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSharedQuestion } from '../shared-question';
import { PermitReplyActions } from './PermitReplyActions';
import { comparePermit, exactPermitHash, readPermitHash, selectPermit, type PermitRow } from './permit-record';

const fixture = JSON.parse(readFileSync('evaluation/b30/375-pearl.json', 'utf8'));
const audit = JSON.parse(readFileSync('evaluation/b30/audit.json', 'utf8'));
const rows: PermitRow[] = fixture.rows.map((row: Record<string, string>) => ({
  key: { source: fixture.dataset, workPermit: row.work_permit, sequence: row.sequence_number, tracking: row.tracking_number },
  bin: row.bin, bbl: row.bbl, filing: row.job_filing_number, workType: row.work_type, description: row.job_description,
  issued: row.issued_date.slice(0, 10), expires: row.expired_date.slice(0, 10), status: row.permit_status,
}));
const [dataCenter, sprinkler, scaffold] = rows;
const revision = { version: audit.sizeProbe.trials['2026WithDescriptions'].sha256.slice(0, 16), date: fixture.captured };
const archive = { ...revision, rows };
const record = { ...revision, key: dataCenter.key };
const hash = '#question-permit-v1=rbx6-tga4/M01415768-I1-GC/1/470007496/83e2c1ab3c7c67fa/2026-12-20';
// No second DOB capture yet. All later revisions and changed fields below are simulations.
const later = { version: 'abcde01234567890', date: '2026-12-21', rows: [...rows].reverse() };

describe('permit record format', () => {
  it('round trips all three public keys and the BIS identifier without serializing private fields', () => {
    const extra = { ...record, question: 'my building', place: [1, 2], watchlist: ['private'], status: 'issued',
      key: { ...record.key, bin: '1001389', bbl: '1001137501', note: 'private' } };
    expect(exactPermitHash(extra)).toBe(hash);
    expect(readPermitHash(hash)).toEqual(record);
    expect(readSharedQuestion(hash)).toBeUndefined();
    for (const { key } of rows) {
      expect(readPermitHash(exactPermitHash({ ...revision, key })!)).toEqual({ ...revision, key });
    }
    const bis = { ...revision, key: { source: 'ipu4-2q9a', permitSiNo: '3995351' } } as const;
    expect(readPermitHash(exactPermitHash(bis)!)).toEqual(bis);
  });

  it('rejects placeholders, partial IDs and fragments carrying claims or extra fields', () => {
    for (const invalid of [
      hash.replace('v1=', 'v2='), hash.replace('rbx6-tga4', 'g76y-dcqj'), hash.replace('/1/', '//'),
      hash.replace('470007496', '123'), hash.replace('M01415768-I1-GC', 'Permit is not yet issued'),
      hash.replace('I1-GC', 'I1%2FGC'), hash.replace('83e2c1ab3c7c67fa', '../city'),
      hash.replace('2026-12-20', '2026-02-30'), hash + '/Signed-off', hash + '?bin=1001389',
      '#question-permit-v1=ipu4-2q9a/xx/83e2c1ab3c7c67fa/2026-12-20', hash + 'a'.repeat(128),
    ]) expect(readPermitHash(invalid)).toBeUndefined();
    expect(exactPermitHash({ ...record, key: { source: 'rbx6-tga4', workPermit: 'Permit is not yet issued',
      sequence: '1', tracking: '143341638' } })).toBeUndefined();
  });
});

describe('on-device comparison of one permit issuance', () => {
  it('reopens the data center when newer jobs come first and distinguishes one revision from two', () => {
    expect(comparePermit(record, archive, archive)).toMatchObject({ kind: 'same-snapshot' });
    expect(comparePermit(record, archive, later)).toMatchObject({ kind: 'compared', changed: [],
      before: { status: 'Signed-off', expires: '2026-09-21' },
      after: { record: { key: record.key }, status: 'Signed-off', workTypes: ['General Construction'] } });
    for (const other of [sprinkler, scaffold]) {
      expect(comparePermit({ ...revision, key: other.key }, archive, later)).toMatchObject({
        kind: 'compared', changed: [], after: { expires: other.expires, status: 'Permit Issued' },
      });
    }
  });

  it('compares only published fields and groups duplicate work types on the same issuance', () => {
    const updated = { ...dataCenter, status: 'Permit Issued', expires: '2027-03-18' };
    const synthetic = { ...later, rows: [updated, { ...updated, workType: 'Structural' }, updated, sprinkler] };
    expect(comparePermit(record, archive, synthetic)).toMatchObject({
      kind: 'compared', changed: ['status', 'expires', 'workTypes'],
      before: { status: 'Signed-off', expires: '2026-09-21' },
      after: { status: 'Permit Issued', expires: '2027-03-18', workTypes: ['General Construction', 'Structural'] },
    });
  });

  it('keeps BIS renewals separate and blocks conflicting job documents even when the row ID matches', () => {
    const bis: PermitRow = { key: { source: 'ipu4-2q9a', permitSiNo: '3995351' }, filing: '340797141/01',
      bin: '3001453', bbl: null, workType: 'NB', description: null, status: 'ISSUED', issued: '2026-01-12', expires: '2027-01-12' };
    const bisRecord = { ...revision, key: bis.key };
    const earlier = { ...bis, key: { source: 'ipu4-2q9a' as const, permitSiNo: '3990229' }, issued: '2025-06-09', expires: '2026-06-09' };
    const saved = { ...archive, rows: [earlier, bis] };
    expect(comparePermit(bisRecord, saved, { ...later, rows: [bis, earlier] })).toMatchObject({ kind: 'compared', changed: [] });
    expect(comparePermit(bisRecord, saved, { ...later, rows: [earlier] })).toMatchObject({ kind: 'unavailable', reason: 'missing' });
    expect(comparePermit(bisRecord, saved, { ...later, rows: [{ ...bis, filing: '340797141/02' }] }))
      .toMatchObject({ kind: 'unavailable', reason: 'conflict' });
  });

  it('never substitutes a renewal, reissued tracking number, other building or different filing', () => {
    const changes = [{ sequence: '2' }, { tracking: '470007497' }];
    for (const change of changes) {
      const renewal = { ...dataCenter, key: { ...record.key, ...change } };
      expect(comparePermit(record, archive, { ...later, rows: [sprinkler, scaffold, renewal] }))
        .toMatchObject({ kind: 'unavailable', side: 'latest', reason: 'missing' });
    }
    for (const change of [{ bin: '1000000' }, { bin: '1001390' }, { bbl: '1001137502' }, { filing: 'M01415768-S1' },
      { bin: '3001453', bbl: null }, { bbl: '3001137501' }]) {
      expect(comparePermit(record, archive, { ...later, rows: [{ ...dataCenter, ...change }] }))
        .toMatchObject({ kind: 'unavailable', side: 'latest', reason: 'conflict' });
    }
  });

  it('withholds comparison on conflicting rows, missing archives, stale data or mismatched revisions', () => {
    for (const absent of [undefined, later, { ...archive, date: later.date }, { ...archive, rows: [sprinkler] },
      { ...archive, rows: [dataCenter, { ...dataCenter, status: 'Permit Issued' }] }]) {
      expect(comparePermit(record, absent, later)).toMatchObject({ kind: 'unavailable', side: 'archive' });
    }
    for (const absent of [undefined, { ...later, date: '2026-12-19' }, { ...later, version: archive.version },
      { ...later, unavailable: 'stale' as const }, { ...later, unavailable: 'outside-coverage' as const }]) {
      expect(comparePermit(record, archive, absent)).toMatchObject({ kind: 'unavailable', side: 'latest',
        before: { status: 'Signed-off' } });
    }
  });
});

describe('permit sharing consent', () => {
  let host: HTMLElement;
  let root: Root;
  const network = vi.fn(() => { throw new Error('Unexpected network request'); });
  const render = (row: PermitRow, snapshot = archive) => act(async () => {
    root.render(<PermitReplyActions selection={selectPermit(snapshot, row.key)} onNewQuestion={() => {}} />);
  });
  const click = (selector: string) => act(async () => { host.querySelector<HTMLElement>(selector)!.click(); });
  const open = () => click('.share-answer-button');
  const submit = () => click('.share-options button');
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', network);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    expect(network).not.toHaveBeenCalled();
  });

  it.each(['clipboard', 'native'])('requires opt-in before the %s receives the permit', async mode => {
    const sent: string[] = [];
    vi.stubGlobal('navigator', mode === 'native' ? { share: async (payload: ShareData) => {
      expect(Object.keys(payload).sort()).toEqual(['title', 'url']);
      sent.push(payload.url!);
    } } : { clipboard: { writeText: async (url: string) => { sent.push(url); } } });
    await render(dataCenter);
    await open();
    expect(host.querySelector<HTMLInputElement>('input')!.checked).toBe(false);
    expect(host.textContent).toContain('Share this exact permit');
    expect(sent).toEqual([]);
    await submit();
    const draft = new URL(sent[0]);
    expect(readSharedQuestion(draft.hash)).toEqual({ area: 'building-records', edit: true,
      question: 'Which construction permits were issued for [NYC address]?' });
    expect(decodeURIComponent(sent[0])).not.toMatch(/375|Pearl|M014|1001389|1001137501|470007496|rbx6|Signed-off/i);
    await click('input');
    expect(host.textContent).toContain('Anyone with this link can identify the building');
    expect(host.textContent).toContain('M01415768-I1-GC');
    expect(host.textContent).toContain(archive.version);
    expect(host.textContent).toContain(archive.date);
    expect(sent).toHaveLength(1);
    await submit();
    expect(sent[1]).toBe(window.location.origin + '/' + hash);
    await open();
    await open();
    await submit();
    expect(sent[2]).toBe(sent[0]);
  });

  it('clears consent and the manual link on selection change and withholds exact sharing for a conflict', async () => {
    vi.stubGlobal('navigator', {});
    await render(dataCenter);
    await open();
    await click('input');
    await submit();
    expect(host.querySelector('textarea')?.value).toContain(hash);
    await render(sprinkler);
    expect(host.querySelector('textarea')).toBeNull();
    await open();
    expect(host.querySelector('input')?.checked).toBe(false);
    await click('input');
    await render(sprinkler, later);
    await open();
    expect(host.querySelector('input')?.checked).toBe(false);
    await render(dataCenter, { ...archive, rows: [dataCenter, { ...dataCenter, expires: null }] });
    await open();
    expect(host.querySelector('input')).toBeNull();
    await submit();
    expect(readSharedQuestion(new URL(host.querySelector('textarea')!.value).hash)?.edit).toBe(true);
  });
});
