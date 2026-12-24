// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { indexSnapshot, lookupBuildingRecords } from './data';
import { housingDraft, isBuildingRecordsQuestion, isHousingOverviewQuestion, parseBuildingRecordsQuestion, tenantTopics, wantsHousingSavedPlace } from './query';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { publicShareReplay, readSharedQuestion, sharedQuestionUrl, type SharedQuestion } from '../shared-question';
import { watchBaseline } from './watchlist';

const location = (label: string) => ({ label, point: [-73.99, 40.7] as [number, number] });
const dates = { version: '63e42c2e8779dedf', buildingsUpdatedAt: '2026-12-02T00:00:00Z', violationsUpdatedAt: '2026-12-13T00:00:00Z' };
const index = indexSnapshot({ schema: 1, streets: {
  '1 WEST 50 STREET': [['15', 10020, 100, 1000000, ['17'], [2, 3, 1, 4, 0]]],
  '4 67 AVENUE': [['219-55', 11364, 200, 4000000, [], [0, 0, 0, 0, 0]]],
  '3 TROUTMAN STREET': [
    ['111', 11206, 300, 3000000, [], [4, 0, 0, 0, 0]],
    ['111', 11206, 301, 3000001, [], [0, 0, 2, 0, 0]],
  ],
} });
const lookup = (label: string, buildingId?: number) => lookupBuildingRecords(index, dates, { address: location(label), buildingId });

describe('building records', () => {
  it('keeps only the HPD identifier, BIN, dated version and comparison counts for a verified building', async () => {
    const hpd = lookup('111 Troutman St, Brooklyn 11206', 301);
    if (hpd.kind !== 'building') throw new Error('Expected a confirmed building');
    expect(await watchBaseline({ bin: '3000001', hpd })).toEqual({ source: 'hpd', hpdId: 301, bin: '3000001',
      counts: [0, 0, 2, 0, 0], version: dates.version, date: '2026-12-13' });
    await expect(watchBaseline({ bin: '3000002', hpd })).rejects.toThrow();
  });

  it('offers a housing overview and routes it to both address-based lookups', () => {
    const address = location('101 Post Ave, Manhattan 10034');
    for (const input of ['housing journey', 'tenant rights', 'housing overview']) {
      expect(suggestQuestions(input, 'neighborhood')).toContainEqual({ area: 'building-records', question: housingDraft });
    }
    for (const question of [housingDraft.replace('[NYC address]', address.label),
      'What are my tenant rights at 101 Post Ave, Manhattan?', 'Check HPD violations and rent stabilization at this building']) {
      expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'building_records.hpd' } });
      expect(parseBuildingRecordsQuestion(question, { address })).toMatchObject({ kind: 'ready', parameters: { lookup: 'housing', address } });
    }
    expect(wantsHousingSavedPlace('Is this building rent stabilized?')).toBe(true);
    expect(wantsHousingSavedPlace('Check HPD records at this address')).toBe(true);
    expect(parseBuildingRecordsQuestion('Show the housing overview', {})).toMatchObject({ kind: 'clarify' });
    expect(parseBuildingRecordsQuestion('Housing overview at 100 Main St, Newark, NJ', {})).toMatchObject({ kind: 'unsupported' });
    expect(parseBuildingRecordsQuestion('Check HPD records last year and rent stabilization', { address })).toMatchObject({ kind: 'unsupported' });
  });

  it('keeps specific legal questions and single lookups out of the combined search', () => {
    for (const question of ['Can my landlord evict me from a rent-stabilized apartment?',
      'What are my rights after a rent increase?', 'What are rent-stabilized tenant rights?', 'Check HPD violations at 101 Post Ave',
      'Is my building rent stabilized?', ...tenantTopics.map(topic => topic.question)]) {
      expect(isHousingOverviewQuestion(question)).toBe(false);
    }
  });

  it('redacts the address, HPD identifier and unit by default and reopens a general rule without a place', () => {
    const place = location('101 Post Ave, Manhattan 10034');
    const replay: SharedQuestion = { area: 'building-records', question: housingDraft.replace('[NYC address]', place.label),
      place, buildingId: 26984 };
    const roundTrip = (link: SharedQuestion) => readSharedQuestion(new URL(sharedQuestionUrl(link)).hash);
    expect(roundTrip(replay)).toEqual(replay);
    expect(publicShareReplay({ replay })).toEqual({ area: 'building-records', question: housingDraft, edit: true });
    expect(roundTrip({ ...replay, edit: true })).toBeUndefined();
    for (const { question } of tenantTopics) {
      const rule = { area: 'laws', question, place } as const;
      expect(roundTrip(rule)).toEqual(rule);
      expect(publicShareReplay({ replay: rule })).toEqual({ area: 'laws', question });
      expect(roundTrip({ ...rule, detail: 'Unit 8Q' })).toBeUndefined();
    }
    expect(roundTrip({ area: 'laws', question: 'An unrelated question', place })).toBeUndefined();
  });

  it('matches canonical street spelling, explicitly listed aliases, and Queens house numbers', () => {
    expect(lookup('15 W 50th St, Manhattan 10020')).toMatchObject({ kind: 'building', building: { id: 100, counts: [2, 3, 1, 4, 0] } });
    expect(lookup('17 W 50 St, Manhattan 10020')).toMatchObject({ kind: 'building', building: { id: 100 } });
    expect(lookup('21955 67 Ave, Queens 11364')).toMatchObject({ kind: 'building', building: { id: 200, counts: [0, 0, 0, 0, 0] } });
  });

  it('keeps unlisted addresses separate from known zero counts', () => {
    expect(lookup('16 W 50 St, Manhattan 10020').kind).toBe('unmatched');
    expect(lookup('15 W 50 St, Manhattan 10021').kind).toBe('unmatched');
    expect(lookup('15 W 50 St, Brooklyn 11201').kind).toBe('unmatched');
    expect(lookup('Brooklyn Community District 4').kind).toBe('unmatched');
  });

  it('asks about competing HPD IDs and verifies the selection against the address', () => {
    const ambiguous = lookup('111 Troutman St, Brooklyn 11206');
    expect(ambiguous).toMatchObject({ kind: 'ambiguous', choices: [{ id: 300 }, { id: 301 }] });
    expect(lookup('111 Troutman St, Brooklyn 11206', 301)).toMatchObject({ kind: 'building', building: { id: 301, counts: [0, 0, 2, 0, 0] } });
    expect(lookup('111 Troutman St, Brooklyn 11206', 200).kind).toBe('ambiguous');
    expect(lookup('15 W 50 St, Manhattan 10020', 200).kind).toBe('ambiguous');
  });

  it('does not route reporting instructions or DOB questions into the HPD lookup', () => {
    expect(isBuildingRecordsQuestion('Does my building have any open housing violations?')).toBe(true);
    expect(isBuildingRecordsQuestion('How can I report HPD violations?')).toBe(false);
    expect(isBuildingRecordsQuestion('Is mold a housing violation?')).toBe(false);
    expect(isBuildingRecordsQuestion('Any open DOB violations?')).toBe(false);
    expect(parseBuildingRecordsQuestion('Any open housing violations?', {})).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseBuildingRecordsQuestion('List historical HPD violations', { address: location('15 W 50 St, Manhattan') }).kind).toBe('unsupported');
  });

  it('retains the selected building on explicit sharing and removes address, coordinates and ID by default', () => {
    const replay: SharedQuestion = { area: 'building-records', question: 'Any HPD violations at 111 Troutman St, Brooklyn 11206?',
      place: location('111 Troutman St, Brooklyn 11206'), buildingId: 301 };
    const url = (question: SharedQuestion) => new URL(sharedQuestionUrl(question)).hash;
    expect(readSharedQuestion(url(replay))).toEqual(replay);
    const publicQuestion = publicShareReplay({ replay });
    expect(readSharedQuestion(url(publicQuestion))).toEqual({
      area: 'building-records', question: 'Does the building at [NYC address] have any open housing violations?', edit: true,
    });
    expect(readSharedQuestion(url({ ...replay, buildingId: -301 }))).toBeUndefined();
    expect(readSharedQuestion(url({ ...replay, edit: true }))).toBeUndefined();
  });
});
