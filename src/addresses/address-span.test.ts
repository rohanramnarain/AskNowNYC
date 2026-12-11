import { describe, expect, it } from 'vitest';
import { findAddressSpan, replaceAddressSpan } from './address-span';

describe('address fragments in questions', () => {
  it('detects a plausible street fragment and preserves the surrounding question', () => {
    const question = 'What’s licensed near 375 Greenw?';
    const span = findAddressSpan(question, question.length);
    expect(span).toEqual({ start: 21, end: 31, text: '375 Greenw' });
    expect(replaceAddressSpan(question, span!, '375 Greenwich St, Manhattan 10013')).toEqual({
      value: 'What’s licensed near 375 Greenwich St, Manhattan 10013?', caret: 54,
    });
  });

  it('retains the borough hint while editing a hyphenated number', () => {
    const question = 'Which district covers 90-10 Quee, Queens?';
    const caret = question.indexOf(',');
    const span = findAddressSpan(question, caret);
    expect(span?.text).toBe('90-10 Quee, Queens');
    expect(replaceAddressSpan(question, span!, '90-10 Queens Blvd, Queens 11373').value)
      .toBe('Which district covers 90-10 Queens Blvd, Queens 11373?');
  });

  it.each(['Broa| next weekend?', 'Broa |next weekend?', 'Broa|d next weekend?'])
    ('preserves unrecognized prose after the current address token in %s', street => {
      const draft = `What’s licensed near 30 ${street}`;
      const question = draft.replace('|', '');
      const span = findAddressSpan(question, draft.indexOf('|'));
      expect(span?.text).toBe('30 Broa');
      expect(replaceAddressSpan(question, span!, '30 Broad St, Manhattan 10004').value)
        .toBe('What’s licensed near 30 Broad St, Manhattan 10004 next weekend?');
    });

  it('replaces an existing street suffix and full qualifier when editing inside the address', () => {
    const question = 'What’s licensed near 30 Broad St, Manhattan 10004 next weekend?';
    const span = findAddressSpan(question, question.indexOf('Broad') + 4);
    expect(span?.text).toBe('30 Broa, Manhattan 10004');
    expect(replaceAddressSpan(question, span!, '30 Broad St, Manhattan 10004').value).toBe(question);
  });

  it('keeps completed sentences and alternate borough formats intact', () => {
    const question = 'When did 375 Greenwich St, Manhattan get its license?';
    expect(findAddressSpan(question, question.length)).toBeUndefined();
    expect(findAddressSpan(question, question.length, true)?.text).toBe('375 Greenwich St, Manhattan');
    const typed = 'What’s licensed around 4 Avenue A, Manhattan 10009 today?';
    expect(findAddressSpan(typed, typed.length, true)?.text).toBe('4 Avenue A, Manhattan 10009');
    const example = 'Which district serves 123 W 34th St, New York, NY 10001?';
    const span = findAddressSpan(example, example.length, true);
    expect(span?.text).toBe('123 W 34th St, New York 10001');
    expect(example.slice(span?.end)).toBe('?');
    const queens = 'What’s licensed at 25-11 Queens Plaza N in Long Island City?';
    expect(findAddressSpan(queens, queens.length, true)?.text).toBe('25-11 Queens Plaza N');
  });

  it('ignores standalone numbers, temperatures, laws, completed prose and out-of-city addresses', () => {
    for (const text of [
      '375', 'Which district covers 375?', 'Is my apartment at 60°F warm enough?', 'Is 60 F warm enough?',
      'What does § 27-2029 say?', 'What does section 27-2029 cover?', 'What does 24 RCNY say?',
      'What has to happen within 10 days?', 'What’s licensed near 375 Greenwich St, Jersey City?',
      'What’s licensed near 375 Greenwich St in Hoboken?', 'Which district covers 375 Greenwich St NJ?',
      'Which district covers 375 Greenwich St., Philadelphia?', 'Which district covers 375 Greenwich St, Manhattan, NJ?',
    ]) {
      expect(findAddressSpan(text, text.length), text).toBeUndefined();
      expect(findAddressSpan(text, text.length, true), text).toBeUndefined();
    }
  });

  it('does not silently pick between two complete street addresses', () => {
    const question = 'What’s licensed near 375 Greenwich St or 30 Broad St?';
    expect(findAddressSpan(question, question.length, true)).toBeUndefined();
    expect(findAddressSpan(question, question.length)?.text).toBe('30 Broad St');
  });
});
