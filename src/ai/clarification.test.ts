import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CorpusManifest, Passage } from '../search/types';
import { clarifyQuestion } from './clarification';

const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
const relevant = passages.filter(passage => ['§ 20-840', '§ 27-2081', '§ 27-2087', '§ 24-163'].includes(passage.citation));
const traffic = passages.filter(passage => passage.titleNumber === '34' && ['§ 4-03', '§ 4-06', '§ 4-08'].includes(passage.citation));
const dining = passages.filter(passage => ['§ 19-101', '§ 19-160'].includes(passage.citation));
const parks = passages.filter(passage => passage.titleNumber === '56' && passage.citation === '§ 1-05');

describe('evidence-based follow-ups', () => {
  it('asks for the payment channel rather than inferring where an online order is paid', () => {
    const question = 'The deli’s app says my pickup order has to be cashless. Can it do that?';
    expect(clarifyQuestion(question, relevant)).toContain('pay at the store in person');
    expect(clarifyQuestion(question + ' I paid online.', relevant)).toBeUndefined();
    expect(clarifyQuestion('I offered a $50 bill at the register and the store refused cash. Is that allowed?', relevant)).toBeUndefined();
    expect(clarifyQuestion(question + '\nAt the store, a $10 bill.', relevant)).toBeUndefined();
    expect(clarifyQuestion(question + '\nI paid online.', relevant)).toBeUndefined();
  });

  it('asks how a specific below-grade space is classified and approved for occupancy', () => {
    expect(clarifyQuestion('Can I legally rent out the lower cellar in my house?', relevant)).toContain('certificate of occupancy');
    expect(clarifyQuestion('Can I legally rent this space in my two-family house? The city lists it as a cellar and the certificate of occupancy lists it for residential use.', relevant)).toBeUndefined();
    const question = 'Can I rent out this below-ground unit? I don’t know the building type or what the occupancy certificate says.';
    expect(clarifyQuestion(question, relevant)).toContain('building type');
    expect(clarifyQuestion(question + '\ntwo-family house, classified as a basement, certificate lists it', relevant)).toBeUndefined();
    const approvedUse = clarifyQuestion('Can I legally rent the classified basement in my two-family house?', relevant);
    expect(approvedUse).toMatch(/certificate of occupancy/);
    expect(approvedUse).not.toMatch(/building type|classified as a basement/);
  });

  it('asks where a vehicle idled only when the location can change the applicable limit', () => {
    expect(clarifyQuestion('Could I be ticketed for idling my car for two minutes?', relevant)).toContain('next to a school');
    expect(clarifyQuestion('Could I be ticketed for idling my car for two minutes in a city park?', relevant)).toBeUndefined();
    expect(clarifyQuestion('Could I be ticketed for idling my car for 30 minutes?', relevant)).toBeUndefined();
    const question = 'I idled my car for two minutes but I don’t know if there was a school or park nearby.';
    expect(clarifyQuestion(question, relevant)).toContain('next to a school');
    expect(clarifyQuestion(question + '\non a regular street away from a school or park', relevant)).toBeUndefined();
  });

  it('leaves general questions and unsupported topics to other answer paths', () => {
    expect(clarifyQuestion('What are the penalty amounts for a cashless store?', relevant)).toBeUndefined();
    expect(clarifyQuestion('Who will win my team’s next game?', relevant)).toBeUndefined();
    expect(clarifyQuestion('Can I rent a basement in my home in New Jersey?', relevant)).toBeUndefined();
    expect(clarifyQuestion('Can I legally rent the basement in my house?', [])).toBeUndefined();
  });

  it('asks for the posted restrictions on a parking space without asking for an exact address', () => {
    const question = 'How long can I leave my car in this street parking space?';
    expect(clarifyQuestion(question, traffic)).toBe('What does the posted sign or meter say for that space, and when do you want to park there?');
    expect(clarifyQuestion(question + '\nTwo hour parking, I got here at 3 p.m.', traffic)).toBeUndefined();
    expect(clarifyQuestion(question + '\nSign says No Parking from 8 a.m. to 10 a.m.', traffic)).toBe('What day and time do you want to park there?');
    expect(clarifyQuestion(question + '\nSign says No Parking from 8 a.m. to 10 a.m.\nMonday at 11 a.m.', traffic)).toBeUndefined();
    expect(clarifyQuestion('Can I park at this meter? The sign says one hour.', traffic)).toBeUndefined();
    expect(clarifyQuestion('What are the general parking rules in the city?', traffic)).toBeUndefined();
    expect(clarifyQuestion('Can I contest the ticket I got on this block for parking?', traffic)).toBeUndefined();
    expect(clarifyQuestion(question, traffic.filter(passage => passage.citation !== '§ 4-08'))).toBeUndefined();
  });

  it('uses the sign authorizing the turn rather than inferring from a red light or a bus lane', () => {
    const question = 'May I make a left on the red light at this New York City intersection?';
    expect(clarifyQuestion(question, traffic)).toMatch(/official sign.*intersection/);
    expect(clarifyQuestion(question + '\nNo.', traffic)).toBeUndefined();
    expect(clarifyQuestion(question + '\nThe sign allows a left on red.', traffic)).toBeUndefined();
    expect(clarifyQuestion('What is the NYC rule on turning right on red?', traffic)).toBeUndefined();
    expect(clarifyQuestion('Can I turn right at the red arrow at this intersection?', traffic)).toBeUndefined();
    expect(clarifyQuestion(question, traffic.filter(passage => passage.citation !== '§ 4-03'))).toBeUndefined();
  });

  it('asks about the posted vehicle speed limit at a specific site', () => {
    const question = 'What speed limit applies to my car on this block?';
    expect(clarifyQuestion(question, traffic)).toBe('What speed limit is posted on that street?');
    expect(clarifyQuestion(question + '\n20 mph', traffic)).toBeUndefined();
    expect(clarifyQuestion('What is the default speed limit in New York City?', traffic)).toBeUndefined();
  });

  it('checks whether a restaurant plans to occupy public space', () => {
    const question = 'Can we put patio tables in front of our restaurant without an outdoor dining permit?';
    expect(clarifyQuestion(question, dining)).toMatch(/public sidewalk.*private property/);
    expect(clarifyQuestion(question + '\nThe tables will be on the public sidewalk.', dining)).toBeUndefined();
    expect(clarifyQuestion(question + '\nThey will sit entirely on private property.', dining)).toBeUndefined();
    expect(clarifyQuestion('How much does the sidewalk café license cost?', dining)).toBeUndefined();
    expect(clarifyQuestion(question, traffic)).toBeUndefined();
  });

  it('asks whether a particular park path is open to cycling', () => {
    const question = 'Can I bike down this park path?';
    expect(clarifyQuestion(question, parks)).toMatch(/park road, a bike path/);
    expect(clarifyQuestion(question + '\nIt is a bike path.', parks)).toBeUndefined();
    expect(clarifyQuestion('Where may people bike in NYC parks?', parks)).toBeUndefined();
  });

  it('checks an explicitly unknown fact against a condition in the retrieved rule', () => {
    const regulation = { id: 'sample', corpus: 'Rules of the City of New York', citation: '§ 1-02', title: 'Roof work',
      text: 'An owner may conduct roof work only if the inspector issues written approval.' };
    const question = 'Can I do work on this roof? I don’t know whether the inspector issued written approval.';
    expect(clarifyQuestion(question, [regulation])).toBe('Can you confirm whether the inspector issued written approval?');
    expect(clarifyQuestion(question + '\nYes.', [regulation])).toBeUndefined();
    expect(clarifyQuestion(question + '\nThe inspector issued written approval.', [regulation])).toBeUndefined();
    expect(clarifyQuestion(question.replace('written approval', 'verbal directions'), [regulation])).toBeUndefined();
    expect(clarifyQuestion(question, [])).toBeUndefined();
  });
});
