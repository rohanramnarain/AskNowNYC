import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { readSharedQuestion } from '../shared-question';
import { agendaId, decisionFor, lookupRecord, snapshotPath, type Snapshot } from './data';
import { readRecordHash, recordHash } from './record-link';

const data: Snapshot = JSON.parse(gunzipSync(readFileSync('public' + snapshotPath)).toString());
const prefix = '#question-rabrc-v1=';

it('round-trips each public appearance and item independently of index order', () => {
  const shuffled = { ...data, proposals: [...data.proposals].reverse(), records: [...data.records].reverse() };
  const hashes = new Set();
  for (const entry of [...data.proposals, ...data.records]) {
    const hash = recordHash(entry.id)!;
    expect(hash).toBe(prefix + entry.id);
    hashes.add(hash);
    expect(readSharedQuestion(hash)).toBeUndefined();
    const id = readRecordHash(hash)!;
    const replay = lookupRecord(shuffled, id);
    expect([...replay.records, ...replay.agenda]).toEqual([entry]);
  }
  expect(hashes.size).toBe(163);
});

it('reopens the full December agenda only with the meeting key', () => {
  expect(recordHash(agendaId(data))).toBe(prefix + '2026-12-18-agenda');
  const replay = lookupRecord(data, readRecordHash(prefix + '2026-12-18-agenda')!);
  expect(replay.agenda).toEqual(data.proposals);
  expect(replay.records).toEqual([]);
  expect(lookupRecord(data, '2021-12-10-agenda').agenda).toEqual([]);
});

it('keeps the discussion, vote and subsequent Council action distinct even for identical titles', () => {
  const [discussion] = lookupRecord(data, '2021-07-28-344fb32d73').records;
  const [vote] = lookupRecord(data, '2021-12-10-344fb32d73').records;
  expect(discussion.title).toBe(vote.title);
  expect(decisionFor(data, discussion)).toBeUndefined();
  expect(decisionFor(data, vote)).toMatchObject({ resolution: '120-A', outcome: 'disapprove' });
  for (const name of ['July-28-2021-Meeting-Deck.pdf', 'June-15-2023-Meeting-Deck.pdf']) {
    expect(data.documents[name]).toBe('https://www.nyc.gov/assets/operations/downloads/pdf/rabrc/' + name);
  }
});

it('never substitutes a nearby match for a retired or ambiguous id', () => {
  const record = data.records[0];
  for (const snapshot of [{ ...data, records: data.records.slice(1) }, { ...data, records: [...data.records, record] }]) {
    expect(lookupRecord(snapshot, record.id)).toMatchObject({ sharedId: record.id, records: [], agenda: [] });
  }
});

it('rejects extra fields and cannot be routed through the general question decoder', () => {
  const id = data.reversal.record;
  for (const value of ['', '../' + id, id + '?q=private', id + '&place=360', id + '%20', id + '#other', id + '\n', 'x'.repeat(8000)]) {
    expect(recordHash(value)).toBeUndefined();
    expect(readRecordHash(prefix + value)).toBeUndefined();
  }
  expect(readRecordHash('#question-rabrc-v2=' + id)).toBeUndefined();
  expect(readSharedQuestion('#question-v1=' + encodeURIComponent(JSON.stringify({
    area: 'accountability', question: 'How about my private address?', recordId: id,
  })))).toBeUndefined();
});
