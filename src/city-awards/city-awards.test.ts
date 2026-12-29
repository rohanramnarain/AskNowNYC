import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveComposerCapability, shouldPreviewTool } from '../capabilities/composer-routing';
import { archivedContractNotices } from '../city-contracts/archived-notices';
import { contractsPath, lookupContracts, type ContractCatalog } from '../city-contracts/data';
import { readSharedQuestion } from '../shared-question';
import asset from './asset.json';
import { indexAwards, lookupAwards, type AwardSnapshot } from './data';
import { awardsExample, awardsNewBidExample } from './query';
import { awardRecordHash, readAwardRecordHash } from './record-link';

function readAsset(path: string) {
  return JSON.parse(gunzipSync(readFileSync(new URL(`../../public${path}`, import.meta.url))).toString());
}

const snapshot: AwardSnapshot = readAsset('/city-awards/' + asset.file);
const index = indexAwards(snapshot);
const contracts: ContractCatalog = readAsset(contractsPath);
const bids = [...contracts.notices, ...archivedContractNotices];
const lookup = (question: string) => lookupAwards(index, bids, question);

describe('City Record contract awards', () => {
  it('joins the QG-724M award and its older solicitation using verified notice IDs', () => {
    const result = { selected: { id: '20260402009', pin: '84625B0151001', cents: 343000000, type: 'award',
      published: '2026-04-08', vendor: 'Dragonetti Brothers Landscaping Nursery & Florist', areas: ['Queens'] },
      linkedBid: { id: '20250926032', pin: '84625B0151' } };
    expect(lookup(awardsExample)).toMatchObject(result);
    expect(lookup('Show the award for 84625B0151001.')).toMatchObject(result);
    expect(lookup('Show City Record notice 20260402009.')).toMatchObject(result);
    expect(lookupAwards(index, bids, '', { kind: 'bid', id: '20250926032' })).toMatchObject(result);
    expect(lookupContracts(contracts, 'When were bids due for City bid 84625B0151?').selected?.id).toBe('20250926032');
    expect(lookupContracts(contracts, 'Find City bids for tree planting in Queens.').matches.map(row => row.id)).not.toContain('20250926032');
  });

  it('keeps the newer solicitation separate and scopes the missing award to this snapshot', () => {
    const result = { date: '2026-12-28', bid: { id: '20261201015', pin: '84627B0037', passportId: '39202' },
      matches: [], message: 'No matching award notice in this snapshot.' };
    expect(lookup(awardsNewBidExample)).toMatchObject(result);
    expect(lookup('Did NYC award the QG-326M City bid?')).toMatchObject(result);
    expect(lookupAwards(index, bids, '', { kind: 'bid', id: '20261201015' })).toMatchObject(result);
  });

  it('keeps separate awards and marks similar PINs as possible matches without joining them', () => {
    const linked = lookup('Who won City bid 82725B0006?');
    expect(linked.bid?.id).toBe('20250610025');
    expect(linked.matches.map(row => [row.id, row.cents])).toEqual([
      ['20251230006', 236187600], ['20260106008', 288208200], ['20260106009', 61480100],
      ['20260108007', 49634500], ['20260108008', 298828600], ['20260121012', 200553100],
    ]);
    const missing = indexAwards({ ...snapshot, related: [] });
    const possible = lookupAwards(missing, bids, '', { kind: 'bid', id: '20250926032' });
    expect(possible.selected).toBeUndefined();
    expect(possible.message).toMatch(/^Possible matches/);
    expect(possible.matches.map(row => row.id)).toContain('20260402009');
  });

  it('distinguishes cancellations, corrected intents, and published zero amounts', () => {
    expect(lookup('Show City Record award notice 20260522025.')).toMatchObject({
      selected: { label: 'cancelled', cents: 6149152 }, original: { id: '20260513005' } });
    expect(lookup('Show City Record award notice 20260513005.').cancellation?.id).toBe('20260522025');
    expect(lookup('Show City Record award notice 20260128008.').selected).toMatchObject({
      type: 'intent', label: 'correction', cents: null, vendor: null });
    expect(lookup('Show City Record award notice 20260511017.').selected?.cents).toBe(0);
  });

  it('previews award questions and keeps bid deadlines and Council bills in their own tools', () => {
    for (const question of [awardsExample, awardsNewBidExample, 'Show City Record award notice 20260402009.']) {
      const resolved = resolveComposerCapability(question);
      expect(resolved).toMatchObject({ kind: 'ready', invocation: { id: 'dcas.contract_awards' } });
      expect(shouldPreviewTool(question, resolved)).toBe(true);
    }
    expect(resolveComposerCapability('PIN 84627B0037', { selectedArea: 'city-awards' })).toMatchObject({ invocation: { id: 'dcas.contract_awards' } });
    expect(resolveComposerCapability('When are bids due for 84627B0037?')).toMatchObject({ invocation: { id: 'dcas.contract_opportunities' } });
    expect(resolveComposerCapability('Show Int. 1122-2024.')).toMatchObject({ invocation: { id: 'council.bill_tracker' } });
  });

  it('uses strict versioned links and refuses private generic share payloads', () => {
    for (const [kind, id] of [['notice', '20260402009'], ['bid', '20261201015']] as const) {
      const target = { kind, id };
      const hash = awardRecordHash(target)!;
      expect(hash).toBe(`#question-city-awards-v1=20261228.585cc937b837:${kind}:${id}`);
      expect(readAwardRecordHash(hash)).toEqual(target);
      expect(readAwardRecordHash(hash + ':private')).toBeUndefined();
      expect(readAwardRecordHash(hash + '&question=private')).toBeUndefined();
      expect(readAwardRecordHash(hash.replace('20261228', '20261227'))).toBeUndefined();
    }
    expect(readSharedQuestion('#question-v1=' + encodeURIComponent(JSON.stringify({ area: 'city-awards', question: awardsExample })))).toBeUndefined();
  });
});
