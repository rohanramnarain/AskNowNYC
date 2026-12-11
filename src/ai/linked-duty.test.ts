import { describe, expect, it } from 'vitest';
import type { EvidencePassage } from './grounding';
import { findLinkedDuty, resolveLinkedDutyDetail } from './linked-duty';

const section = { citation: '§ 89-204', corpus: 'Example Code' };
const duty = 'Every facility manager shall place an emergency contact notice at each building entrance, provided that the notice remains accessible.';
const reference: EvidencePassage = {
  ...section, id:'reference', subdivision:'(a)',
  text:`a. Every facility manager shall maintain the insurance records on site. b. 1. ${duty} 2. The notice must stay legible.`,
};
const override: EvidencePassage = {
  ...section, id:'override', subdivision:'(d)',
  text: 'd. The provisions of subdivisions a and b of this section shall apply to the occupier when there is no facility manager.',
};
const prompt = 'I’m listed as the occupier. Is it my obligation to put an emergency contact notice at each building entrance?';

const linkFor = (question = prompt, passages = [reference, override]) => findLinkedDuty(question, passages);

describe('linked legal duties', () => {
  it('keeps an exact role override and referenced duty in a mixed-subdivision chunk', () => {
    expect(linkFor()).toEqual({
      option:{ sourceId:'override', quote:override.text.slice(3), condition:'there is no facility manager', question:'Is there a facility manager?' },
      duty:{ sourceId:'reference', quote:duty },
    });
  });

  it('requires the requested role and action and rejects an already supplied fact', () => {
    expect(linkFor('The occupier asked me to put an emergency contact notice at each building entrance. As a visitor, do I have to do that?')).toBeUndefined();
    expect(linkFor('My landlord acts as the occupier. Do I need to put an emergency contact notice at each building entrance?')).toBeUndefined();
    expect(linkFor('As the occupier, do I need to file the insurer’s annual payment documents?')).toBeUndefined();
    expect(linkFor('As the occupier, can I skip the duty to put an emergency contact notice at each building entrance?')).toBeUndefined();
    expect(linkFor(`There is no facility manager. ${prompt}`)).toBeUndefined();
  });

  it('requires the cited subdivision and same authority, and never selects a missing duty', () => {
    expect(linkFor(prompt, [override])).toBeUndefined();
    expect(linkFor(prompt, [{ ...reference, corpus:'Different Code' }, override])).toBeUndefined();
    expect(linkFor(prompt, [{ ...reference, subdivision:'(a)', text:`a. ${duty}` }, { ...override, text:override.text.replace('a and b', 'b') }])).toBeUndefined();
  });

  it('preserves the referenced party and chooses no answer when two distinct duties match equally', () => {
    expect(linkFor(prompt, [{ ...reference, text:reference.text.replaceAll('facility manager', 'tenant') }, override])).toBeUndefined();
    const other: EvidencePassage = { ...reference, id:'other', subdivision:'(b)(2)', text:'2. Every facility manager shall place an updated emergency contact notice at each building entrance.' };
    expect(linkFor(prompt, [reference, other, override])).toBeUndefined();
  });

  it('resolves a clear detail with both citations and withholds uncertain or contradictory details', () => {
    const link = linkFor()!;
    expect(resolveLinkedDutyDetail(link, 'There is no facility manager for this building. I am the occupier.')).toEqual([
      { sourceId:'override', quote:override.text.slice(3), kind:'rule', text:'Yes under the cited provision. Because there is no facility manager, this provision assigns the occupier the duty shown below.' },
      { sourceId:'reference', quote:duty, kind:'excerpt', text:duty },
    ]);
    expect(resolveLinkedDutyDetail(link, 'There is a facility manager.')?.[0].text).toContain('does not transfer');
    expect(resolveLinkedDutyDetail(link, 'Yes.')?.[0].text).toMatch(/^No under/);
    expect(resolveLinkedDutyDetail(link, 'No.')?.[0].text).toMatch(/^Yes under/);
    expect(resolveLinkedDutyDetail(link, 'There is no facility manager. I am the facility manager.')).toBeUndefined();
    expect(resolveLinkedDutyDetail(link, 'I am not sure if there is a facility manager.')).toBeUndefined();
  });
});
