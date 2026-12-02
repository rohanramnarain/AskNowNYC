import { describe, expect, it } from 'vitest';
import { findLawLocation, lawLocationMatchesSources } from './law-location';

const section = {
  corpus: 'NYC Administrative Code',
  id: 'example-1',
  citation: '§ 19-305',
  title: '§ 19-305 Community library access.',
  titleNumber: '19',
  chapter: { citation: 'Title 19, Chapter 3', title: 'Chapter 3: Public Libraries' },
  text: 'The department shall provide access to neighborhood branches.',
};
const lookup = 'Where is the NYC Community Library Access Law?';

describe('named-law location', () => {
  it('uses the actual section and chapter metadata', () => {
    expect(findLawLocation(lookup, [section])).toEqual({
      kind: 'location',
      sourceId: section.id,
      quote: section.text,
      text: 'See Title 19, Chapter 3 of the NYC Administrative Code, “Public Libraries.”',
    });
    expect(findLawLocation(lookup, [{ ...section, chapter: undefined }])?.text)
      .toBe('Start with “Community library access” in Title 19 of the NYC Administrative Code.');
  });

  it('keeps factual where questions and unmatched names in the normal search flow', () => {
    for (const question of ['Where is smoking banned in NYC?', 'Where is the Milk Delivery Act?', 'Who won the Super Bowl?']) {
      expect(findLawLocation(question, [section])).toBeNull();
    }
  });

  it('requires the named Charter chapter and prefers the opening clause of the matching section', () => {
    const rulemaking = {
      id: 'rulemaking-2', citation: '§ 1043', corpus: 'NYC Charter', title: 'Section 1043. Rulemaking.',
      chapter: { citation: 'Chapter 45', title: 'Chapter 45: City Administrative Procedure Act' },
      text: 'b. The agency must publish a notice.',
    };
    const first = { ...rulemaking, id: 'rulemaking-1', text: 'a. Each agency is empowered to adopt rules.' };
    expect(findLawLocation("Where is the City Administrative Procedure Act's rulemaking section in the Charter?", [rulemaking, first])?.sourceId).toBe(first.id);
    expect(findLawLocation("Where is the Other Act's rulemaking section in the Charter?", [rulemaking, first])).toBeNull();
  });

  it('rechecks the full source reference against question and corpus', () => {
    const location = findLawLocation(lookup, [section])!;
    expect(lawLocationMatchesSources(location, lookup, [section])).toBe(true);
    expect(lawLocationMatchesSources({ ...location, sourceId: 'invented' }, lookup, [section])).toBe(false);
    expect(lawLocationMatchesSources({ ...location, text: 'See Title 24, Chapter 8.' }, lookup, [section])).toBe(false);
    expect(lawLocationMatchesSources(location, 'Where is smoking banned in NYC?', [section])).toBe(false);
  });
});
