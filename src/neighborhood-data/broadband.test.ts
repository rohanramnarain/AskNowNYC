import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { readSharedQuestion } from '../shared-question';
import snapshot from './broadband-2024.json';
import { broadbandExample, parseBroadbandQuestion } from './broadband-query';
import { lookupNeighborhoodData, rateLabel } from './data';
import { parseNeighborhoodDataQuestion } from './query';

const address = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] as [number, number] };

afterEach(() => vi.unstubAllGlobals());

describe('EquityNYC household broadband', () => {
  it('routes broadband from the main composer and offers an editable question', () => {
    expect(resolveCapability(broadbandExample, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'neighborhood_data.lookup' },
    });
    expect(suggestQuestions('broadband access', 'neighborhood')).toContainEqual({
      area: 'neighborhood-data', question: 'How did broadband access near [NYC address] compare with NYC overall in 2024?',
    });
    expect(resolveCapability('Where is there free Wi-Fi near 360 Adams St?', { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'linknyc.nearby' },
    });
  });

  it('matches the audited address against the packaged boundaries and replays by area', async () => {
    const filename = `broadband/${snapshot.geometryAsset}`;
    const bytes = gunzipSync(readFileSync(new URL(`../../public/${filename}`, import.meta.url)));
    const fetch = vi.fn(async () => new Response(bytes.toString()));
    vi.stubGlobal('fetch', fetch);
    const selected = parseNeighborhoodDataQuestion(broadbandExample, address);
    expect(selected.kind).toBe('ready');
    if (selected.kind !== 'ready') throw new Error('Broadband request did not resolve');
    const result = await lookupNeighborhoodData(selected.parameters);
    expect(result).toMatchObject({
      kind: 'broadband', citywide: 92.7646, year: 2024, area: {
        region: { id: '4302', name: 'Downtown Brooklyn & Fort Greene' }, rate: 93.5924, difference: 0.8,
      },
    });
    if (result.kind !== 'broadband' || !result.area) throw new Error('Expected a local comparison');
    expect(rateLabel(result.area.rate)).toBe('93.6%');
    expect(rateLabel(result.citywide)).toBe('92.8%');
    expect(result.replay).toBe('What was household broadband access in Downtown Brooklyn & Fort Greene in 2024?');
    const link = { area: 'neighborhood-data', question: result.replay };
    const hash = `#question-v1=${encodeURIComponent(JSON.stringify(link))}`;
    expect(readSharedQuestion(hash)).toEqual(link);
    const replay = parseNeighborhoodDataQuestion(result.replay);
    if (replay.kind !== 'ready') throw new Error('Expected a replayable question');
    expect(await lookupNeighborhoodData(replay.parameters)).toEqual(result);
    const named = parseBroadbandQuestion('What percentage of households in Downtown Brooklyn had broadband access in 2024?');
    expect(await lookupNeighborhoodData({ kind: 'broadband', request: named })).toMatchObject({
      kind: 'broadband', area: { region: { id: '4302' } },
    });
    expect(parseBroadbandQuestion(broadbandExample.replace('NYC overall', 'Queens'), address)).toMatchObject({ scope: 'unavailable' });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/' + filename, { redirect: 'error' });

    await expect(lookupNeighborhoodData({ kind: 'broadband', request: {
      scope: 'address', year: 2024, point: [-74.14, 40.47],
    } })).resolves.toMatchObject({ kind: 'broadband-unavailable' });
    // The original DCP geometry places this point about one metre inside PUMA 4302.
    await expect(lookupNeighborhoodData({ kind: 'broadband', request: {
      scope: 'address', year: 2024, point: [-73.9797886, 40.6825707],
    } })).resolves.toMatchObject({ kind: 'broadband-unavailable' });
  });

  it('returns a citywide estimate without a map download and rejects other years', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const request = parseBroadbandQuestion('What was NYC citywide broadband access in 2024?');
    await expect(lookupNeighborhoodData({ kind: 'broadband', request })).resolves.toMatchObject({ kind: 'broadband', year: 2024, citywide: 92.7646 });
    const historical = parseBroadbandQuestion('What was NYC citywide broadband access in 2023?');
    await expect(lookupNeighborhoodData({ kind: 'broadband', request: historical })).resolves.toMatchObject({
      kind: 'broadband-unavailable', message: expect.stringContaining('2024'),
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    broadbandExample,
    'Which broadband providers are available at 360 Adams St, Brooklyn?',
    'Compare broadband access in NYC in 2023 and 2024',
  ])('does not guess a place, measure, or year for %s', question => {
    expect(parseBroadbandQuestion(question)).toMatchObject({ scope: 'unavailable' });
  });
});
