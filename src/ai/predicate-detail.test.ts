import { describe, expect, it } from 'vitest';
import { classifyPredicateDetail } from './predicate-detail';

describe('classify a supplied fact against a quoted predicate', () => {
  const earlier = 'it has been entered into not earlier than one month prior to the expiration of the three-year period';
  const statement = 'signs a sworn statement that the device will be kept outside the district';

  it.each([
    ['We signed the stand-alone agreement six weeks before the three-year deadline.', 'unmet'],
    ['We signed the agreement two weeks before the three-year deadline.', 'met'],
    ['The parties entered into the agreement one month before the expiration of the three-year period.', 'met'],
    ['We signed the agreement thirty days before the three-year deadline.', undefined],
    ['We signed the agreement about six weeks before the three-year deadline.', undefined],
    ['We signed the agreement six weeks before the two-year deadline.', undefined],
    ['We signed the agreement six weeks before the application deadline.', undefined],
    ['We mailed the agreement six weeks before the three-year deadline.', undefined],
    ['I signed the agreement six weeks before the three-year deadline.', undefined],
    ['We did not sign the agreement six weeks before the three-year deadline.', undefined],
    ['We signed the agreement five or six weeks before the three-year deadline.', undefined],
  ])('compares exact time and matching reference events for %s', (detail, expected) => {
    expect(classifyPredicateDetail(earlier, detail)).toBe(expected);
  });

  it.each([
    ['I filed the request two weeks after the review ended.', 'met'],
    ['The request was filed ten days after the review ended.', 'met'],
    ['I filed the request sixteen days after the review ended.', 'unmet'],
    ['I filed the permit request ten days after the review ended.', undefined],
    ['I filed the request ten business days after the review ended.', undefined],
  ])('handles inclusive not-later-than bounds for %s', (detail, expected) => {
    expect(classifyPredicateDetail('the request was filed not later than two weeks after the review ended', detail)).toBe(expected);
  });

  it('keeps an explicitly named kind of agreement bound to the reply', () => {
    const requirement = 'the settlement was entered into not earlier than one month before the three-year deadline';
    expect(classifyPredicateDetail(requirement, 'We signed the contract six weeks before the three-year deadline.')).toBeUndefined();
    expect(classifyPredicateDetail(requirement, 'We signed the settlement six weeks before the three-year deadline.')).toBe('unmet');
  });

  it.each([
    ['I only told the operator verbally. I did not sign a sworn statement.', 'unmet'],
    ['We did not sign any sworn statement.', 'unmet'],
    ['I signed a sworn statement that the device will be kept outside the district.', 'met'],
    ['I signed a sworn statement.', undefined],
    ['I did not sign the contract.', undefined],
    ['I signed a sworn statement that the device will be kept inside the district.', undefined],
    ['I did not sign a sworn statement. I signed a sworn statement that the device will be kept outside the district.', undefined],
    ['I did not sign a sworn statement. A sworn statement was signed by me.', undefined],
    ['I might not have signed a sworn statement.', undefined],
    ['If I did not sign a sworn statement?', undefined],
  ])('binds the user statement to the same document and action for %s', (detail, expected) => {
    expect(classifyPredicateDetail(statement, detail)).toBe(expected);
  });
});
