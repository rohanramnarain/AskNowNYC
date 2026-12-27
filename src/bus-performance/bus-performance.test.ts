import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveComposerCapability } from '../capabilities/composer-routing';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { compareMonthlyBusSpeeds, searchBusPerformance, shareBusComparison, type MonthlySnapshot } from './data';
import { busExample, isBusFollowUp, parseBusQuestion } from './query';

const snapshot = JSON.parse(gunzipSync(readFileSync(new URL('../../public/bus-performance/monthly-v1.json.gz', import.meta.url))).toString('utf8')) as MonthlySnapshot;

describe('on-device bus questions', () => {
  it('distinguishes observed trip times, route speeds, and live arrivals', () => {
    const explicit = 'Compare downtown-bound B41 from 8 Av to Smith St, weekdays 7 to 10 a.m., Dec 1–19, 2025 vs Dec 1–18, 2026.';
    expect(parseBusQuestion(explicit)).toEqual({ kind: 'ready', parameters: { kind: 'corridor', direction: 0, period: 'morning' } });
    expect(parseBusQuestion(busExample)).toEqual({ kind: 'ready', parameters: { kind: 'corridor', direction: 0, period: 'morning' } });
    expect(resolveComposerCapability('When is the next M15 bus?')).toMatchObject({
      kind: 'unmatched', reason: 'handoff', source: { url: 'https://bustime.mta.info/' },
    });
    expect(resolveComposerCapability('What is the law against parking in a bus lane?')).not.toMatchObject({ invocation: { id: 'mta.bus_performance' } });
    expect(parseBusQuestion('How fast was the M15 bus in November 2026?')).toMatchObject({
      kind: 'ready', parameters: { kind: 'monthly', route: 'M15', months: ['2026-11'] },
    });
  });

  it('keeps the local B41 audit dataset out of the regular build path', async () => {
    expect(await searchBusPerformance({ kind: 'corridor', direction: 0, period: 'morning' })).toMatchObject({
      kind: 'unsupported', corridor: true,
    });
  });

  it('suggests known IDs and keeps the SBS distinction when selected', () => {
    const options = suggestQuestions('Compare bus speeds on Q44', 'neighborhood');
    expect(options[0]).toMatchObject({ area: 'bus-performance', label: 'Q44+ · Monthly bus speeds' });
    expect(parseBusQuestion(options[0].question)).toMatchObject({ kind: 'ready', parameters: { route: 'Q44', service: 'SBS' } });
  });

  it('keeps route and period while refining the previous result and sharing it', () => {
    const previous = { kind: 'corridor', direction: 1, period: 'evening' } as const;
    expect(parseBusQuestion(shareBusComparison(previous))).toEqual({ kind: 'ready', parameters: previous });
    expect(isBusFollowUp('What about the other direction?')).toBe(true);
    expect(parseBusQuestion('What about the other direction?', previous)).toEqual({
      kind: 'ready', parameters: { ...previous, direction: 0 },
    });
    expect(isBusFollowUp('Show evening rush near 360 Adams St')).toBe(false);
    const monthly = { kind: 'monthly', route: 'BX12', months: ['2026-09', '2026-11'], day: '2', peak: 'Off-Peak', service: 'SBS' } as const;
    const query = { ...monthly, months: [...monthly.months] };
    expect(parseBusQuestion(shareBusComparison(query))).toEqual({ kind: 'ready', parameters: query });
  });

  it.each([
    'How fast was the Q44 bus from Main St to Jamaica in November 2026?',
    'How fast was the B41 bus near 314 Pacific St in November 2026?',
    'How fast was the B41 bus on November 17, 2026?',
    'Did the B41 bus lanes make it faster from Flatbush Junction to Smith St?',
    'How long did the B41 take from 8 Av to Smith St at 2 p.m.?',
    'How fast was the downtown-bound M15 bus in November 2026?',
  ])('refuses to substitute a different period or place for %s', question => {
    expect(parseBusQuestion(question).kind).toBe('unsupported');
  });

  it('weights by operating hours and keeps published service groups separate', () => {
    const result = compareMonthlyBusSpeeds(snapshot, {
      kind: 'monthly', route: 'Q44', day: '1', peak: 'all', months: ['2025-11', '2026-11'],
    });
    expect(result.kind).toBe('bus-monthly');
    if (result.kind !== 'bus-monthly') return;
    expect(result.series.map(group => group.service)).toEqual(['LCL/LTD', 'SBS']);
    const sbs = result.series[1];
    expect(sbs.samples[0].mph).toBeCloseTo((59576.91369724274 + 20356.603004455566) / (6090.963894426823 + 2356.118320941925), 12);
  });

  it('does not turn missing months or route IDs with one published month into zero speeds', () => {
    const query = { kind: 'monthly', route: 'Q44', day: '1', peak: 'all', months: ['2026-11', '2026-12'] } as const;
    expect(compareMonthlyBusSpeeds(snapshot, { ...query, months: [...query.months] })).toMatchObject({ kind: 'unsupported' });
    expect(compareMonthlyBusSpeeds(snapshot, { ...query, route: 'Q999', months: ['2026-11'] })).toMatchObject({ kind: 'unsupported' });
    const retired = compareMonthlyBusSpeeds(snapshot, { ...query, route: 'T113', day: '2', months: ['2025-11', '2026-11'] });
    expect(retired).toMatchObject({ kind: 'bus-monthly', series: [{ samples: [{ mph: expect.any(Number) }, { month: '2026-11' }] }] });
    if (retired.kind === 'bus-monthly') expect(retired.series[0].samples[1].mph).toBeUndefined();
  });
});
