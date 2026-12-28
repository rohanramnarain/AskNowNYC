import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveComposerCapability, shouldPreviewTool } from '../capabilities/composer-routing';
import { readSharedQuestion, isSharedQuestionHash } from '../shared-question';
import { billSnapshotPath, billStatus, lookupBills, officialBillUrl, type BillCatalog } from './data';
import { billExample, billReferences, stalledBillExample } from './query';
import { billRecordHash, readBillRecordHash } from './record-link';

const catalog: BillCatalog = JSON.parse(gunzipSync(readFileSync('public' + billSnapshotPath)).toString());
const ask = (question: string) => lookupBills(catalog, question);
const broadband = ask('Int. 1122-2024').selected!;
const stalled = ask('Int. 0481-2024').selected!;

describe('Council bill catalog and action evidence', () => {
  it('keeps the audited citywide inventory and snapshots', () => {
    expect(catalog.years).toEqual([2024, 2026]);
    expect(catalog.bills).toHaveLength(2777);
    expect(catalog.bills.flatMap(bill => bill.actions)).toHaveLength(13503);
    expect(new Set(catalog.bills.map(bill => bill.id)).size).toBe(2777);
    expect(catalog.sync.Matters).toMatch(/^2026-12-24/);
  });

  it('finds the broadband bill by natural question, exact file, and enacted law number', () => {
    for (const question of [billExample, 'Int. 1122-2024', '1122–2024', 'local law 153 of 2025', 'Local Law 2025/153',
      'Which Local Law did Int. 1122-2024 become, Local Law 153 of 2025?']) {
      expect(ask(question).selected?.id, question).toBe(72178);
    }
    expect(officialBillUrl(broadband.id)).toBe('https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=72178');
    expect(billStatus(broadband)).toMatchObject({
      passed: '2025-10-09', enacted: { date: '2025-11-08', law: '2025/153' },
    });
    expect(broadband.actions).toHaveLength(12);
  });

  it('preserves the stalled bill’s committee and filing actions', () => {
    expect(ask(stalledBillExample).selected?.id).toBe(73049);
    expect(ask('What happened to the affordable internet information bill?').matches.map(bill => bill.file))
      .toEqual(['Int 0481-2024', 'Int 0486-2024']);
    expect(ask('What happened to the community-based affordable internet information bill?').selected?.id).toBe(73049);
    const status = billStatus(stalled);
    expect(status).toMatchObject({ laidOver: '2025-04-29', filed: '2025-12-31' });
    expect(status.passed).toBeUndefined();
    expect(status.enacted).toBeUndefined();
    expect(stalled.actions).toHaveLength(5);
  });

  it('separates approval from enactment when an upstream status label is misleading', () => {
    const pending = catalog.bills.filter(bill => bill.status === "Enacted (Mayor's Desk for Signature)");
    expect(pending).toHaveLength(25);
    expect(pending.every(bill => billStatus(bill).passed && !billStatus(bill).enacted)).toBe(true);
  });

  it('asks for a year or a choice instead of guessing a bill', () => {
    expect(billReferences('Find bill #481')).toEqual([{ kind: 'introduction', number: 481, year: undefined }]);
    const ambiguous = ask('Int. 481');
    expect(ambiguous.selected).toBeUndefined();
    expect(ambiguous.matches.map(bill => bill.file)).toEqual(['Int 0481-2024', 'Int 0481-2026']);
    expect(ask('Int. 0481-2024 or Int. 9999-2024').selected).toBeUndefined();
    expect(ask('Int. 1122-2020').message).toMatch(/2024–2026/);
  });

  it('reopens a single public matter ID and does not fall back for missing IDs', () => {
    const hash = billRecordHash(72178)!;
    expect(hash).toBe('#question-council-bill-v1=72178');
    expect(isSharedQuestionHash(hash)).toBe(true);
    expect(readBillRecordHash(hash)).toBe(72178);
    expect(lookupBills(catalog, 'ignored query', readBillRecordHash(hash)).selected?.id).toBe(72178);
    expect(lookupBills(catalog, billExample, 999999999)).toMatchObject({ matches: [], message: /exact bill is unavailable/ });
    for (const invalid of [hash + '&question=secret', hash.replace('72178', '%3772178'), hash.replace('72178', '072178'), hash + '-2024']) {
      expect(readBillRecordHash(invalid)).toBeUndefined();
    }
    const oldShape = '#question-v1=' + encodeURIComponent(JSON.stringify({ area: 'council-bills', question: billExample }));
    expect(readSharedQuestion(oldShape)).toBeUndefined();
  });
});

describe('bill routing', () => {
  it.each([billExample, stalledBillExample, 'Show Int 1122-2024', 'Int. 1122-2024', 'Int. 481',
    'When did Local Law 153 of 2025 pass?', 'What happened to the affordable internet information bill?'])(
    'opens the tracker for %s', input => {
      const selected = resolveComposerCapability(input);
      expect(selected).toMatchObject({ kind: 'ready', invocation: { id: 'council.bill_tracker' } });
      expect(shouldPreviewTool(input, selected)).toBe(true);
    },
  );

  it.each(['Can you pay my electricity bill?', 'What does NYC Administrative Code § 23-314 require?',
    'Can New York City’s broadband plan promote surveillance?', 'What public hearings were published in the City Record?',
    'Find Lincoln Restler Council funding in FY2027', 'When did the New York State Senate bill pass?'])(
    'does not take over %s', input => {
      expect(resolveComposerCapability(input)).not.toMatchObject({ invocation: { id: 'council.bill_tracker' } });
    },
  );
});
