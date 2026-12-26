import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { matchingSeats, searchSeatingSnapshot, seatingPoints, seatingRecord, seatingStatus, seatingType, type SeatingSnapshot } from './data';
import { parseSeatingQuestion, seatingExample } from './query';

const folder = new URL('../../public/public-seating/', import.meta.url);
const { asset } = JSON.parse(readFileSync(new URL('PROVENANCE.json', folder), 'utf8')) as { asset: string };
const snapshot = JSON.parse(gunzipSync(readFileSync(new URL(asset, folder))).toString('utf8')) as SeatingSnapshot;
const location: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] };

describe('DOT seating lookup', () => {
  it('uses the same routing for the typed question and its suggestion', () => {
    const draft = suggestQuestions('backed benches', 'neighborhood')[0];
    expect(draft).toMatchObject({ area: 'public-seating', question: expect.stringContaining('bench with a back') });
    for (const question of [seatingExample, draft.question.replace('[NYC address]', location.label),
      'Show me seats with backs near 360 Adams St']) {
      expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({
        kind: 'ready', invocation: { id: 'dot.public_seating' },
      });
      expect(parseSeatingQuestion(question, location)).toMatchObject({ kind: 'ready', parameters: { backed: true, location } });
    }
    expect(resolveCapability('360 Adams St, Brooklyn', { area: 'public-seating' })).toMatchObject({
      kind: 'ready', invocation: { id: 'dot.public_seating' },
    });
    expect(parseSeatingQuestion('Where can I sit near 360 Adams St?')).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(resolveCapability('What law applies to public benches?', { area: 'public-seating' })).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
  });

  it('keeps the closer untyped site visible and ranks 212 Montague Street first with the backed filter', () => {
    const result = searchSeatingSnapshot(snapshot, { location, backed: true });
    const closest = matchingSeats(result, false)[0];
    expect(closest).toMatchObject({ id: 'SEAT.2023.0524', label: 'Adams Street', subtype: null, installed: false });
    expect(closest.distance).toBeCloseTo(.0513, 4);
    expect(seatingType(closest.subtype)).toBe('Seat type unknown');
    expect(seatingStatus(closest.installed)).toBe('Installation unverified');
    const backed = matchingSeats(result, true);
    expect(backed[0]).toMatchObject({ id: 'SEAT.2026.0840', label: '212 Montague Street', subtype: 'BACKED 2.0', installed: true });
    expect(backed[0].distance).toBeCloseTo(.0895, 4);
    expect(backed.some(({ id }) => id === closest.id)).toBe(false);
    expect(seatingRecord(backed[0].id)).toBe('https://data.cityofnewyork.us/resource/esmy-s8q5.json?siteid=SEAT.2026.0840');
  });

  it('keeps separate site IDs at a shared map point and tolerates no nearby records', () => {
    const result = searchSeatingSnapshot(snapshot, { location, backed: false });
    const [first, second] = result.nearby;
    expect(seatingPoints([first, { ...second, point: first.point }])[0].seats.map(({ id }) => id)).toEqual([first.id, second.id]);
    expect(searchSeatingSnapshot(snapshot, { location: { ...location, point: [0, 0] }, backed: false }).nearby).toEqual([]);
  });
});
