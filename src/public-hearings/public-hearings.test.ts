// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { resolveCapability } from '../capabilities/registry';
import { publicShareReplay, readSharedQuestion, sharedQuestionUrl } from '../shared-question';
import { hearingSource, lookupHearings, type HearingsSnapshot } from './data';
import { hearingsExample, isPublicHearingsQuestion, nearbyHearingQuestion, parseHearingsQuestion } from './query';

const snapshot: HearingsSnapshot = JSON.parse(gunzipSync(readFileSync('src/public-hearings/city-record-snapshot.json.gz')).toString());
const adams: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.6939] };
const date = '2026-12-09';

describe('City Record public hearings', () => {
  it('routes the address question to Public hearings and finds the cited venue and local time', () => {
    expect(resolveCapability(hearingsExample, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'dcas.public_hearings' },
    });
    const parsed = parseHearingsQuestion(hearingsExample, adams);
    expect(parsed).toMatchObject({ kind: 'ready', parameters: { date } });
    if (parsed.kind !== 'ready') throw new Error('Missing hearing query');
    const result = lookupHearings(snapshot, parsed.parameters);
    expect(result.total).toBe(1);
    const [match] = result.matches;
    expect(match.session).toMatchObject({
      at: '2026-12-09T18:00', format: 'hybrid', venue: { address: '209 Joralemon Street, Brooklyn, NY 11201' },
    });
    expect(match.distance).toBeCloseTo(0.11, 2);
    expect(hearingSource(match.notice).url).toBe('https://a856-cityrecord.nyc.gov/RequestDetail/20261124038');
  });

  it('asks for a missing date or a resolvable place and accepts borough questions', () => {
    expect(parseHearingsQuestion('Find public hearings near 360 Adams St', adams)).toMatchObject({ kind: 'clarify', missing: 'date' });
    expect(parseHearingsQuestion(hearingsExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseHearingsQuestion('What are the public hearings in Brooklyn on 2026-12-09?')).toMatchObject({
      kind: 'ready', parameters: { scope: { borough: 'Brooklyn' }, date },
    });
  });

  it.each([
    'Which hearings were published in the City Record near 360 Adams St for December 9, 2026?',
    'Which hearings appeared in City Record Online on December 9, 2026 near 360 Adams St?',
    'Show the hearings listed by CROL near 360 Adams St on December 9, 2026.',
  ])('recognizes City Record attribution after “hearings” in %s', question => {
    expect(resolveCapability(question, { area: 'neighborhood', assumePlaceLookup: false })).toMatchObject({
      kind: 'ready', invocation: { id: 'dcas.public_hearings' },
    });
    const parsed = parseHearingsQuestion(question, adams);
    expect(parsed).toMatchObject({ kind: 'ready', parameters: { date, scope: { location: adams } } });
    if (parsed.kind !== 'ready') throw new Error('Missing hearing query');
    expect(lookupHearings(snapshot, parsed.parameters).matches.map(({ notice }) => notice.id)).toEqual(['20261124038']);
  });

  it('keeps unrelated hearings and legal questions outside the City Record lookup', () => {
    expect(isPublicHearingsQuestion('Which hearings were published in the Federal Register?')).toBe(false);
    expect(isPublicHearingsQuestion('What rules govern hearings listed in the City Record?')).toBe(false);
  });

  it('keeps remote hearings in the borough list without a venue and excludes the conflicting date', () => {
    const result = lookupHearings(snapshot, { scope: { borough: 'Brooklyn' }, date });
    expect(result.matches.find(({ notice }) => notice.id === '20261104007')?.session).toEqual({
      at: '2026-12-09T10:00', format: 'remote',
    });
    expect(lookupHearings(snapshot, { scope: { citywide: true }, date }).matches.map(({ notice }) => notice.id))
      .not.toContain('20261104028');
  });

  it('resolves one date in a multi-session notice and removes the superseded HPD hearing', () => {
    const results = lookupHearings(snapshot, { scope: { borough: 'Staten Island' }, date: '2026-07-06' });
    expect(results.matches.find(({ notice }) => notice.id === '20260617003')?.session.venue?.address).toContain('Snug Harbor Great Hall');
    expect(lookupHearings(snapshot, { scope: { noticeId: '20260723022' }, date: '2026-09-09' }).total).toBe(0);
    const cancelled = lookupHearings(snapshot, { scope: { noticeId: '20260813031' }, date: '2026-09-09' });
    expect(cancelled.total).toBe(0);
    expect(cancelled.cancellations).toMatchObject([{ session: { at: '2026-09-09T10:00', format: 'remote' } }]);
    expect(lookupHearings(snapshot, { scope: { noticeId: '20261008024' }, date: '2026-11-10' }).matches[0].session.format).toBe('remote');
  });

  it('can share a public notice ID without carrying the original location', () => {
    const link = publicShareReplay({
      replay: { area: 'public-hearings', date, question: nearbyHearingQuestion(adams.label, date), place: adams },
      withoutAddress: { area: 'public-hearings', date, noticeId: '20261124038', question: 'Show the City Record public hearing notice.' },
    });
    const url = new URL(sharedQuestionUrl(link));
    expect(url.search).toBe('');
    expect(decodeURIComponent(url.hash)).not.toContain(adams.label);
    expect(readSharedQuestion(url.hash)).toEqual(link);
  });
});
