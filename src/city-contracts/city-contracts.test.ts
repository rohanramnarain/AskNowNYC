import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveComposerCapability, shouldPreviewTool } from '../capabilities/composer-routing';
import { readSharedQuestion } from '../shared-question';
import { contractsPath, lookupContracts, type ContractCatalog } from './data';
import { contractsExample, contractsTopicExample, isCityContractQuestion } from './query';
import { contractRecordHash, readContractRecordHash } from './record-link';

const catalog: ContractCatalog = JSON.parse(gunzipSync(readFileSync(new URL(`../../public${contractsPath}`, import.meta.url))).toString());
const at = new Date('2026-12-28T20:00:00Z');
const lookup = (question: string, id?: string, date = at) => lookupContracts(catalog, question, id, date);

describe('City Record contract opportunities', () => {
  it('finds the Queens PIN with a submission deadline and a separate opening', () => {
    expect(lookup(contractsExample).selected).toMatchObject({ id: '20261201015', pin: '84627B0037',
      due: '2026-12-29T10:30', opening: '2026-12-29T11:30', passportId: '39202' });
    expect(lookup(contractsTopicExample).matches.map(row => row.pin)).toContain('84627B0037');
    expect(lookup('Are there any City bids for tree planting in Queens, and when are they due?').matches.map(row => row.pin))
      .toContain('84627B0037');
  });

  it('returns a verified extension by PIN while preserving the exact original notice', () => {
    expect(lookup('Was bid 004202700003 extended?')).toMatchObject({ selected: { id: '20260923001', due: '2026-10-30T17:00' },
      related: { id: '20260811020', due: '2026-09-30T17:00' } });
    expect(lookup('', '20260811020')).toMatchObject({ selected: { id: '20260811020', supersededBy: '20260923001' },
      related: { id: '20260923001' } });
    expect(lookup('City bid 85626B0010').selected).toMatchObject({ noticeLabel: 'extension', due: '2027-01-14T10:00' });
  });

  it('keeps cancelled records findable without offering their deadlines as upcoming', () => {
    expect(lookup('Was City bid 85726B0064 cancelled?').selected).toMatchObject({ noticeLabel: 'cancelled', id: '20260710019' });
    expect(lookup('City bid 522189').selected).toMatchObject({ noticeLabel: 'cancelled', id: '20261124040', due: '2027-01-04T11:00' });
    expect(lookup('Find open City bids for Breukelen-Sheepshead.', undefined, at).total).toBe(0);
    expect(lookup('Find open City bids for tree planting in Queens.', undefined, new Date('2026-12-29T15:31:00Z')).total).toBe(0);
  });

  it('still opens a notice with no published deadline and omits it from upcoming results', () => {
    const notice = catalog.notices.find(row => row.id === '20261201015')!;
    const fixture = { ...catalog, notices: [{ ...notice, due: undefined }] };
    const exact = lookupContracts(fixture, '', notice.id, at);
    expect(exact.selected?.id).toBe(notice.id);
    expect(exact.selected?.due).toBeUndefined();
    expect(lookupContracts(fixture, 'Find open City bids for tree planting in Queens.', undefined, at).total).toBe(0);
  });

  it('keeps distinct jobs with a reused PIN and refuses missing exact notices', () => {
    const ambiguous = lookup('Find City bid 26202503.');
    expect(ambiguous.selected).toBeUndefined();
    expect(ambiguous.matches.map(row => row.id)).toEqual(['20260825004', '20260825035']);
    expect(lookup('', '99999999999').message).toMatch(/exact City Record notice is unavailable/);
  });

  it('previews a completed bid ID and preserves the adjacent tool routes', () => {
    for (const question of [contractsExample, '84627B0037', '20261201015', 'Was City bid 85726B0064 cancelled?']) {
      const resolved = resolveComposerCapability(question);
      expect(resolved).toMatchObject({ kind: 'ready', invocation: { id: 'dcas.contract_opportunities' } });
      expect(shouldPreviewTool(question, resolved)).toBe(true);
    }
    expect(resolveComposerCapability('Show Int. 1122-2024.')).toMatchObject({ invocation: { id: 'council.bill_tracker' } });
    expect(resolveComposerCapability('Which hearings were published in the City Record?')).toMatchObject({ invocation: { id: 'dcas.public_hearings' } });
    expect(isCityContractQuestion('What procurement rules does NYC have?')).toBe(false);
  });

  it('shares only the notice ID and refuses a question-bearing payload', () => {
    const link = contractRecordHash('20261201015');
    expect(link).toBe('#question-city-contract-v1=20261201015');
    expect(readContractRecordHash(link!)).toBe('20261201015');
    expect(readContractRecordHash(link + '&question=private')).toBeUndefined();
    expect(readSharedQuestion('#question-v1=' + encodeURIComponent(JSON.stringify({ area: 'city-contracts', question: contractsExample })))).toBeUndefined();
  });
});
