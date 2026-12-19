import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import type { BoundarySnapshot } from '../boundaries/types';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { matchCivicTerms } from '../civic-dictionary';
import { councilAwardSource, councilFundingDistrict, filterCouncilAwards, type CouncilFundingSnapshot } from './data';
import { parseCouncilFundingQuestion } from './query';

const snapshot: CouncilFundingSnapshot = JSON.parse(gunzipSync(readFileSync('src/council-funding/fy27-awards.json.gz')).toString());
const boundaries: BoundarySnapshot = JSON.parse(readFileSync('public/boundaries/districts.json', 'utf8'));
const location: MapLocation = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.6939] };

describe('shared autocomplete and routing with the civic dictionary', () => {
  it.each([
    'In FY 27, what discretionary awards did Pierina Ana Sánchez designate?',
    'Show awards funded by Lincoln Restler for tenants in FY 27.',
    'Any Schedule C awards through NYC Aging for Council District 12?',
    'Pull Department of Housing Preservation and Development awards for Council District 33.',
    'Show the DCLA grants from Councilmember Ariola in fiscal year 2027.',
    'What tenant services did the Council member for 360 Adams St, Brooklyn fund in FY2027?',
  ])('routes %s', (question) => {
    const selection = resolveCapability(question, { area: 'neighborhood' });
    expect(selection).toMatchObject({ kind: 'ready', invocation: { id: 'council.schedule_c', parameters: { question } } });
  });

  it.each([
    ['What was Brooklyn Community Board 4’s adopted budget for FY2027?', 'budget.community_board_adopted'],
    ['How much Fair Student Funding did P.S. 261 in Brooklyn receive in 2024–25?', 'neighborhood_data.lookup'],
    ['How many open HPD violations are at 101 Post Ave?', 'building_records.hpd'],
    ['Were there DOB after-hours variances near 360 Adams St on December 9?', 'after_hours.permits'],
    ['What are the NYC laws on the minimum temperature for apartments?', 'law.search'],
  ])('preserves the existing destination for %s', (question, id) => {
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id } });
  });

  it('asks about two Sanchez matches and offers both in question autocomplete', () => {
    expect(parseCouncilFundingQuestion('Show Sanchez’s FY27 discretionary awards.')).toMatchObject({
      kind: 'clarify', prompt: expect.stringMatching(/Pierina Ana Sanchez \(District 14\).*Justin Sanchez \(District 17\)/),
    });
    expect(suggestQuestions('FY27 Schedule C Sanch', 'neighborhood')).toEqual([
      { area: 'council-funding', question: expect.stringContaining('Council District 14'), label: expect.stringContaining('Pierina Ana Sanchez') },
      { area: 'council-funding', question: expect.stringContaining('Council District 17'), label: expect.stringContaining('Justin Sanchez') },
    ]);
    expect(parseCouncilFundingQuestion('Show J. Sanchez’s FY27 Schedule C awards.')).toMatchObject({
      kind: 'ready', parameters: { district: 17 },
    });
  });

  it('keeps agencies distinct and recognizes official, former, and accented names', () => {
    expect(parseCouncilFundingQuestion('FY2027 Schedule C awards in District 33 through NYC Public Schools.'))
      .toMatchObject({ kind: 'ready', parameters: { agency: 'DOE' } });
    expect(parseCouncilFundingQuestion('Council District 13 awards through the Department of Health and Mental Hygiene.'))
      .toMatchObject({ kind: 'ready', parameters: { agency: 'DHMH', topic: undefined } });
    expect(parseCouncilFundingQuestion('FY27 DFTA awards designated by Shanel Thomas-Henry.'))
      .toMatchObject({ kind: 'ready', parameters: { agency: 'DFTA', district: 21, topic: undefined } });
    expect(parseCouncilFundingQuestion('Show District 33 Schedule C funding through HPD or HRA.'))
      .toMatchObject({ kind: 'clarify', missing: 'agency' });
    expect(parseCouncilFundingQuestion('FY27 Schedule C for Bronx Community Board 4.'))
      .toMatchObject({ kind: 'clarify', prompt: expect.stringContaining('City Council district') });
    expect(matchCivicTerms('Who won the awards?').members).toEqual([]);
    expect(suggestQuestions('Schedule C district 33 through Housing Preserv', 'laws'))
      .toContainEqual({ area: 'council-funding', question: expect.stringContaining('through HPD'), label: expect.stringContaining('Housing Preservation') });
    expect(resolveCapability('Where is Schedule C in my IRS return?', { area: 'neighborhood' }))
      .not.toMatchObject({ invocation: { id: 'council.schedule_c' } });
  });

  it('uses the street address only for district assignment and cross-checks the official award', () => {
    const district = councilFundingDistrict(boundaries, location.point);
    expect(district).toBe(33);
    const parsed = parseCouncilFundingQuestion('Tenant organizing awards for 360 Adams St, Brooklyn via HPD in FY2027', location);
    expect(parsed).toMatchObject({ kind: 'ready', parameters: { topic: 'tenant services', agency: 'HPD' } });
    if (parsed.kind !== 'ready') throw new Error('Expected a valid Council funding query');
    const records = filterCouncilAwards(snapshot.awards, district!, parsed.parameters);
    const stNicks = records.find(award => award[0] === 'fy27-p020-t00-r008');
    expect(stNicks).toMatchObject([expect.any(String), 33, "St. Nick's Alliance Corporation", 5000, 'HPD',
      expect.stringContaining('housing court'), 20]);
    expect(councilAwardSource(stNicks!)).toMatch(/council\.nyc\.gov\/.*Final-3\.pdf#page=20$/);
    expect(records.map(award => award[3])).not.toContain(15000);
    expect(new Set(snapshot.awards.map(award => award[1])).size).toBe(51);
  });

  it('asks for missing scope and declines another year or payment status', () => {
    expect(parseCouncilFundingQuestion('Did Lincoln Restler have FY2026 Schedule C awards?')).toMatchObject({ kind: 'unsupported' });
    expect(parseCouncilFundingQuestion('Were any HPD Council District 33 awards already paid?')).toMatchObject({ kind: 'unsupported' });
    expect(parseCouncilFundingQuestion('Schedule C for Council District 14 and Council District 17.')).toMatchObject({ kind: 'clarify' });
    expect(parseCouncilFundingQuestion('Funding designated in Schedule C for Lincoln Restler in Council District 35.'))
      .toMatchObject({ kind: 'clarify', prompt: expect.stringContaining('different places') });
  });
});
