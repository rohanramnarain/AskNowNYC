import { describe, expect, it } from 'vitest';
import evidence from '../../evaluation/b32/375-pearl-evidence.json';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { contractTimelineQuestion, paymentCents, parseContractTimelineQuestion, validateContractEvidence } from './contract-timeline';
import { parseBuildingRecordsQuestion } from './query';

describe('375 Pearl Street contract timeline', () => {
  it.each([
    contractTimelineQuestion,
    'Open CT1-856-20185401561',
    'Show CT185620185401561',
    'Find the DCAS contract timeline',
    'Show the Sabey Data Center Properties LLC payments',
    'Show the Sabey Data Center Properties, L.L.C. lease',
    'What was the HRA office lease at 375 Pearl Street?',
    'Show contracts at 375 Pearl St, Manhattan.',
  ])('looks up the audited contract from %s', question => {
    expect(resolveCapability(question, { area: 'laws' })).toMatchObject({ invocation: { id: 'building_records.hpd' } });
    expect(parseBuildingRecordsQuestion(question, {})).toMatchObject({ kind: 'ready', parameters: { lookup: 'contract-timeline' } });
  });

  it.each([
    'How much did the City pay for the HRA lease at 375 Pearl St, Brooklyn?',
    'What did HRA pay at 101 Post Ave, Manhattan?',
    'Show the HRA lease at 375 Pearl St, Manhattan and 101 Post Ave, Manhattan.',
    'Did City payments for CT1-856-20185401561 pay for the data center work at 375 Pearl St?',
    'Show the Sabey contracts for the NYPD lease at 375 Pearl St, Manhattan.',
    'Look up contract CT1-856-20185401562.',
    'Show City contracts at 375 Pearl St.',
    'Show the Intergate lease transfer contract.',
    'Show HRA contracts in the Bronx.',
    'How much did HRA pay under CT1-856-20185401561 in 2020?',
    'How much did HRA pay in FY2019 and FY2020?',
    'Show the DSNY lease registration at 375 Pearl St, Manhattan.',
    'Show the Department of Finance lease amendment at 375 Pearl St, Manhattan.',
    'Show the HRA furniture contract at 375 Pearl St, Manhattan.',
    'Show the office lease at 375 Pearl St, Manhattan with Sabey Data Center Properties II LLC.',
    'Show the office lease at 375 Pearl St, Manhattan with North River Properties LLC.',
    'What was the Verizon lease at 375 Pearl St, Manhattan?',
    'How much did the City pay for the lease at 375 Pearl St, Manhattan?',
    'What does the data center contract at 375 Pearl St, Manhattan say?',
    'Show the sprinkler contract at 375 Pearl St, Manhattan.',
    'Show the contract for permit M01415768-I1-GC at 375 Pearl St, Manhattan.',
    'What was recorded in version 7 of CT1-856-20185401561?',
    'How much did HRA pay monthly?',
    'What did DCAS pay under the successor contract for CT1-856-20185401561?',
    'Find the HRA office lease at 1 E 161 St, Bronx.',
    'Find the HRA office lease at 360 Adams St, Brooklyn.',
    'Find the HRA office lease at 89-17 Sutphin Blvd, Queens.',
    'Find the HRA office lease at 10 Richmond Ter, Staten Island.',
  ])('withholds the HRA timeline for %s', question => {
    expect(parseContractTimelineQuestion(question)).toMatchObject({ kind: 'unsupported' });
  });

  it('treats a typed address as authoritative and a saved place as optional context', () => {
    expect(parseContractTimelineQuestion('Show the contract timeline at this address.', '375 Pearl St, Manhattan 10038').kind).toBe('ready');
    expect(parseContractTimelineQuestion('Show contracts at 375 Pearl St, Brooklyn.', '375 Pearl St, Manhattan').kind).toBe('unsupported');
  });

  it('preserves an explicit payment fiscal year and leaves DOB and HPD questions with their existing tools', () => {
    expect(parseBuildingRecordsQuestion('How much did HRA pay in FY2020?', {})).toMatchObject({
      parameters: { lookup: 'contract-timeline', fiscalYear: '2020' },
    });
    expect(parseBuildingRecordsQuestion('What happened to the data center work at 375 Pearl St?', {
      address: { label: '375 Pearl St, Manhattan 10038', point: [-74, 40.7] },
    })).toMatchObject({ parameters: { lookup: 'permits' } });
    expect(parseBuildingRecordsQuestion('Check open HPD violations at 101 Post Ave, Manhattan', {
      address: { label: '101 Post Ave, Manhattan', point: [-74, 40.7] },
    })).toMatchObject({ parameters: { buildingId: undefined } });
    expect(suggestQuestions('Checkbook contract timeline', 'building-records').some(option => option.question === contractTimelineQuestion)).toBe(true);
  });

  it('reconciles the original and later records with the separately captured row total in cents', () => {
    expect(validateContractEvidence(evidence)).toBe(evidence);
    const [first, later] = evidence.registeredViews;
    expect(paymentCents(first.record.prime_contract_current_amount)).toBe(21112646717);
    expect(paymentCents(later.record.prime_contract_current_amount)).toBe(2413970340);
    expect(paymentCents(evidence.payments.postedAmount)).toBe(2413670326);
    expect(evidence.payments.byFiscalYear['2020']).toEqual({ rows: 24, amount: '8586075.92' });
    expect(evidence.payments.sourceQuery.rowsReturned).toBe(62);
    expect(evidence.payments.distinctDocumentIds).toBe(39);
  });

  it('rejects a different contract version, truncated payment rows and non-reconciling totals', () => {
    const changed = structuredClone(evidence);
    changed.registeredViews[1].record.prime_contract_id = 'CT185620185401562';
    expect(() => validateContractEvidence(changed)).toThrow(/versions/);
    const partial = structuredClone(evidence);
    partial.payments.sourceQuery.rowsReturned = 61;
    expect(() => validateContractEvidence(partial)).toThrow(/Incomplete payment evidence/);
    const mismatch = structuredClone(evidence);
    mismatch.payments.byFiscalYear['2020'].amount = '8586075.93';
    expect(() => validateContractEvidence(mismatch)).toThrow(/reconcile/);
    const duplicate = structuredClone(evidence);
    duplicate.payments.byFiscalYear['2020'].rows += 1;
    expect(() => validateContractEvidence(duplicate)).toThrow(/reconcile/);
    const missingVersion = structuredClone(evidence);
    missingVersion.registeredViews.pop();
    expect(() => validateContractEvidence(missingVersion)).toThrow(/Invalid lease evidence/);
  });
})
