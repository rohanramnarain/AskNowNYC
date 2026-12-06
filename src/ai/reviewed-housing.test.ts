import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { reviewedHousing } from './reviewed-housing';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const housing = passages.filter(passage => ['§ 27-2018.1', '§ 27-2018.2', '§ 27-2009.1', '§ 27-2047', '§ 16-120.2'].includes(passage.citation));
const bedbugs = 'I’m signing a lease on my Brooklyn apartment this week. The owner says the notice in the lobby is enough. Do I get my own copy of the previous year’s bedbug history?';
const waived = 'My private NYC apartment building has a no-pets lease. My cat has lived with me openly since I moved in four months ago, and the owner knew from day one. Is the no-pets clause waived?';
const knows = 'My apartment lease prohibits pets. The owner hasn’t started a case. I’ve kept my lawful cat openly for five months. Is the no-pet clause waived?';
const mail = 'My apartment building has no individual mailboxes. The owner gets our mail and has the superintendent hand it to us promptly. Does the city housing code require the landlord to add mailboxes?';
const compactor = 'Our NYC apartment building is a Class A multiple dwelling with four stories and was built in 1972. Is the owner required to install a trash compactor under the city’s refuse-compacting rule?';

describe('reviewed housing replies', () => {
  it('distinguishes a vacancy lease’s notice from an annual report or renewal posting', () => {
    const initial = reviewedHousing(bedbugs, housing);
    expect(initial).toMatchObject({
      status: 'clarify',
      condition: { question: expect.stringMatching(/vacancy lease.*renewing/), sourceId: 'admin_code-0-0-0-60349-1' },
    });
    const vacancy = reviewedHousing(`${bedbugs}\nIt’s a vacancy lease for an apartment I’m moving into for the first time.`, housing);
    expect(vacancy).toMatchObject({
      status: 'answered',
      claims: [{ quote: expect.stringContaining('an owner shall furnish to each tenant signing a vacancy lease'),
        text: expect.stringMatching(/^Yes.*previous year’s bedbug history for the apartment and the building.*does not fulfill/) }],
    });
    const renewal = reviewedHousing(`${bedbugs}\nI’m renewing my current lease.`, housing);
    expect(renewal).toMatchObject({
      status: 'answered',
      claims: [{ quote: expect.stringContaining('or (ii) post, in a prominent public location'),
        text: expect.stringMatching(/^On renewal.*report and the city-approved information notice.*post both/) }],
    });
    expect(reviewedHousing(`${bedbugs}\nI never signed a vacancy lease.`, housing)).toMatchObject({ status: 'insufficient' });
  });

  it('asks about timely court action when the owner already knew and denies the automatic waiver if enforcement started', () => {
    expect(reviewedHousing(waived, housing)).toMatchObject({
      status: 'clarify',
      condition: { question: expect.stringMatching(/court case.*first three months/), sourceId: 'admin_code-0-0-0-60176-2' },
    });
    const timely = reviewedHousing(`${waived}\nThe owner filed a court action to enforce the no-pets lease clause two months after I moved in.`, housing);
    expect(timely).toMatchObject({
      status: 'answered',
      claims: [{
        quote: expect.stringContaining('fails within this three month period to commence a summary proceeding or action'),
        text: expect.stringMatching(/^No automatic waiver.*case to enforce.*within the first three months/),
      }],
    });
    expect(reviewedHousing(`${waived}\nThe owner complained and wrote me a letter two months after I moved in.`, housing))
      .toMatchObject({ status: 'insufficient' });
  });

  it('asks about owner or agent knowledge when the court filing fact is given', () => {
    expect(reviewedHousing(knows, housing)).toMatchObject({
      status: 'clarify',
      condition: { question: expect.stringMatching(/owner or their agent know/), sourceId: 'admin_code-0-0-0-60176-2' },
    });
    const unaware = reviewedHousing(`${knows}\nNeither the owner nor the agent knew about the cat at any time.`, housing);
    expect(unaware).toMatchObject({
      status: 'answered',
      claims: [{ quote: expect.stringContaining('the owner or his or her agent has knowledge of this fact'),
        text: expect.stringMatching(/^No automatic waiver.*neither knew/) }],
    });
    expect(reviewedHousing(`${knows}\nThe landlord might have heard about my cat.`, housing))
      .toMatchObject({ status: 'insufficient' });
  });

  it('keeps substantive damage and public-housing carveouts with the complete general waiver rule', () => {
    const bothFacts = `${waived.replace('Is the no-pets clause waived?', 'The owner has not started a case.')} Is the no-pets clause waived?`;
    expect(reviewedHousing(bothFacts, housing)).toMatchObject({
      status: 'answered',
      claims: [
        { text: expect.stringMatching(/covered multiple dwelling.*three months.*owner or their agent knows/) },
        { text: expect.stringMatching(/damage.*nuisance.*health, safety or welfare/) },
        { text: expect.stringMatching(/Housing Authority is exempt/) },
      ],
    });
  });

  it('explains prompt distribution as an alternative without giving a ruling on federal postal law', () => {
    expect(reviewedHousing(mail, housing)).toMatchObject({
      status: 'answered',
      claims: [{
        quote: expect.stringContaining('employees for prompt distribution to the occupants; or (2) Provide and maintain approved mail receptacles'),
        text: expect.stringMatching(/^No under the city housing code.*owner.*agent or an employee.*prompt distribution.*approved mailboxes and a resident directory/),
      }],
    });
    expect(reviewedHousing('Does federal law say my landlord must add mailboxes in our apartment building?', housing)).toBeUndefined();
  });

  it('requires exact governing text and withholds unsupported routes', () => {
    expect(reviewedHousing(bedbugs, housing.filter(passage => passage.citation !== '§ 27-2018.1'))).toMatchObject({ status: 'insufficient' });
    expect(reviewedHousing(waived, housing.filter(passage => passage.subdivision !== '(b)'))).toMatchObject({ status: 'insufficient' });
    expect(reviewedHousing(mail, housing.map(passage => ({ ...passage, text: passage.text.replace('prompt distribution', 'distribution within a month') }))))
      .toMatchObject({ status: 'insufficient' });
    expect(reviewedHousing('Have NYC landlords installed enough window guards?', housing)).toBeUndefined();
  });
});

describe('the multiple-dwelling compactor threshold', () => {
  it('asks for occupied units, cites subdivision (b), and keeps the eleven-unit answer scoped', () => {
    const initial = reviewedHousing(compactor, housing);
    expect(initial).toMatchObject({
      status: 'clarify',
      condition: { question: expect.stringMatching(/how many occupied dwelling units/i),
        condition: 'occupied by twelve or more dwelling units', sourceId: 'admin_code-0-0-0-216697-2' },
    });
    const resolved = reviewedHousing(`${compactor}\nThe building has eleven dwelling units, and all eleven are occupied.`, housing);
    expect(resolved).toMatchObject({
      status: 'answered',
      claims: [{ sourceId: 'admin_code-0-0-0-216697-2', quote: initial?.status === 'clarify' ? initial.condition.quote : '',
        text: expect.stringMatching(/^No under this compactor provision.*11 occupied dwelling units.*12-unit threshold/) }],
    });
  });

  it.each(['12', 'There are twelve occupied apartments.', 'The building has 12 dwelling units and all of them are occupied.'])(
    'recognizes twelve as within the rule for %s',
    detail => {
      expect(reviewedHousing(`${compactor}\n${detail}`, housing)).toMatchObject({
        status: 'answered',
        claims: [{ text: expect.stringMatching(/^Yes under this provision.*12 occupied units.*meets?|^Yes under this provision.*12 occupied units meet/) }],
      });
    },
  );

  it.each([
    'There are eleven apartments.',
    'There are twelve units, but I do not know how many are occupied.',
    'There are eleven or twelve occupied apartments.',
    'It has 12 apartments, and all eleven are occupied.',
    'Maybe eleven.',
  ])('does not infer occupancy from %s', detail => {
    expect(reviewedHousing(`${compactor}\n${detail}`, housing)).toEqual({ status: 'insufficient' });
  });

  it('requires the exact governing text and known building height, age and occupancy class', () => {
    const inadequate = housing.filter(passage => passage.id !== 'admin_code-0-0-0-216697-2');
    const amended = housing.map(passage => ({ ...passage, text: passage.text.replace('twelve or more dwelling units', 'ten or more dwelling units') }));
    expect(reviewedHousing(compactor, inadequate)).toEqual({ status: 'insufficient' });
    expect(reviewedHousing(compactor, amended)).toEqual({ status: 'insufficient' });
    for (const question of [
      compactor.replace('1972', '1968'),
      compactor.replace('was built in 1972', 'was not built in 1972'),
      compactor.replace('four stories', 'three stories'),
      compactor.replace('Class A', 'Class B'),
    ]) expect(reviewedHousing(question, housing)).toEqual({ status: 'insufficient' });
  });
});
