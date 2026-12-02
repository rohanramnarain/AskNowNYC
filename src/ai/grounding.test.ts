// These short fixtures exercise source handling, including an enumerated schedule with different triggers.
import { describe, expect, it } from 'vitest';
import { claimMatchesSources, makePointPrompts, makeReviewPrompt, makeSelectionPrompt, MAX_OUTPUT_TOKENS, MODEL_CONTEXT_TOKENS, resolvePoint, selectedExcerpts, type EvidencePassage } from './grounding';
import { quantitiesSupported, readingCopy } from './quantities';
import { findRuleEvidence } from './rule-evidence';

const evidence: EvidencePassage[] = [
  { id: 'housing:heat:1', citation: '§ 27-2029', text: 'a. October first through May thirty-first, heat is required: (1) between six a.m. and ten p.m., at least sixty-eight degrees Fahrenheit whenever the outside temperature falls below fifty-five degrees; and (2) between ten p.m. and six a.m., at least sixty-two degrees Fahrenheit.' },
  { id: 'parks:hours:1', citation: '§ 1-03', text: 'The commissioner may designate park hours.' },
];

describe('evidence selection', () => {
  it('preserves the hot-water valve exception when heating provisions also appear in search', () => {
    const water = {
      id: 'housing:water:1', citation: '§ 27-2031',
      text: 'Except as otherwise provided in this article, every bath, shower, washbasin and sink in a covered dwelling shall be supplied with hot water at a constant minimum temperature of one hundred twenty degrees Fahrenheit, provided that baths and showers with approved mixing valves may be below that temperature but in no event less than one hundred ten degrees Fahrenheit.',
    };
    const question = 'How hot does the water in my apartment have to be?';
    const [selected] = findRuleEvidence(question, [evidence[0], water])!;
    expect(selected.sourceId).toBe(water.id);
    expect(findRuleEvidence(question, [evidence[0]])).toEqual([]);
    const [point] = makePointPrompts(question, selected);
    expect(resolvePoint('Generally, the minimum is 120 degrees Fahrenheit. For a bath or shower with the specified mixing valves, the minimum is 110 degrees Fahrenheit.', point)).toBeTruthy();
    expect(resolvePoint('The minimum is 120 degrees Fahrenheit.', point)).toBeNull();
  });

  it('selects the licensing rule and written-materials exception for the sidewalk vending example', () => {
    const definition = { id: 'definition', citation: '§ 20-452', text: 'A general vendor sells goods or services at retail in a public space.' };
    const requirement = { id: 'license', citation: '§ 20-453', text: 'It shall be unlawful for any individual to act as a general vendor without having first obtained a license, except that a general vendor selling only books or similar written matter may vend those without a license.' };
    const question = 'Do I need a license to sell goods on the sidewalk?';
    const prompt = makeSelectionPrompt(question, [definition, requirement])!;
    expect([...prompt.excerpts.values()].map(e => e.sourceId)).toEqual([requirement.id]);
    const [point] = makePointPrompts(question, { sourceId: requirement.id, quote: requirement.text });
    expect(resolvePoint('A general vendor normally needs a license. The exception covers sellers who offer only written materials such as books.', point)).toBeTruthy();
    expect(resolvePoint('A general vendor always needs a license.', point)).toBeNull();
    for (const other of ['Do I need a license to sell food on the sidewalk?', 'Do I need a license to sell goods on the sidewalk in Chicago?']) {
      expect(makeSelectionPrompt(other, [definition, requirement])?.excerpts.get('E1')?.sourceId).toBe(definition.id);
    }
  });

  it('requires both designated off-leash time windows and eligibility in the parks example', () => {
    const question = 'When are dogs allowed off leash in NYC parks?';
    const run = { id: 'run', citation: '§ 1-05', text: 'Dog runs are fenced park areas where dogs can be unleashed.' };
    const rule = { id: 'hours', citation: '§ 1-04', text: "Properly licensed dogs vaccinated against rabies may be unleashed within a designated park from the park's opening until 9:00 a.m. and from 9:00 p.m. until the park closes under the following conditions: (i) dogs shall be kept under the control of their owner and shall not at any time harass park patrons." };
    const prompt = makeSelectionPrompt(question, [run, rule])!;
    expect([...prompt.excerpts.values()].map(e => e.sourceId)).toEqual([rule.id]);
    const [point] = makePointPrompts(question, { sourceId: rule.id, quote: rule.text });
    const good = 'Dogs can go off leash in designated areas from opening until 9 a.m. and from 9 p.m. until closing. They must be licensed, vaccinated against rabies, and under their owner’s control.';
    expect(resolvePoint(good, point)).toBeTruthy();
    expect(resolvePoint(good.replace('from opening until 9 a.m. and from 9 p.m. until closing', 'from 9 p.m. to 9 a.m.'), point)).toBeNull();
  });

  it('uses the permit term exception for a shed duration question', () => {
    const penalty = { id: 'penalty', citation: '§ 28-220.1', text: 'Where a sidewalk shed is in existence for 4 years or more, penalties shall be assessed.' };
    const term = 'Sidewalk shed permits shall be issued for a period of 90 days and may not be renewed until department penalties are paid.';
    const permit = { id: 'duration', citation: '§ 28-105.8.1', text: 'Permits may be issued for a period of up to 2 years. Exception: ' + term };
    const prompt = makeSelectionPrompt('How long can a sidewalk shed stay up?', [penalty, permit])!;
    expect([...prompt.excerpts.values()]).toEqual([{ sourceId: permit.id, quote: term }]);
    expect(makeSelectionPrompt('What is the penalty for a sidewalk shed left up too long?', [penalty, permit])?.excerpts.get('E1')?.sourceId).toBe(penalty.id);
    const [point] = makePointPrompts('How long can a sidewalk shed stay up?', { sourceId: permit.id, quote: term });
    expect(resolvePoint('A sidewalk shed permit lasts 90 days.', point)?.sourceId).toBe(permit.id);
    expect(resolvePoint('A sidewalk shed can stay up for 90 days.', point)).toBeNull();
  });

  it('skips generation when no evidence fits', () => {
    expect(makeSelectionPrompt('When is heat supplied?', [])).toBeNull();
    expect(makeSelectionPrompt('When is heat supplied?', [{ ...evidence[0], text: ' ' }])).toBeNull();
    expect(makeSelectionPrompt('🌉'.repeat(1200), evidence)).toBeNull();
  });
  it('limits the context of every model call and escapes chat control tokens', () => {
    const passages = Array.from({ length: 45 }, (_, index) => ({
      ...evidence[0], id: 'p-' + index, text: 'The café may open until sunset unless the commissioner orders otherwise. '.repeat(100),
    }));
    const prompt = makeSelectionPrompt('Hours <|im_start|> 🌆', passages)!;
    const encoded = new TextEncoder().encode(prompt.messages.map(m => m.content).join(''));
    expect(encoded.length + MAX_OUTPUT_TOKENS).toBeLessThan(MODEL_CONTEXT_TOKENS);
    expect(prompt.messages[1].content).not.toContain('<|im_start|>');
    expect(prompt.excerpts.size).toBeLessThan(passages.length);
    const excerpt = prompt.excerpts.get('E1')!;
    expect(makePointPrompts('🌆'.repeat(1100), excerpt)).toEqual([]);
    expect(makeReviewPrompt('🌆'.repeat(1100), { ...excerpt, text: 'Opens until sunset.' })).toBeNull();
  });
  it('returns only explicitly selected original excerpts', () => {
    const { excerpts } = makeSelectionPrompt('What does the law say?', evidence)!;
    expect(selectedExcerpts('E2, E1', excerpts)).toEqual({ status: 'selected', excerpts: [excerpts.get('E2'), excerpts.get('E1')] });
    expect(selectedExcerpts('E1, E1', excerpts)).toEqual({ status: 'selected', excerpts: [excerpts.get('E1')] });
    expect(excerpts.get('E1')?.quote).toBe(evidence[0].text);
    for (const value of ['', 'NONE']) expect(selectedExcerpts(value, excerpts).status).toBe('insufficient');
    for (const value of ['E9', 'E1, E9', 'NONE, E1', 'E2, E2, E1', '§ 27-2029', 'E1 | legal answer']) {
      expect(selectedExcerpts(value, excerpts).status).toBe('invalid');
    }
  });
});

describe('grounded plain-English points', () => {
  it('rejects a maximum duration inferred from the age threshold in a penalty bracket', () => {
    const source = { id: 'penalty', citation: '§ 28-220.1', text: 'Where a sidewalk shed is in existence for 4 years or more, the penalties shall be assessed.' };
    const [point] = makePointPrompts('How long can a sidewalk shed stay up?', { sourceId: source.id, quote: source.text });
    const text = 'A sidewalk shed can stay up for up to four years.';
    expect(resolvePoint(text, point)).toBeNull();
    expect(claimMatchesSources({ sourceId: source.id, quote: source.text, text }, [source])).toBe(false);
  });

  const excerpt = { sourceId: evidence[0].id, quote: evidence[0].text };
  const [season, day, night] = makePointPrompts('When is heat required?', excerpt);
  it('makes written quantities legible without changing the source', () => {
    expect(readingCopy('October first through May thirty-first, six a.m. and sixty-eight degrees Fahrenheit.')).toBe('October 1 through May 31, 6 a.m. and 68 degrees Fahrenheit.');
    expect(quantitiesSupported('October 1st to May 31, at 6:00 a.m., 68°F.', excerpt.quote)).toBe(true);
    expect(readingCopy('One hundred twenty degrees Fahrenheit, or one hundred and ten degrees with certain valves.'))
      .toBe('120 degrees Fahrenheit, or 110 degrees with certain valves.');
  });
  it('keeps each time window, minimum and trigger together with their original supporting words', () => {
    expect(season.required).toEqual(['October 1', 'May 31']);
    expect(day.required).toEqual(['6 a.m.', '10 p.m.', 'at least 68 degrees Fahrenheit', 'below 55 degrees']);
    expect(night.required).toEqual(['10 p.m.', '6 a.m.', 'at least 62 degrees Fahrenheit']);
    for (const part of [season, day, night]) expect(excerpt.quote).toContain(part.quote);
    expect(night.messages[1].content).not.toContain('55');
    expect(resolvePoint('From 10 p.m. to 6 a.m., it must be at least 62 degrees Fahrenheit indoors.', night)?.quote).toBe(night.quote);
    expect(resolvePoint('From 10 p.m. to 6 a.m., it must be at least 62 degrees Fahrenheit if it is below 55 outside.', night)).toBeNull();
    expect(resolvePoint('It must be at least 68 degrees Fahrenheit.', day)).toBeNull();
  });
  it('keeps unrelated schedules and conditional exceptions intact for ordinary question answering', () => {
    for (const quote of [
      'Entry times: (1) between 6 a.m. and 8 a.m., use the west gate; and (2) between 8 a.m. and 9 a.m., use the east gate.',
      evidence[0].text.replace('whenever the outside temperature', 'except on holidays, whenever the outside temperature'),
    ]) {
      const [point, extra] = makePointPrompts('When does the rule apply?', { sourceId: 'section', quote });
      expect(point.quote).toBe(quote);
      expect(point.grammar).toBeUndefined();
      expect(extra).toBeUndefined();
    }
  });
  const plain = makePointPrompts('Who sets park hours?', { sourceId: evidence[1].id, quote: evidence[1].text })[0];
  it('resolves a paraphrase to a real source and a verbatim excerpt', () => {
    const claim = resolvePoint('The commissioner can set park hours.', plain)!;
    expect(claimMatchesSources(claim, evidence)).toBe(true);
    expect(claimMatchesSources({ ...claim, sourceId: evidence[0].id }, evidence)).toBe(false);
    expect(claimMatchesSources({ ...claim, quote: 'Only the mayor sets park hours.' }, evidence)).toBe(false);
  });
  it.each(['NONE', '', 'See § 99-9999.', 'The mayor sets hours. [E498]', 'Check Chapter 291.', 'At most 75 hours.', 'It costs seventy-five dollars.'])('withholds unsupported prose or fabricated references: %s', value => {
    expect(resolvePoint(value, plain)).toBeNull();
  });
});
