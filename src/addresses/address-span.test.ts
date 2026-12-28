import { describe, expect, it } from 'vitest';
import { findAddressSpan, hasAddressText, replaceAddressSpan } from './address-span';

describe('address fragments in questions', () => {
  it('separates emergency reporting drafts from actual 911 and 311 addresses', () => {
    for (const draft of ['911 rep', '911 report waiver', '911 response time', '911 operational time', '311 report']) {
      expect(findAddressSpan(draft, draft.length)).toBeUndefined();
    }
    for (const address of ['911 Riverside Dr, Manhattan', '911 Broadway', '311 West 34 St']) {
      expect(findAddressSpan(address, address.length, true)?.text).toBe(address);
      expect(hasAddressText(address)).toBe(true);
    }
  });

  it('stops at the abbreviated Grand Concourse suffix in a submitted question', () => {
    const question = 'Show construction permits at 851 Grand Conc for this year';
    expect(findAddressSpan(question, question.length, true)?.text).toBe('851 Grand Conc');
  });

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

  it('includes the full postal qualifier when pasting or editing a numbered Queens address', () => {
    const address = '8810 117th St., Richmond Hill, NY 11418';
    const prefix = 'What’s licensed near ';
    const question = `${prefix}${address}`;
    const span = findAddressSpan(question, question.length);
    expect(span).toEqual({ start: prefix.length, end: question.length, text: '8810 117th St, Richmond Hill 11418' });
    expect(findAddressSpan(question, question.length, true)).toEqual(span);

    const withProse = `${question} next weekend?`;
    const insideStreet = withProse.indexOf('St.') + 2;
    expect(findAddressSpan(withProse, insideStreet)).toEqual(span);
    expect(replaceAddressSpan(withProse, span!, '88-10 117 St, Queens 11418').value)
      .toBe(`${prefix}88-10 117 St, Queens 11418 next weekend?`);
  });

  it('preserves a follow-up after a postal qualifier without ZIP', () => {
    const question = 'What’s licensed near 88-10 117th St, Richmond Hill, NY, and where is its community board?';
    const span = findAddressSpan(question, question.length, true);
    expect(span?.text).toBe('88-10 117th St, Richmond Hill');
    expect(question.slice(span?.end)).toBe(', and where is its community board?');
    expect(findAddressSpan('What’s licensed near 88-10 117th St, and where is its community board?', question.length, true)?.text)
      .toBe('88-10 117th St');
  });

  it('keeps a complete postal name that begins with a borough name', () => {
    for (const address of ['91-10 217th St, Queens Village, NY 11428', '91-10 217th St Queens Village NY 11428']) {
      const question = `What’s licensed near ${address}?`;
      const span = findAddressSpan(question, question.length, true);
      expect(span?.text).toBe('91-10 217th St, Queens Village 11428');
      expect(question.slice(span?.end)).toBe('?');
    }
  });

  it('ignores standalone numbers, temperatures, laws, completed prose and out-of-city addresses', () => {
    for (const text of [
      '375', 'Which district covers 375?', 'Is my apartment at 60°F warm enough?', 'Is 60 F warm enough?',
      'What does § 27-2029 say?', 'What does section 27-2029 cover?', 'What does 24 RCNY say?',
      'What has to happen within 10 days?', 'What’s licensed near 375 Greenwich St, Jersey City?',
      'What’s licensed near 375 Greenwich St in Hoboken?', 'Which district covers 375 Greenwich St NJ?',
      'Which district covers 375 Greenwich St., Philadelphia?', 'Which district covers 375 Greenwich St, Manhattan, NJ?',
      'Which district covers 88-10 117th St, Richmond Hill, CA 11418?',
      'Which district covers 88-10 117th St, Albany, NY 11418?',
      'Which district covers 88-10 117th St, Richmond Hill, NY 11373?',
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

  it('keeps 311 request drafts available for question suggestions without disabling real addresses', () => {
    for (const text of ['311 re', '311 service requests', '311 requests in Brooklyn']) {
      expect(findAddressSpan(text, text.length)).toBeUndefined();
    }
    const address = 'Which district covers 311 West Broadway, Manhattan?';
    expect(findAddressSpan(address, address.length, true)?.text).toBe('311 West Broadway, Manhattan');
  });

  it('keeps a reporting year before a comparison out of address autocomplete', () => {
    for (const [text, borough] of [
      ['How did poverty rates compare in 2024 between Queens and the Bronx?', 'Queens'],
      ['Compare 2024 across Queens and the Bronx.', 'Queens'],
      ['How did the poverty rates in 2024 compare between Manhattan and Brooklyn?', 'Manhattan'],
    ]) {
      expect(findAddressSpan(text, text.indexOf(borough) + borough.length)).toBeUndefined();
      expect(findAddressSpan(text, text.length, true)).toBeUndefined();
      expect(hasAddressText(text)).toBe(false);
    }
    const address = 'Which district covers 2024 Amsterdam Ave, Manhattan?';
    expect(findAddressSpan(address, address.length, true)?.text).toBe('2024 Amsterdam Ave, Manhattan');
  });
});
