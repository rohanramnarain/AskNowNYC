import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { publicShareReplay, readSharedQuestion } from '../shared-question';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { clock, nearbyOpenStreets, windowsOn, type Corridor } from './data';
import { openStreetsExample, parseOpenStreetsQuestion } from './query';

const base = new URL('../../public/open-streets/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('PROVENANCE.json', base), 'utf8'));
const corridors: Corridor[] = JSON.parse(gunzipSync(readFileSync(new URL(manifest.asset, base))).toString('utf8'));
const location = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] as [number, number] };
const friday = '2026-12-18';

describe('Open Streets snapshot', () => {
  it('has unique approved listings and verified map lines in every borough', () => {
    expect(corridors).toHaveLength(193);
    expect(new Set(corridors.map(row => row.id)).size).toBe(193);
    expect([...new Set(corridors.map(row => row.borough))].sort()).toEqual(['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']);
    for (const row of corridors) {
      expect(row.lines.length, row.id).toBeGreaterThan(0);
      expect(row.hours?.some(day => day.length), row.id).toBe(true);
    }
  });

  it('finds the exact Willoughby block and hours, separately from the school-dependent closure', () => {
    const nearby = nearbyOpenStreets(corridors, { location, date: friday });
    const willoughby = nearby[0];
    expect(willoughby).toMatchObject({ id: '3f27fb3a', street: 'Willoughby Street', fromStreet: 'Pearl Street',
      toStreet: 'Jay Street', closure: 'full', segments: ['0024200'],
      windows: [{ hours: [420, 1020, null], previousDay: false }] });
    expect(willoughby.distance * 1609.344).toBeCloseTo(199, -1);
    expect(nearby.find(row => row.id === '6bb66f5e')).toMatchObject({ street: 'Pearl Street', closure: 'school' });
    expect(clock(420)).toBe('7 a.m.');
    expect(clock(1020)).toBe('5 p.m.');
  });

  it('keeps a nearby listing with missing hours without inventing a schedule', () => {
    const corridor = corridors.find(row => row.id === '3f27fb3a')!;
    const unknown = { ...corridor, hours: null };
    expect(nearbyOpenStreets([unknown], { location, date: friday })).toMatchObject([{ hours: null, windows: [] }]);
    expect(nearbyOpenStreets([unknown], { location, date: '2027-01-01' })).toEqual([]);
  });

  it('honors abbreviated Sundays and skips verified public schools during citywide recess', () => {
    const penn = corridors.find(row => row.id === '79c09b7a')!;
    expect(windowsOn(penn, '2026-12-20')).toEqual([{ hours: [780, 870, 'Recess'], previousDay: false }]);
    expect(windowsOn(penn, '2026-12-19')).toEqual([]);
    const bathgate = corridors.find(row => row.id === '4c3e7307')!;
    expect(bathgate.publicSchool).toBe('10X059');
    const search = (date: string) => nearbyOpenStreets(corridors, {
      location: { label: '2185 Bathgate Ave, Bronx', point: [-73.89342, 40.85307] }, date,
    }, manifest.publicSchoolClosures).some(row => row.id === bathgate.id);
    expect(search('2026-12-14')).toBe(true);
    expect(search('2026-12-28')).toBe(false);
    expect(search('2027-01-04')).toBe(true);
    const brooklyn = nearbyOpenStreets(corridors, { location, date: '2026-12-28' }, manifest.publicSchoolClosures);
    expect(brooklyn.map(row => row.id)).toContain('6bb66f5e'); // Brooklyn Friends uses its own calendar.
  });

  it('checks the weekday and inclusive season and keeps overnight spillover on the right day', () => {
    const willoughby = corridors.find(row => row.id === '3f27fb3a')!;
    expect(windowsOn(willoughby, '2026-04-14')).toEqual([]);
    expect(windowsOn(willoughby, '2026-04-15')).toHaveLength(1);
    expect(windowsOn(willoughby, '2026-12-19')).toEqual([]);
    expect(windowsOn(willoughby, '2026-12-31')).toHaveLength(1);
    expect(windowsOn(willoughby, '2027-01-01')).toEqual([]);
    const overnight = corridors.find(row => row.id === 'b943f5eb')!;
    expect(windowsOn(overnight, '2026-08-29')).toEqual([{ hours: [600, 1740, null], previousDay: false }]);
    expect(windowsOn(overnight, '2026-08-30')).toEqual([{ hours: [600, 1740, null], previousDay: true }]);
    expect(windowsOn(overnight, '2026-08-31')).toEqual([]);
  });
});

describe('Open Streets in the composer', () => {
  it('discovers the tool, asks for missing facts, and keeps the date after the address', () => {
    expect(resolveCapability(openStreetsExample, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id: 'dot.open_streets' } });
    expect(suggestQuestions('open stre', 'neighborhood')[0]?.area).toBe('open-streets');
    expect(parseOpenStreetsQuestion(openStreetsExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseOpenStreetsQuestion('Open Streets near 360 Adams St, Brooklyn 11201', location))
      .toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(parseOpenStreetsQuestion('Which Open Streets are near 360 Adams St, Brooklyn 11201 on Dec 18?', location,
      undefined, new Date('2026-12-14T15:00:00Z'))).toMatchObject({ kind: 'ready', parameters: { location, date: friday } });
    expect(parseOpenStreetsQuestion('Open Streets near 360 Adams St on Feb 30, 2026', location))
      .toMatchObject({ kind: 'clarify', missing: 'date' });
  });

  it('preserves the date in shared links and removes the address by default', () => {
    const replay = { area: 'open-streets', date: friday, question: openStreetsExample, place: location } as const;
    const sanitized = publicShareReplay({ replay });
    expect(sanitized).toMatchObject({ edit: true, date: friday });
    expect(sanitized.question).not.toMatch(/360 Adams/);
    expect(sanitized.place).toBeUndefined();
    const read = (value: unknown) => readSharedQuestion('#question-v1=' + encodeURIComponent(JSON.stringify(value)));
    expect(read(sanitized)).toEqual(sanitized);
    expect(read(replay)).toEqual(replay);
    expect(read({ ...replay, date: '2026-02-30' })).toBeUndefined();
  });
});
