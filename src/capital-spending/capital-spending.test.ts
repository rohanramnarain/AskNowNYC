import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import councilAsset from '../capital-funding/asset.json';
import type { CapitalSnapshot } from '../capital-funding/data';
import timelineAsset from '../capital-timeline/asset.json';
import type { TimelineDirectory } from '../capital-timeline/data';
import { mckinleyProjectId } from '../capital-timeline/query';
import { resolveCapability } from '../capabilities/registry';
import asset from './asset.json';
import { findCapitalSpending, indexCapitalSpending, spendingCitation, type SpendingSnapshot } from './data';
import { bronxSpendingQuestion, mckinleySpendingQuestion, spendingAddressDraft } from './query';
import { readSpendingRecordHash, spendingRecordHash } from './record-link';

const read = <T>(path: string): T => JSON.parse(gunzipSync(readFileSync('public/' + path)).toString());
const index = indexCapitalSpending(read<SpendingSnapshot>('capital-spending/' + asset.file));
const directory = read<TimelineDirectory>('capital-timeline/' + timelineAsset.projects.file);
const council = read<CapitalSnapshot>('capital-funding/' + councilAsset.file);
const mckinley: MapLocation = { label: '6802 Fort Hamilton Pkwy, Brooklyn 11219', point: [-74.0118, 40.62913] };
const bronx = { agency: 'DCAS', id: 'E21-0006' };
const find = (question: string, lookup?: Parameters<typeof findCapitalSpending>[2]) =>
  findCapitalSpending(index, question, lookup, directory, council);

describe('reported capital spending', () => {
  it('hands off McKinley by published Planning alias and preserves the zero total and blank annual field', () => {
    const reply = find('Show reported capital spending for this project.', { target: { kind: 'planning', id: mckinleyProjectId } });
    expect(reply).toMatchObject({ kind: 'capital-spending', financialDate: '2026-05-18',
      project: { key: { agency: 'BPL', id: 'LBM27MPOH' }, budget: 2000000, spent: 0, years: [[2027, 2000000, 2000000, 0, null]] },
      points: [{ verified: true, point: mckinley.point }], adopted: { project: { subId: 'LB CC0719' } } });
    expect(find(mckinleySpendingQuestion)).toMatchObject({ kind: 'capital-spending', project: { spent: 0 } });
    expect(find(spendingAddressDraft.replace('near [NYC address]', `at ${mckinley.label}`), { address: mckinley }))
      .toMatchObject({ kind: 'capital-spending', project: { key: { agency: 'BPL', id: 'LBM27MPOH' } } });
  });

  it('finds the Bronx Library by name, short ID and exact public key and leaves it unpinned', () => {
    for (const input of [bronxSpendingQuestion, 'Show FY2026 spending for FMS project DCAS / E21-0006.',
      'How much did the City spend on E21-0006 in fiscal year 2026?', 'Capital spending for project 856E21-0006 in FY2026']) {
      const reply = find(input);
      expect(reply).toMatchObject({ kind: 'capital-spending', requestedYear: 2026, points: [],
        project: { key: bronx, budget: 8276627, spent: 4269340 } });
      if (reply.kind !== 'capital-spending') throw new Error('Expected spending record');
      expect(reply.project.years.find(row => row[0] === 2026)).toEqual([2026, 0, 0, 0, 4269340]);
    }
    expect(spendingCitation(bronx, 'fiscal', 2026)).toBe('https://data.cityofnewyork.us/resource/gyhf-rsr3.json?reporting_period=202609&managing_agency=DCAS&fms_id=E21-0006&fiscal_year=2026');
    expect(spendingCitation(bronx, 'project')).toBe('https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DCAS&fms_id=E21-0006');
  });

  it('asks which agency owns an ambiguous ID and keeps the repeated Hillview schedules under one financial total', () => {
    expect(find('Capital spending on FMS project ACEDOE211')).toMatchObject({ kind: 'spending-choices', total: 2,
      projects: expect.arrayContaining([expect.objectContaining({ key: { agency: 'DCAS', id: 'ACEDOE211' } }),
        expect.objectContaining({ key: { agency: 'DOE', id: 'ACEDOE211' } })]) });
    expect(find('Show spending for FMS project DOE / ACEDOE211')).toMatchObject({ kind: 'capital-spending',
      project: { key: { agency: 'DOE', id: 'ACEDOE211' }, spent: 1699707, years: [] } });
    expect(find('Show spending on FMS project DEP / C519')).toMatchObject({ kind: 'capital-spending',
      project: { spent: 231005377, schedules: expect.arrayContaining([
        expect.arrayContaining(['568']), expect.arrayContaining(['569']),
      ]) } });
    expect(find('Show spending on FMS project DOE / E21-0006')).toMatchObject({ kind: 'unsupported' });
    expect(find('Show spending on FMS project ZZZ9999')).toMatchObject({ kind: 'unsupported' });
    expect(find('How much has NYC spent on FMS project DDC / "BBJ-M"?')).toMatchObject({ kind: 'capital-spending',
      project: { key: { agency: 'DDC', id: 'BBJ-M' }, spent: 355124541 } });
    expect(find('How much has NYC spent on FMS project DCAS / "MICROH M"?')).toMatchObject({ kind: 'capital-spending',
      project: { key: { agency: 'DCAS', id: 'MICROH M' } } });
    expect(find('Show spending for capital projects near 6802 Fort Hamilton Pkwy')).toMatchObject({ kind: 'unsupported' });
  });

  it('routes spending without taking over Council designations, OMB plans, leases or legal citations', () => {
    for (const question of [mckinleySpendingQuestion, bronxSpendingQuestion, 'Show capital spending on project 856E21-0006.', 'How much did NYC spend on E21-0006?',
      spendingAddressDraft.replace('[NYC address]', mckinley.label)]) {
      expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'operations.capital_spending' } });
    }
    const routes = [
      ['How much capital funding did the Council adopt for McKinley Park Library?', 'council.capital_funding'],
      ['How did planned commitments for capital budget line P D018 change?', 'omb.capital_timeline'],
      ['Show Checkbook lease payments for contract CT1-856-20185401561 at 375 Pearl St.', 'building_records.hpd'],
      ['Find DPR capital projects near 360 Adams St, Brooklyn.', 'parks.capital_projects'],
      ['Explain NYC Administrative Code § 23-314.', 'law.search'],
    ];
    for (const [question, id] of routes) expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id } });
  });

  it('shares only the source agency, exact ID and snapshot version', () => {
    const link = spendingRecordHash(bronx);
    expect(link).toBe('#question-capital-spending-v1=202609.0a5061f2bf61:DCAS:E21-0006');
    expect(readSpendingRecordHash(link)).toEqual(bronx);
    expect(readSpendingRecordHash(link.replace('202609', '202605'))).toBeUndefined();
    expect(readSpendingRecordHash(link + '?address=6802')).toBeUndefined();
    expect(readSpendingRecordHash(spendingRecordHash({ agency: 'DOT', id: 'B&G/22' }))).toEqual({ agency: 'DOT', id: 'B&G/22' });
  });
});
