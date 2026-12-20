// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { hasShareLocation, publicShareReplay, readSharedQuestion, sharedQuestionUrl, type SharedQuestion } from './shared-question';

const place = { label: '219-55 67 Ave, Queens 11364', point: [-73.7562, 40.7454] as [number, number], cityRecord: 'extra' };
const heat = { area: 'urban-heat', question: 'How hot does it get at 219‑55 67th Ave, Oakland Gardens?', place } satisfies SharedQuestion;

describe('shared result links', () => {
  it('keeps an opted-in question and its location in the fragment only', () => {
    const url = new URL(sharedQuestionUrl(heat));
    expect(url.pathname).toBe('/');
    expect(url.search).toBe('');
    expect(readSharedQuestion(url.hash)).toEqual({ area: heat.area, question: heat.question,
      place: { label: heat.place.label, point: heat.place.point } });
  });

  it('omits address text and coordinates when sharing an area result', () => {
    const area = { area: 'urban-heat', question: 'How hot does it get in Oakland Gardens, Queens?' } as const;
    const url = new URL(sharedQuestionUrl(publicShareReplay({ replay: heat, withoutAddress: area })));
    expect(readSharedQuestion(url.hash)).toEqual(area);
    expect(decodeURIComponent(url.hash)).not.toMatch(/219|67 Ave|11364|73\.7562|40\.7454/);
  });

  it('shares a draft when re-creating the result would expose the exact location', () => {
    const replay = { area: 'playgrounds', filters: ['play', 'restroom'], radius: 2,
      question: 'Which playgrounds were near the same address?', place: heat.place } satisfies SharedQuestion;
    expect(readSharedQuestion(new URL(sharedQuestionUrl(publicShareReplay({ replay }))).hash)).toEqual({
      area: 'playgrounds', filters: ['play', 'restroom'], radius: 2, question: 'Find playgrounds near [NYC address]', edit: true,
    });
  });

  it.each([
    'Is the heat at １２３ Main Street, Newark legal?',
    'Does the law differ between 360 Adams St and 34 N Moore St?',
    'Can I smoke at -73.9876, 40.7456?',
    'Follow up for address: 34 Canal St',
  ])('flags private location text even without a geocoded pin (%s)', question => {
    expect(hasShareLocation({ area: 'laws', question })).toBe(true);
  });

  it('keeps citations, civil dates, district numbers and legal measurements shareable', () => {
    for (const question of ['Open NYC Admin Code § 27-2029', 'Can my landlord keep it at 60 degrees at midnight?',
      'How many 311 requests were made in Brooklyn CD 4 in October 2026?']) {
      expect(hasShareLocation({ area: 'laws', question })).toBe(false);
    }
  });

  it('rejects invalid versions, malformed encoding, excessive length and invalid view settings', () => {
    const encode = (value: unknown) => `#question-v1=${encodeURIComponent(JSON.stringify(value))}`;
    expect(readSharedQuestion('#question-v2={}')).toBeUndefined();
    expect(readSharedQuestion('#question-v1=%ZZ')).toBeUndefined();
    expect(readSharedQuestion(encode({ ...heat, question: 'a'.repeat(8001) }))).toBeUndefined();
    expect(readSharedQuestion(encode({ area: 'playgrounds', question: 'Playgrounds', filters: ['play'], radius: 17 }))).toBeUndefined();
    expect(readSharedQuestion(encode({ ...heat, place: { label: 'Invalid', point: [999, 900] } }))).toBeUndefined();
  });

  it('preserves the food source record in redacted and exact replays without adding any location to the record', () => {
    const sourceRecord = { version: '2d30a80bd46d0422', sourceDate: '2026-12-05', checkedDate: '2026-12-12',
      scope: 'nearby', services: ['pantry'], days: [5], minute: 540, language: 'en', snap: true } satisfies NonNullable<Extract<SharedQuestion, { area: 'foodscape' }>['sourceRecord']>;
    const draft = { area: 'foodscape', question: 'Find food pantries near [NYC address] on Saturday at 9 AM', edit: true, sourceRecord } satisfies SharedQuestion;
    const replay = { area: 'foodscape', question: 'Find food pantries near 219-55 67 Ave on Saturday at 9 AM', place, sourceRecord } satisfies SharedQuestion;
    const publicLink = new URL(sharedQuestionUrl(publicShareReplay({ replay, withoutAddress: draft })));
    expect(readSharedQuestion(publicLink.hash)).toEqual(draft);
    expect(decodeURIComponent(publicLink.hash)).not.toMatch(/219|67 Ave|11364|73\.7562|40\.7454|distance|point/);
    expect(readSharedQuestion(new URL(sharedQuestionUrl(replay)).hash)).toMatchObject({ sourceRecord, place: { label: place.label, point: place.point } });
    const encode = (value: unknown) => '#question-v1=' + encodeURIComponent(JSON.stringify(value));
    const legacy = { area: 'foodscape', question: 'Food pantries in Brooklyn CD 2', district: '302' };
    expect(readSharedQuestion(encode(legacy))).toEqual(legacy);
    for (const change of [{ url: 'https://example.com' }, { point: place.point }, { sourceDate: '2026-02-30' },
      { version: 'anything' }, { days: [7] }, { days: [5, 5] }, { days: undefined }, { minute: 1440 }, { services: ['other'] }]) {
      expect(readSharedQuestion(encode({ ...draft, sourceRecord: { ...sourceRecord, ...change } }))).toBeUndefined();
    }
    expect(readSharedQuestion(encode({ ...draft, place }))).toBeUndefined();
    expect(readSharedQuestion(encode({ ...heat, sourceRecord }))).toBeUndefined();
  });
});
