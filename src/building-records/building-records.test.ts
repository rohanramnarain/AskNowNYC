// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { indexSnapshot, lookupBuildingRecords } from './data';
import { isBuildingRecordsQuestion, parseBuildingRecordsQuestion } from './query';
import { publicShareReplay, readSharedQuestion, sharedQuestionUrl, type SharedQuestion } from '../shared-question';

const location = (label: string) => ({ label, point: [-73.99, 40.7] as [number, number] });
const dates = { buildingsUpdatedAt: '2026-12-02T00:00:00Z', violationsUpdatedAt: '2026-12-13T00:00:00Z' };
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
