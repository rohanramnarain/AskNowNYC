import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { parkingBlock, parkingDay } from './data';
import { readCurbWindow } from './ParkingReply';
import { parkingBlockExample, parkingHolidayExample, parseParkingQuestion } from './query';

const folder = new URL('../../public/alternate-parking/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('PROVENANCE.json', folder), 'utf8'));
const read = (asset: string) => JSON.parse(gunzipSync(readFileSync(new URL(asset, folder))).toString('utf8'));
const calendar = read(manifest.calendar.asset);
const blocks = read(manifest.blocks.asset);
const now = new Date('2026-12-19T18:00:00Z');

describe('on-device alternate-side parking', () => {
  it('answers the 360 Adams St Christmas query from the citywide calendar alone', () => {
    expect(resolveCapability(parkingHolidayExample, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'dot.alternate_parking' },
    });
    expect(parseParkingQuestion(parkingHolidayExample, undefined, undefined, now)).toEqual({ kind: 'ready', parameters: {
      kind: 'calendar', date: '2026-12-25',
    } });
    expect(parkingDay(calendar, '2026-12-25', manifest.snapshotDate)).toMatchObject({ status: 'holiday', holidays: ['Christmas Day'] });
    expect(parkingDay(calendar, '2026-12-18', manifest.snapshotDate)).toMatchObject({ status: 'unlisted' });
    expect(parkingDay(calendar, '2028-12-25', manifest.snapshotDate)).toMatchObject({ status: 'outside' });
    expect(parseParkingQuestion('Is ASP suspended on Nov 1 or Nov 2?', undefined, undefined, now)).toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(resolveCapability('What are the alternate-side parking fines?', { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
  });

  it('shows different schedules for each verified Pacific Street curb', () => {
    const parsed = parseParkingQuestion(parkingBlockExample);
    expect(parsed.kind).toBe('ready');
    if (parsed.kind !== 'ready' || parsed.parameters.kind !== 'block') throw new Error('Missing Pacific block request');
    const result = parkingBlock(blocks, parsed.parameters, manifest.snapshotDate);
    expect(result).toMatchObject({ endpoints: ['CLINTON ST', 'COURT ST'], borough: 'Brooklyn', street: 'PACIFIC ST' });
    expect(result.curbs.map(({ side, signs }) => ({ side, window: readCurbWindow(signs[0].text), order: signs[0].orders[0] }))).toEqual([
      { side: 'N', window: 'Thursday · 9 a.m. to 10:30 a.m.', order: 'S-398092' },
      { side: 'S', window: 'Tuesday · 9 a.m. to 10:30 a.m.', order: 'S-01468434' },
    ]);
    expect(result.curbs[0].line).toBeDefined();
    expect(result.curbs[1].line).toBeDefined();
    expect(result.curbs[0].line).not.toEqual(result.curbs[1].line);

    const address = { label: '175 Pacific St, Brooklyn 11201', point: [-73.99367, 40.68941] as [number, number] };
    const fromAddress = parkingBlock(blocks, { kind: 'address', location: address }, manifest.snapshotDate);
    expect(fromAddress.curbs).toEqual(result.curbs);
  });

  it('withholds an unsupported curb instead of filling one in from nearby signs', () => {
    expect(parkingBlock(blocks, { kind: 'block', block: { borough: 'Brooklyn', street: 'PACIFIC ST', ends: ['BAY ST', 'COURT ST'] } },
      manifest.snapshotDate)).toMatchObject({ curbs: [], reason: 'block' });
    expect(readCurbWindow('NO PARKING (SANITATION BROOM SYMBOL) 7:30AM-8AM EXCEPT SUNDAY <->')).toBeUndefined();
    expect(parseParkingQuestion('Where are the street cleaning hours?')).toMatchObject({ kind: 'clarify', missing: 'address' });
    const bayStreet = parkingBlock(blocks, { kind: 'block', block: {
      borough: 'Staten Island', street: 'BAY ST', ends: ['VICTORY BLVD', 'HANNAH ST'],
    } }, manifest.snapshotDate);
    expect(bayStreet.curbs).toHaveLength(1);
    expect(bayStreet.curbs[0]).toMatchObject({ side: 'W', signs: [expect.objectContaining({ orders: ['P-01882197'] }),
      expect.objectContaining({ orders: ['P-01882197'] })] });
    expect(bayStreet.curbs[0].line).toBeUndefined();
  });
});
