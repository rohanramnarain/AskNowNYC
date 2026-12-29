import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import fundingAsset from '../capital-funding/asset.json';
import { capitalCitation, type CapitalSnapshot } from '../capital-funding/data';
import { resolveCapability } from '../capabilities/registry';
import asset from './asset.json';
import { comparisonYears, findCapitalTimeline, timelineLineCitation, timelineReviewCitation, type TimelineDirectory, type TimelinePlans } from './data';
import { mckinleyFundingId, timelineExample, timelineLibraryExample } from './query';
import { readTimelineRecordHash, timelineRecordHash } from './record-link';

const read = <T>(path: string): T => JSON.parse(gunzipSync(readFileSync('public/' + path)).toString());
const plans = read<TimelinePlans>('capital-timeline/' + asset.lines.file);
const directory = read<TimelineDirectory>('capital-timeline/' + asset.projects.file);
const council = read<CapitalSnapshot>('capital-funding/' + fundingAsset.file);
const find = (question: string, detail?: Parameters<typeof findCapitalTimeline>[4]) =>
  findCapitalTimeline(plans, directory, council, question, detail);

describe('capital funding timeline', () => {
  it('compares identical year columns across the two P D018 releases', () => {
    const found = find(timelineExample);
    expect(found).toMatchObject({ kind: 'capital-timeline', target: { kind: 'line', id: 'PD018' }, label: 'P D018' });
    if (found.kind !== 'capital-timeline') throw new Error('Expected P D018');
    expect(comparisonYears(found.lineRows[0])).toEqual([
      { year: 2027, before: 907000, after: 12988000, delta: 12081000 },
      { year: 2028, before: 11140000, after: 3135000, delta: -8005000 },
      { year: 2029, before: 83865000, after: 6779000, delta: -77086000 },
      { year: 2030, before: 51690000, after: 162476000, delta: 110786000 },
    ]);
    expect(timelineLineCitation('PD018', 0)).toMatch(/com5-26c\.pdf#page=20$/);
    expect(timelineLineCitation('PD018', 1)).toMatch(/ccp-09-26c\.pdf#page=18$/);
  });

  it('preserves the separate adopted McKinley record, both OMB project lines, and verified branch point', () => {
    const result = find('Show the capital funding timeline for this record.', { target: { kind: 'funding', id: mckinleyFundingId } });
    expect(result).toMatchObject({
      kind: 'capital-timeline', code: 'LBD104', adopted: { project: { subId: 'LB CC0719', amounts: [1000000, 0] } },
      reviewed: [
        ['038LBM27MPOH', 'LBK001', 20260512, '2027-06', 1000000, 508, 'CONS 001'],
        ['038LBM27MPOH', 'LBD104', 20260928, '2027-06', 1000000, 477, 'CONS 002'],
        ['038LBM27MPOH', 'LBK001', 20260928, '2027-06', 1000000, 480, 'CONS 001'],
      ],
      points: [{ verified: true, point: [-74.0118, 40.62913] }],
    });
    if (result.kind !== 'capital-timeline' || !result.adopted) throw new Error('Expected linked Council evidence');
    expect(capitalCitation(result.adopted.source, result.adopted.project)).toMatch(/\.pdf#page=48$/);
    expect(timelineReviewCitation(20260928, 477)).toMatch(/ccp-09-26b\.pdf#page=477$/);
    expect(timelineReviewCitation(20260512, 508)).toMatch(/com5-26b\.pdf#page=508$/);
    expect(timelineLineCitation('LBD104', 1)).toMatch(/ccp-09-26b\.pdf#page=476$/);
    expect(comparisonYears(result.lineRows[0])[0]).toMatchObject({ before: 15742000, after: 26341000 });
  });

  it('finds a project by name and by a verified address without treating a house number as a budget line', () => {
    expect(find(timelineLibraryExample)).toMatchObject({ kind: 'capital-timeline', code: 'LBD104' });
    expect(find('Did the City move the funding for the McKinley Park Library renovation to a later year?'))
      .toMatchObject({ kind: 'capital-timeline', code: 'LBD104' });
    expect(find('Look up the funding timeline for p d018.')).toMatchObject({ kind: 'capital-timeline', code: 'PD018' });
    const address = { label: '6802 Fort Hamilton Pkwy, Brooklyn 11219', point: [-74.0118, 40.62913] as [number, number] };
    const nearby = find('Find capital project funding timelines near ' + address.label + '.', { address });
    expect(nearby).toMatchObject({ kind: 'capital-timeline-choices', choices: expect.arrayContaining([
      expect.objectContaining({ target: { kind: 'project', id: '038LBM27MPOH' } }),
    ]) });
  });

  it('distinguishes a missing release row from zero and checks an unresolved address', () => {
    const onlySeptember = plans.rows.find(row => !row[4] && row[5]?.includes(0));
    expect(onlySeptember).toBeDefined();
    expect(comparisonYears(onlySeptember!).some(year => year.before === undefined && year.after === 0 && year.delta === undefined)).toBe(true);
    expect(find('Find capital project funding timelines near 6802 Fort Hamilton Pkwy.')).toMatchObject({ kind: 'unsupported' });
  });

  it.each([
    timelineExample,
    timelineLibraryExample,
    'Did the City move the funding for the McKinley Park Library renovation to a later year?',
    'Compare capital plans for P D018.',
    'Look up the funding timeline for p d018.',
  ])('routes timeline intent for %s', question => {
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'omb.capital_timeline' } });
  });

  it('keeps adopted amounts and Parks construction progress on their existing routes', () => {
    expect(resolveCapability('How much FY2027 capital funding did the Council adopt for McKinley Park Library?', { area: 'neighborhood' }))
      .toMatchObject({ invocation: { id: 'council.capital_funding' } });
    expect(resolveCapability('Find DPR capital projects near 360 Adams St, Brooklyn.', { area: 'neighborhood' }))
      .toMatchObject({ invocation: { id: 'parks.capital_projects' } });
  });

  it('accepts only public record IDs in a share pinned to the exact pair of releases', () => {
    const target = { kind: 'project', id: '801B&GCMETRO', line: 'PD018' } as const;
    const hash = timelineRecordHash(target);
    expect(hash).toContain('20260512.20260928:project:');
    expect(readTimelineRecordHash(hash)).toEqual(target);
    expect(readTimelineRecordHash(hash + '&address=private')).toBeUndefined();
    expect(readTimelineRecordHash(hash.replace('20260512', '20250212'))).toBeUndefined();
    expect(readTimelineRecordHash(timelineRecordHash({ kind: 'funding', id: mckinleyFundingId }))).toEqual({
      kind: 'funding', id: mckinleyFundingId,
    });
  });
});
