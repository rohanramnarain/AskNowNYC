import { describe, expect, it } from 'vitest';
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
    ['boardstat', '311 re', /311 requests/i],
    ['community-budget', 'budget', /adopted budget/i],
  ];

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

  it('keeps unsupported, unrelated, and completed drafts out of the menu', () => {
    expect(suggestQuestions('super bowl', 'laws')).toEqual([]);
    expect(suggestQuestions('landlord heat', 'foodscape')).toEqual([]);
    expect(suggestQuestions(`Find food near ${addressSlot}`, 'foodscape')).toEqual([]);
    expect(suggestQuestions('Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays?', 'foodscape')).toEqual([]);
    const question = suggestQuestions('landlord heat', 'laws')[0].question;
    expect(suggestQuestions(question, 'laws').map(option => option.question)).not.toContain(question);
  });
});
