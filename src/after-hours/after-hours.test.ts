import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { dobPermitUrl, lookupAfterHours, type AfterHoursSnapshot } from './data';
import { parseAfterHoursQuestion } from './query';

const manifest = JSON.parse(readFileSync('public/after-hours/PROVENANCE.json', 'utf8'));
const asset = readFileSync(`public/after-hours/${manifest.file}`);
const snapshot: AfterHoursSnapshot = JSON.parse(gunzipSync(asset).toString());
const location = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] as [number, number] };
const question = 'Were there after-hours construction permits near 360 Adams St on November 28?';
const now = new Date('2026-12-13T16:00:00Z');

describe('DOB after-hours permits', () => {
  it('routes permit lookups to the map while leaving construction rules in law search', () => {
    expect(resolveCapability(question, { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: 'after_hours.permits' } });
    expect(resolveCapability('360 Adams St on November 28', { area: 'after-hours' })).toMatchObject({ kind: 'ready', invocation: { id: 'after_hours.permits' } });
    expect(resolveCapability('What hours is after-hours construction allowed in NYC?', { area: 'laws' })).toMatchObject({ kind: 'ready', invocation: { id: expect.stringMatching(/^law\./) } });
  });

  it('finds permits that allowed specific work and leaves questions about the rules in law search', () => {
    const request = 'Which after-hours permits allowed overnight construction near 350 5 Ave, Manhattan, on Dec 8, 2026?';
    expect(resolveCapability(request, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'after_hours.permits' } });
    expect(parseAfterHoursQuestion(request, { address: location }, now))
      .toMatchObject({ kind: 'ready', parameters: { overnight: true, date: '2026-12-08' } });
    expect(resolveCapability('What work is allowed by an after-hours permit?', { area: 'laws' }))
      .toMatchObject({ invocation: { id: expect.stringMatching(/^law\./) } });
  });

  it.each([
    'Find the permits for overnight building work around 350 5 Ave on December 8, 2026.',
    'Find permits for site work overnight near 350 5 Ave on December 8, 2026.',
  ])('uses the overnight filter for %s', request => {
    expect(resolveCapability(request, { area: 'neighborhood', assumePlaceLookup: false })).toMatchObject({ invocation: { id: 'after_hours.permits' } });
    const address = { label: '350 5 Ave, Manhattan 10118', point: [-73.98485, 40.74838] as [number, number] };
    const parsed = parseAfterHoursQuestion(request, { address }, now);
    expect(parsed).toMatchObject({ kind: 'ready', parameters: { overnight: true, date: '2026-12-08', location: address } });
    if (parsed.kind !== 'ready') throw new Error('Expected an overnight permit request');
    const result = lookupAfterHours(snapshot, manifest.sourceUpdatedAt, parsed.parameters);
    if (result.kind !== 'permits') throw new Error('Expected permit results');
    expect(result.matches.flatMap(site => site.windows.map(([id]) => id))).toContain('M2088210');
  });

  it('asks for a missing address, date or time and accepts a date clarification', () => {
    expect(parseAfterHoursQuestion(question, {}, now)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseAfterHoursQuestion('Show AHVs near 360 Adams St', { address: location }, now)).toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(parseAfterHoursQuestion('AHVs near 360 Adams St on November 31', { address: location }, now)).toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(parseAfterHoursQuestion('AHVs near 360 Adams St on November 28 or November 29', { address: location }, now)).toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(parseAfterHoursQuestion(`${question.slice(0, -1)} at 7`, { address: location }, now)).toMatchObject({ kind: 'clarify', missing: 'time' });
    expect(parseAfterHoursQuestion('Show AHVs near 360 Adams St', { address: location, date: '2026-11-28' }, now))
      .toMatchObject({ kind: 'ready', parameters: { date: '2026-11-28', location } });
    expect(parseAfterHoursQuestion(`${question.slice(0, -1)} at 7:05 a.m.?`, { address: location }, now))
      .toMatchObject({ kind: 'ready', parameters: { date: '2026-11-28', time: '07:05' } });
    expect(parseAfterHoursQuestion('Show AHVs near 360 Adams St today', { address: location }, new Date('2026-12-13T02:00:00Z')))
      .toMatchObject({ kind: 'ready', parameters: { date: '2026-12-12' } });
  });

  it('verifies the pinned asset and the permit at 360 Adams St', () => {
    expect(createHash('sha256').update(asset).digest('hex')).toBe(manifest.sha256);
    expect(snapshot.sites).toHaveLength(1878);
    expect(snapshot.sites.reduce((total, site) => total + site[4].length, 0)).toBe(38107);
    const result = lookupAfterHours(snapshot, manifest.sourceUpdatedAt, { location, date: '2026-11-28' });
    expect(result.kind).toBe('permits');
    if (result.kind !== 'permits') return;
    expect(result.matches).toHaveLength(6);
    expect(result.matches[0].windows).toContainEqual(['B5770017', '2026-11-28T07:00:00.000', '2026-11-28T17:00:00.000']);
    expect(dobPermitUrl('B5770017')).toBe('https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=B5770017');
  });

  it('preserves an overnight window past midnight and excludes its exact closing instant', () => {
    const midtown = { label: '350 5 Ave, Manhattan 10118', point: [-73.98485, 40.74838] as [number, number] };
    function permits(time: string) {
      const result = lookupAfterHours(snapshot, manifest.sourceUpdatedAt, { location: midtown, date: '2026-12-08', time });
      return result.kind === 'permits' ? result.matches.flatMap(site => site.windows.map(([permit]) => permit)) : [];
    }
    expect(permits('00:00')).toContain('M2088210');
    expect(permits('01:59')).toContain('M2088210');
    expect(permits('02:00')).not.toContain('M2088210');
  });

  it('routes nighttime permits to after-hours lookup and filters for the selected date', () => {
    const draft = 'Show permits for overnight construction at 360 Adams St, Brooklyn.';
    expect(resolveCapability(draft, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'after_hours.permits' } });
    expect(resolveCapability('Where can I find overnight work?', { area: 'laws' })).not.toMatchObject({ invocation: { id: 'after_hours.permits' } });
    expect(parseAfterHoursQuestion(draft, { address: location }, now)).toMatchObject({ kind: 'clarify', missing: 'date' });
    const overnight = parseAfterHoursQuestion(draft, { address: location, date: '2026-11-28' }, now);
    expect(overnight).toMatchObject({ kind: 'ready', parameters: { overnight: true } });
    if (overnight.kind !== 'ready') throw new Error('Expected an overnight range');
    const result = lookupAfterHours(snapshot, manifest.sourceUpdatedAt, overnight.parameters);
    expect(result.kind === 'permits' && result.matches.flatMap(site => site.windows.map(([permit]) => permit))).not.toContain('B5770017');
    const midtown = { label: '350 5 Ave, Manhattan 10118', point: [-73.98485, 40.74838] as [number, number] };
    const nighttime = lookupAfterHours(snapshot, manifest.sourceUpdatedAt, { location: midtown, date: '2026-12-08', overnight: true });
    expect(nighttime.kind === 'permits' && nighttime.matches.flatMap(site => site.windows.map(([permit]) => permit))).toContain('M2088210');
  });

  it('uses the nighttime filter for a plain-language night construction request', () => {
    const question = 'At 350 5 Ave, look up permits for night construction on Dec 8, 2026.';
    const midtown = { label: '350 5 Ave, Manhattan', point: [-73.98485, 40.74838] as [number, number] };
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'after_hours.permits' } });
    expect(parseAfterHoursQuestion(question, { address: midtown }, now))
      .toMatchObject({ kind: 'ready', parameters: { overnight: true, date: '2026-12-08' } });
    expect(resolveCapability('Find a night work job in Brooklyn', { area: 'neighborhood' }))
      .not.toMatchObject({ invocation: { id: 'after_hours.permits' } });
  });

  it('distinguishes a valid empty result from unavailable coverage', () => {
    const queens = { label: '79-50 Bell Blvd, Queens 11364', point: [-73.75557, 40.73453] as [number, number] };
    expect(lookupAfterHours(snapshot, manifest.sourceUpdatedAt, { location: queens, date: '2026-11-28' })).toMatchObject({ kind: 'permits', matches: [] });
    expect(lookupAfterHours(snapshot, manifest.sourceUpdatedAt, { location: queens, date: '2026-12-13' })).toMatchObject({ kind: 'outside-window' });
  });
});
