import { expect, it } from 'vitest';
import { isSchoolFundingDraft, parseSchoolFundingQuestion } from '../neighborhood-data/school-funding';
import { parsePickupQuestion } from '../trash-pickup/query';
import { addressSlot, suggestQuestions } from './question-suggestions';
import { capabilities, resolveCapability } from './registry';

const address = '360 Adams St, Brooklyn';
const fixtures = [
  ['laws', '56 RCNY off leash', 'Does 56 RCNY allow dogs off leash in NYC parks?'],
  ['neighborhood', 'SLAM permits', 'Show SLAM outdoor dining permits near ' + address],
  ['after-hours', 'DOB AHV', 'Show DOB AHVs near ' + address + ' on November 28, 2026'],
  ['building-records', 'HPD violations', 'Show HPD open violations at 101 Post Ave, Manhattan'],
  ['building-records', 'HCR rent stabilization', 'Is 101 Post Ave, Manhattan listed with HCR for rent stabilization?'],
  ['stormwater', 'rain flood map', 'Show heavy-rain flood depth near ' + address],
  ['free-wifi', 'Link kiosk', 'Where is a free Link kiosk near ' + address + '?'],
  ['step-free', 'SIR no stairs', 'Find an SIR station with no stairs near 1 Bay St, Staten Island'],
  ['restaurants', 'ABCEats', 'Show ABCEats A-grade restaurants near ' + address],
  ['open-streets', 'car-free streets', 'Find car-free streets near ' + address + ' on December 18, 2026'],
  ['council-bills', 'council bill broadband', 'Show the history of Int. 1122-2024.'],
  ['city-contracts', 'crol bid queens tree', 'When is the CROL bid 84627B0037 due?'],
  ['city-awards', 'QG-724M award', 'Who won the QG-724M Queens park tree-planting bid?'],
  ['capital-funding', 'capital funding McKinley', 'How much FY2027 capital funding did the Council adopt for McKinley Park Library?'],
  ['capital-timeline', 'OMB capital commitment P D018', 'How did planned commitments for capital budget line P D018 change?'],
  ['capital-spending', 'Bronx library project spending', 'How much did the City spend on the Bronx Library project in FY2026?'],
  ['accountability', 'RABRC', 'Did the City Council reject the 911 report waiver?'],
  ['public-hearings', 'CROL hearings', 'Find public hearings in CROL near ' + address + ' on December 9, 2026'],
  ['council-funding', 'FY27 Schedule C Sanch', 'Find FY2027 Schedule C awards by Sanchez'],
  ['bus-performance', 'bus speeds M15', 'Compare M15 bus speeds in November 2025 and November 2026.'],
  ['traffic-crashes', 'NYPD MVCs cyclists injured', 'How many cyclists were injured in NYPD MVCs near ' + address + ' in 2025?'],
  ['traffic-crashes', 'ped injury MVCs', 'Show ped injury MVCs near ' + address + ' in 2025'],
  ['restrooms', 'comfort station', 'Find public comfort stations near ' + address],
  ['public-computers', 'library PC', 'Find a library PC near ' + address + ' on Saturday'],
  ['public-seating', 'backrest', 'Where can I find a bench with a backrest near ' + address + '?'],
  ['park-projects', 'DPR capital projects', 'Find DPR capital projects near ' + address],
  ['trash-pickup', 'DSNY collection schedule', 'What is the DSNY collection schedule at 8122 3 Ave, Brooklyn?'],
  ['alternate-parking', 'ASP', 'Is ASP suspended near ' + address + ' on December 25, 2026?'],
  ['rain-gardens', 'bioswales', 'Show bioswales near ' + address],
  ['boundaries', 'NYPD precinct', 'Which NYPD precinct covers ' + address + '?'],
  ['urban-heat', 'heat island', 'How does the heat island near ' + address + ' compare with NYC?'],
  ['bikestat', 'e-bike tickets', 'How many e-bike tickets near ' + address + ' in 2025?'],
  ['foodscape', 'food bank saturday', 'Which food banks near ' + address + ' are open on Saturdays?'],
  ['foodscape', 'food bank Saturday, and how do I apply for food stamps?', 'Which food banks serve Saturday near ' + address + ', and how do I apply for food stamps?'],
  ['street-trees', 'street tree inventory', 'Show the street tree inventory near ' + address],
  ['playgrounds', 'ADA toilets playgrounds', 'Find playgrounds with ADA toilets near ' + address],
  ['neighborhood-data', 'Poverty Atlas', 'What was the Bronx poverty rate from Poverty Atlas in 2024?'],
  ['neighborhood-data', 'broadband adoption', 'How did broadband adoption near ' + address + ' compare with NYC in 2024?'],
  ['neighborhood-data', 'Workforce1', 'Where can I sign up for free Workforce1 training?'],
  ['neighborhood-data', 'retail placements', 'What share of retail placements were part time?'],
  ['boardstat', 'NYC311 requests', 'NYC311 count for Brooklyn CB 4 in October 2026'],
  ['community-budget', 'CB 4 budget', 'What was Brooklyn CB 4’s adopted budget for FY2027?'],
  ['laws', 'ISP policies LL 153 of 2025', 'What ISP policies must LL 153 of 2025 disclose?'],
  ['laws', 'Liberty Link surveillance', 'Can NYC’s Liberty Link broadband plan promote surveillance?'],
] as const;

function routedArea(question: string) {
  const selected = resolveCapability(question, { area: 'neighborhood' });
  return selected.kind === 'ready' || selected.kind === 'missing' ? capabilities[selected.invocation.id].area : selected.kind;
}

it('audits every registry area, including separately routed variants of the same tool', () => {
  expect(new Set(fixtures.map(([area]) => area))).toEqual(new Set(Object.values(capabilities).map(({ area }) => area)));
});

it.each(fixtures)('agrees on %s when residents type %s', (area, draft, direct) => {
  expect(routedArea(direct)).toBe(area);
  const suggestions = suggestQuestions(draft, 'neighborhood');
  expect(suggestions[0]?.area).toBe(area);
  expect(routedArea(suggestions[0].question.replace(addressSlot, address))).toBe(area);
});

it('recognizes a school DBN through the dedicated school autocomplete path', () => {
  const question = 'How much funding did DBN 15K261 get in 2024–25?';
  expect(isSchoolFundingDraft(question)).toBe(true);
  expect(routedArea(question)).toBe('neighborhood-data');
  expect(parseSchoolFundingQuestion(question)).toMatchObject({ scope: 'school' });
});

it('keeps unsupported or ambiguous shorthand from changing the result', () => {
  const compost = 'When is DSNY organics collection at 8122 3 Ave, Brooklyn?';
  expect(routedArea(compost)).toBe('trash-pickup');
  expect(parsePickupQuestion(compost)).toMatchObject({ kind: 'unsupported', message: expect.stringContaining('compost') });
  expect(suggestQuestions('DSNY organics collection', 'neighborhood')).toEqual([]);
  expect(parsePickupQuestion('Will DSNY collect compost on Christmas Day 2026?'))
    .toMatchObject({ kind: 'ready', parameters: { date: '2026-12-25' } });
  expect(routedArea('Is my rent stabilized apartment exempt from window guards?')).toBe('laws');
  expect(routedArea('Where do I report an MVC with form MV-104?')).toBe('laws');
  expect(routedArea('Explain the MVC software architecture')).toBe('laws');
  expect(suggestQuestions('Is my Liberty Link connection eligible for a free upgrade?', 'neighborhood')).toEqual([]);
  expect(suggestQuestions('What does LL 153 require?', 'neighborhood')).toEqual([]);
});
