import { describe, expect, it } from 'vitest';
import type { MapLocation } from '../addresses/types';
import { parseAfterHoursQuestion } from '../after-hours/query';
import { parseBoardStatQuestion } from '../boardstat/query';
import { parseCommunityBudgetQuestion } from '../community-budget/query';
import { parseCouncilFundingQuestion } from '../council-funding/query';
import { parsePlaygroundQuestion } from '../playgrounds/query';
import { addressSlot, suggestQuestions, type SuggestionArea } from './question-suggestions';
import { capabilities, resolveCapability } from './registry';

describe('local question suggestions', () => {
  const examples: readonly [area: SuggestionArea, input: string, expected: RegExp][] = [
    ['laws', 'landlord heat', /landlord.*winter/i],
    ['neighborhood', 'dining', /outdoor dining licenses/i],
    ['building-records', 'hpd', /(?:HPD|open housing) violations/i],
    ['stormwater', 'stormwater', /stormwater map/i],
    ['after-hours', 'construction variance', /after-hours/i],
    ['boundaries', 'police prec', /police precinct/i],
    ['urban-heat', 'hottest historical', /how hot/i],
    ['bikestat', 'e-bike tickets', /e-bike (?:summonses|tickets)/i],
    ['foodscape', 'food bank saturday', /pantries.*Saturdays/i],
    ['street-trees', 'tree species', /street trees/i],
    ['playgrounds', 'wheelchair bathrooms', /accessible restrooms/i],
    ['restrooms', 'changing table', /changing table/i],
    ['free-wifi', 'wireless hotspot', /wi-fi|linknyc/i],
    ['step-free', 'subway no stairs', /step-free/i],
    ['restaurants', 'pending inspection', /pending grade/i],
    ['open-streets', 'car free', /open streets|car-free streets/i],
    ['council-bills', 'council bill broadband', /broadband plan bill/i],
    ['city-contracts', 'city bid queens tree', /queens tree planting/i],
    ['city-awards', 'QG-724M award', /QG-724M/i],
    ['capital-funding', 'capital funding McKinley', /mckinley park library/i],
    ['capital-timeline', 'capital commitment plan P D018', /P D018/],
    ['capital-spending', 'Bronx library project spending', /Bronx Library.*FY2026/],
    ['accountability', 'rabrc', /reports.*December 2026/i],
    ['public-hearings', 'city record', /public hearings/i],
    ['council-funding', 'Restl funding', /Council District 33/i],
    ['bus-performance', 'bus speeds M15', /M15/],
    ['traffic-crashes', 'cyclist collisions', /cyclist/i],
    ['public-computers', 'library desktop', /public computer/i],
    ['public-seating', 'backrest', /bench with a back/i],
    ['park-projects', 'parks reconstruction', /park projects/i],
    ['trash-pickup', 'garbage schedule', /trash and recycling pickup/i],
    ['alternate-parking', 'asp street sweeping', /street cleaning hours/i],
    ['rain-gardens', 'constructed bioswales', /rain gardens/i],
    ['neighborhood-data', 'broadband adoption', /broadband access/i],
    ['boardstat', '311 re', /311 requests/i],
    ['community-budget', 'budget', /adopted budget/i],
  ];

  it('covers every registered search area with a draft that leads to an executable suggestion', () => {
    expect(new Set(examples.map(([area]) => area))).toEqual(new Set(Object.values(capabilities).map(({ area }) => area)));
  });

  it.each(examples)('offers executable patterns for %s', (area, input, expected) => {
    const options = suggestQuestions(input, area);
    expect(options[0]?.question).toMatch(expected);
    expect(options.length).toBeLessThanOrEqual(5);
    for (const suggestion of options) {
      expect(suggestion.area).toBe(area);
      const question = suggestion.question.replace(addressSlot, '360 Adams St, Brooklyn');
      const selected = resolveCapability(question, { area: area === 'boardstat' || area === 'community-budget' ? 'laws' : area });
      expect(selected.kind, question).toBe('ready');
      if (selected.kind === 'ready') expect(capabilities[selected.invocation.id].area, question).toBe(area);
    }
  });

  it('finds the two civic topics that are typed directly into the default composer', () => {
    expect(suggestQuestions('311 re', 'laws')[0]?.area).toBe('boardstat');
    expect(suggestQuestions('community board budg', 'laws')[0]?.area).toBe('community-budget');
    expect(suggestQuestions('community board budg', 'boundaries')[0]?.area).toBe('community-budget');
  });

  it('keeps the Spanish pantry and SNAP suggestion in Find food', () => {
    const suggestion = suggestQuestions('despensa solicitud', 'foodscape')[0];
    expect(suggestion.question).toMatch(/SNAP/i);
    expect(resolveCapability(suggestion.question.replace(addressSlot, '360 Adams St, Brooklyn'), { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'foodscape.nearby' },
    });
  });

  it.each(['wheelchair bathrooms', 'ADA toilets', 'accessible comfort stations'])(
    'suggests the same playground filter that submitting “%s” applies', (draft) => {
      const location: MapLocation = { label: '360 Adams St, Brooklyn', point: [-73.98921, 40.69390] };
      const direct = `${draft} near ${location.label}`;
      const suggestion = suggestQuestions(draft, 'playgrounds')[0];
      const completed = suggestion.question.replace(addressSlot, location.label);
      expect(suggestion.area).toBe('playgrounds');
      for (const question of [direct, completed]) {
        expect(resolveCapability(question, { area: 'playgrounds', location })).toMatchObject({
          kind: 'ready', invocation: { id: 'playgrounds.nearby', parameters: { question, location } },
        });
        expect(parsePlaygroundQuestion(question, location)).toMatchObject({ kind: 'ready', parameters: { filters: ['restroom'] } });
      }
    },
  );

  it('offers the same two accessible restroom searches for an ambiguous draft and on submit', () => {
    const draft = 'wheelchair bathrooms';
    const suggestions = suggestQuestions(draft, 'neighborhood');
    expect(suggestions.map(({ area }) => area)).toEqual(['playgrounds', 'restrooms']);
    const direct = resolveCapability(draft, { area: 'neighborhood' });
    expect(direct.kind === 'choose' && direct.choices.map(({ id }) => capabilities[id].area)).toEqual(['playgrounds', 'restrooms']);
    expect([...new Set(suggestQuestions(draft, 'restrooms').map(({ area }) => area))]).toEqual(['restrooms']);
    expect(resolveCapability('Accessible comfort stations near 360 Adams St', { area: 'neighborhood' }).kind).toBe('choose');
    expect(resolveCapability('Find a wheelchair-accessible subway station near 360 Adams St', { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'mta.step_free_stations' },
    });
    expect(resolveCapability('Find an accessible public restroom near 360 Adams St', { area: 'playgrounds' })).toMatchObject({
      kind: 'ready', invocation: { id: 'operations.public_restrooms' },
    });
    expect(resolveCapability('What does the law require for wheelchair bathrooms in playgrounds?', { area: 'playgrounds' })).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
  });

  it.each([
    ['Department of Housing Preservation and Development violations', 'Building records', 'building-records', 'building_records.hpd'],
    ['Department of Buildings variance permits on November 28, 2026', 'After-hours construction', 'after-hours', 'after_hours.permits'],
    ['NYC311 count for Brooklyn CB 4 in October 2026', 'District 311 activity', 'boardstat', 'boardstat.monthly_requests'],
    ['CB 4 budget for FY2027', 'Community board budget', 'community-budget', 'budget.community_board_adopted'],
    ['Sanchez funding for FY2027', 'Council funding', 'council-funding', 'council.schedule_c'],
    ['Which district does Sanchez represent?', 'District map', 'boundaries', 'geography.districts'],
  ] as const)('uses the same destination for “%s” and its %s suggestion', (draft, _label, area, id) => {
    const suggested = suggestQuestions(draft, 'neighborhood');
    expect(suggested[0]?.area).toBe(area);
    for (const question of [draft, suggested[0].question.replace(addressSlot, '360 Adams St, Brooklyn')]) {
      expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ kind: 'ready', invocation: { id } });
    }
  });

  it('keeps the supplied place and period, and leaves ambiguous civic terms open', () => {
    const count = '3-1-1 count for Brooklyn CB 4 in October 2026';
    const budget = 'CB 4 budget for FY2027';
    const permits = 'DOB variance permits on November 28, 2026 at 8 AM';
    const location: MapLocation = { label: '360 Adams St, Brooklyn', point: [-73.98921, 40.69390] };
    for (const question of [count, suggestQuestions(count, 'neighborhood')[0].question]) {
      expect(parseBoardStatQuestion(question)).toEqual({ kind: 'ready', parameters: { districtId: '304', month: '2026-10' } });
    }
    for (const question of [budget, suggestQuestions(budget, 'neighborhood')[0].question]) {
      expect(parseCommunityBudgetQuestion(question)).toMatchObject({ kind: 'clarify', missing: 'board' });
      expect(parseCommunityBudgetQuestion(question, { detail: { board: 'Brooklyn CB 4' } })).toEqual({
        kind: 'ready', parameters: { boardId: '304', fiscalYear: 2027 },
      });
    }
    const permitQuestion = suggestQuestions(permits, 'neighborhood')[0].question.replace(addressSlot, location.label);
    expect(parseAfterHoursQuestion(permitQuestion, { address: location })).toEqual({
      kind: 'ready', parameters: { location, date: '2026-11-28', time: '08:00' },
    });
    const members = suggestQuestions('Sanch funding', 'neighborhood');
    expect(members.map(option => option.label)).toEqual([expect.stringContaining('District 14'), expect.stringContaining('District 17')]);
    expect(parseCouncilFundingQuestion('Sánchez funding')).toMatchObject({ kind: 'clarify', missing: 'district' });
  });

  it.each([
    'What does the law say about HPD violations?',
    'How do I apply for a DOB after-hours variance?',
    'Find my 311 service request 311-17323508',
    'What does the NYC Charter say about CB 4 budgets?',
    'Where is Sanchez Street?',
  ])('does not turn “%s” into a civic lookup', (question) => {
    expect(suggestQuestions(question, 'neighborhood').every(option => option.area === 'laws')).toBe(true);
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'law.search' } });
  });

  it('keeps unsupported, unrelated, and completed drafts out of the menu', () => {
    expect(suggestQuestions('super bowl', 'laws')).toEqual([]);
    expect(suggestQuestions('landlord heat', 'foodscape')).toEqual([]);
    expect(suggestQuestions(`Find food near ${addressSlot}`, 'foodscape')).toEqual([]);
    expect(suggestQuestions('Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays?', 'foodscape')).toEqual([]);
    const question = suggestQuestions('landlord heat', 'laws')[0].question;
    expect(suggestQuestions(question, 'laws').map(option => option.question)).not.toContain(question);
  });
});
