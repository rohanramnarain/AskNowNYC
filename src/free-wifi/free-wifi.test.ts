import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { publicShareReplay, readSharedQuestion, type SharedQuestion } from '../shared-question';
import { lookupFreeWifi } from './data';
import { parseFreeWifiQuestion, wifiDraft } from './query';

const location = { point: [-73.98921, 40.6939] as [number, number], label: '360 Adams St, Brooklyn 11201' };
type WifiSnapshot = Parameters<typeof lookupFreeWifi>[0];
const { file } = JSON.parse(readFileSync('public/free-wifi/PROVENANCE.json', 'utf8')) as { file: string };
const snapshot = JSON.parse(gunzipSync(readFileSync(`public/free-wifi/${file}`)).toString()) as WifiSnapshot;
const reported = '2026-11-30T21:00:00';
const fixture: WifiSnapshot = {
  schema: 1, source: 'n6c5-95xh', generatedOn: reported, sites: [
    ['repair', 'Brooklyn', 'Repair kiosk', null, null, -73.98921, 40.6939, 'Repair', 'up', reported],
    ['down', 'Brooklyn', 'Wi-Fi down', null, null, -73.98921, 40.6939, 'Live', 'down', reported],
    ['unknown', 'Brooklyn', 'Wi-Fi unknown', null, null, -73.98921, 40.6939, 'Live', null, null],
    ['stale', 'Brooklyn', 'Old poll', null, null, -73.98921, 40.6939, 'Live', 'up', '2026-11-29T20:59:59'],
    ['future', 'Brooklyn', 'Future poll', null, null, -73.98921, 40.6939, 'Live', 'up', '2026-12-01T05:00:00'],
    ['at-cutoff', 'Brooklyn', 'Last day', null, null, -73.987, 40.693, 'Live', 'up', '2026-11-29T21:00:00'],
    ['far', 'Brooklyn', 'Distant kiosk', null, null, -73.9, 40.7, 'Live', 'up', reported],
  ],
};

describe('LinkNYC lookup', () => {
  it('puts Cadman Plaza first using the shipped snapshot and skips 65 Court St', () => {
    const outcome = lookupFreeWifi(snapshot, location);
    expect(outcome.matches[0]).toMatchObject({ id: 'bk-02-126247', name: '280 Cadman Plaza West' });
    expect(outcome.matches).toHaveLength(5);
    expect(outcome.matches.map(site => site.id)).not.toContain('bk-02-126840');
  });

  it('requires a timely report of Wi-Fi up at a live kiosk and observes the search radius', () => {
    expect(lookupFreeWifi(fixture, location).matches.map(site => site.id)).toEqual(['at-cutoff']);
    expect(lookupFreeWifi({ ...fixture, sites: fixture.sites.slice(0, 2) }, location))
      .toMatchObject({ hasNearbyKiosks: true, matches: [] });
    expect(lookupFreeWifi({ ...fixture, sites: fixture.sites.slice(-1) }, location))
      .toMatchObject({ hasNearbyKiosks: false, matches: [] });
  });

  it('routes Wi-Fi questions and bare addresses in Wi-Fi mode', () => {
    expect(resolveCapability('Where can I get free Wi-Fi near 360 Adams St?', { area: 'laws' }))
      .toMatchObject({ invocation: { id: 'linknyc.nearby' } });
    expect(resolveCapability('360 Adams St, Brooklyn', { area: 'free-wifi' }))
      .toMatchObject({ invocation: { id: 'linknyc.nearby' } });
    expect(suggestQuestions('where can i get free wifi', 'laws')[0]).toEqual({ area: 'free-wifi', question: wifiDraft });
    expect(parseFreeWifiQuestion('free Wi-Fi', undefined).kind).toBe('clarify');
    expect(parseFreeWifiQuestion('Find free Wi-Fi near 88 Market St, Newark NJ 07102', undefined).kind).toBe('unsupported');
  });

  it('keeps the exact address out of default shared links', () => {
    const exact: SharedQuestion = { area: 'free-wifi', question: wifiDraft.replace('[NYC address]', location.label), place: location };
    const hash = (value: unknown) => '#question-v1=' + encodeURIComponent(JSON.stringify(value));
    expect(readSharedQuestion(hash(exact))).toEqual(exact);
    expect(readSharedQuestion(hash(publicShareReplay({ replay: exact })))).toEqual({ area: 'free-wifi', question: wifiDraft, edit: true });
    expect(readSharedQuestion(hash({ ...exact, place: undefined }))).toBeUndefined();
  });
});
