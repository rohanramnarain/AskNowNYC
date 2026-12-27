import { describe, expect, it } from 'vitest';
import { resolveComposerCapability, shouldPreviewTool } from './composer-routing';
import { findAddressSpan, hasAddressText } from '../addresses/address-span';
import { parseParkingQuestion } from '../alternate-parking/query';
import { foodSnapHandoff } from '../foodscape/snap';
import { parseFoodQuestion } from '../foodscape/query';
import { parseNeighborhoodDataQuestion } from '../neighborhood-data/query';
import { parsePlaygroundQuestion } from '../playgrounds/query';
import { parseRestaurantQuestion } from '../restaurants/query';
import { trafficCrashFilter } from '../traffic-crashes/query';
import { parseCitationLookup, requestedCitationQuery } from '../search/citations';
import { isOutdoorWeatherQuestion } from '../urban-heat/query';

describe('inferred composer tools', () => {
  it.each([
    ['Look up marijuana licenses close to 2 Journal Square, Jersey City NJ 07306', 'neighborhood.records'],
    ['Can I see construction variances for November 28 by 350 Fifth Ave?', 'after_hours.permits'],
    ['Show stormwater flooding in Sunnyside', 'stormwater.depth_bands'],
    ['Are the elevators working at the 4/5 right now?', 'mta.step_free_stations'],
    ['What summer temps do we get outdoors around my block?', 'heat.outdoor_exposure'],
    ['¿Qué despensas de alimentos abren el domingo?', 'foodscape.nearby'],
    ['Tree census around 1 E 161 St in the Bronx', 'street_trees.nearby'],
    ['Was Brooklyn above or below the NYC poverty rate in 2024?', 'neighborhood_data.lookup'],
    ['Poverty threshold in 2024 for a household of two adults, two children', 'neighborhood_data.lookup'],
    ['I need somewhere public to sit nearby. A seat in the shade is fine.', 'dot.public_seating'],
    ['Colisiones con un ciclista lesionado en Brooklyn en 2025', 'nypd.traffic_crashes'],
    ['My radiators are cold. What temperature must my apartment reach?', 'law.rule_summary'],
    ['Can you locate the Council district for 160 Convent Ave, Manhattan?', 'geography.districts'],
    ['Necesito una despensa en Queens CD 2 y también orientación para pedir SNAP.', 'foodscape.nearby'],
    ['Are there any playgrounds with wheelchair access and restrooms near 160 Convent Ave?', 'playgrounds.nearby'],
    ['How did the poverty rate differ between Brooklyn and Queens in 2024?', 'neighborhood_data.lookup'],
    ['Do the alternate-side parking rules pause by 120 Broadway on Christmas Day 2026?', 'dot.alternate_parking'],
    ['Which restaurants have an A inspection grade around 120 Broadway?', 'health.restaurant_grades'],
  ])('routes %s to %s', (draft, id) => {
    expect(resolveComposerCapability(draft)).toMatchObject({ invocation: { id } });
  });

  it.each([
    'near Borough Hall', '2025 outside my building', 'did that broadband',
    'Queens in 2024, poverty', 'can you find food', 'where can I sit', 'my radiator is cold',
  ])('waits for a clearer request after %s', draft => {
    expect(resolveComposerCapability(draft)).toMatchObject({ kind: 'unmatched' });
  });

  it('waits through an open alternative and resolves both complete subjects', () => {
    expect(resolveComposerCapability('Find a public computer or a free')).toMatchObject({ kind: 'unmatched', reason: 'continuation' });
    expect(resolveComposerCapability('Find a public computer or free Wi-Fi')).toMatchObject({
      kind: 'choose', choices: [{ id: 'oti.public_computers' }, { id: 'linknyc.nearby' }],
    });
    expect(resolveComposerCapability('Find a public computer')).toMatchObject({ invocation: { id: 'oti.public_computers' } });
    expect(resolveComposerCapability('Find a public computer or a free', { selectedArea: 'public-computers' }))
      .toMatchObject({ invocation: { id: 'oti.public_computers' } });
  });

  it('keeps the separate pantry clause for natural Spanish SNAP requests', () => {
    const question = 'Busca una despensa de alimentos en Bronx CD 2 y dime cómo solicitar SNAP.';
    expect(foodSnapHandoff(question)).toEqual({ pantry: 'Busca una despensa de alimentos en Bronx CD 2', language: 'es' });
    expect(parseFoodQuestion(question)).toMatchObject({ kind: 'ready', snapLanguage: 'es', request: { area: { kind: 'district', id: '202' } } });
    expect(foodSnapHandoff('Dime si califico para SNAP')).toBeUndefined();
  });

  it.each([
    ['Find a food pantry near 360 Adams St', ' and help applying', ' for SNAP'],
    ['Busca una despensa en Brooklyn CD 4', ' y ayuda para solicitar', ' SNAP'],
  ])('holds a pantry preview while a reader can add SNAP to %s', (pantry, partial, end) => {
    const initial = resolveComposerCapability(pantry, { hasAddressFragment: true });
    expect(initial).toMatchObject({ invocation: { id: 'foodscape.nearby' } });
    expect(shouldPreviewTool(pantry, initial)).toBe(false);
    expect(shouldPreviewTool(pantry, initial, 'foodscape')).toBe(true);
    const draft = pantry + partial;
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft, { hasAddressFragment: true }))).toBe(false);
    const full = draft + end;
    const selected = resolveComposerCapability(full, { hasAddressFragment: true });
    expect(foodSnapHandoff(full)?.pantry).toBe(pantry);
    expect(selected).toMatchObject({ invocation: { id: 'foodscape.nearby' } });
    expect(shouldPreviewTool(full, selected)).toBe(true);
  });

  it('keeps a scheduled pantry lookup and holds its label during unfinished assistance wording', () => {
    const scheduled = 'Find a food pantry near 360 Adams St on Saturdays';
    const draft = scheduled + ' and help applying';
    expect(shouldPreviewTool(scheduled, resolveComposerCapability(scheduled, { hasAddressFragment: true }))).toBe(true);
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft, { hasAddressFragment: true }))).toBe(false);
  });

  it('reads a reporting year as part of a two-borough comparison and still recognizes a year-like street number', () => {
    const question = 'Compare the 2024 poverty rates in Brooklyn and Staten Island.';
    expect(hasAddressText(question)).toBe(false);
    expect(parseNeighborhoodDataQuestion(question)).toMatchObject({
      kind: 'ready', parameters: { kind: 'rates', year: 2024, boroughs: ['Brooklyn', 'Staten Island'] },
    });
    const withAddress = 'Check 2024 Grand Concourse, Bronx';
    expect(findAddressSpan(withAddress, withAddress.length, true)?.text).toMatch(/^2024 Grand Concourse/);
  });

  it('offers a crash guide without dispatching a records lookup', () => {
    expect(resolveComposerCapability('How do I report a car crash online?')).toMatchObject({
      kind: 'unmatched', reason: 'handoff', source: { url: 'https://portal.311.nyc.gov/article/?kanumber=KA-01220' },
    });
    expect(resolveComposerCapability('Can I download my police collision report?')).toMatchObject({
      kind: 'unmatched', reason: 'handoff', source: { url: 'https://portal.311.nyc.gov/article/?kanumber=KA-03073' },
    });
    expect(resolveComposerCapability('Find reported crashes with injured cyclists near 360 Adams St in 2025'))
      .toMatchObject({ invocation: { id: 'nypd.traffic_crashes' } });
  });

  it.each([
    'When exactly will the next Staten Island Ferry leave St. George?',
    'Is the Staten Island Ferry delayed right now?',
    'Where is the Staten Island Ferry schedule from Whitehall?',
  ])('offers the official ferry schedule for %s', question => {
    expect(resolveComposerCapability(question)).toMatchObject({
      kind: 'unmatched', reason: 'handoff', prompt: expect.stringMatching(/can’t verify live Staten Island Ferry departures/),
      source: { label: 'NYC DOT Staten Island Ferry schedule', url: 'https://www.nyc.gov/html/dot/html/ferrybus/siferryschedule.shtml' },
    });
  });

  it('keeps ferry-related legal and nearby questions out of the ferry schedule handoff', () => {
    expect(resolveComposerCapability('Which NYC laws govern Staten Island Ferry departures?')).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
    expect(resolveComposerCapability('Find public restrooms near the Staten Island Ferry Terminal')).toMatchObject({
      kind: 'ready', invocation: { id: 'operations.public_restrooms' },
    });
    expect(resolveComposerCapability('When is the next NYC Ferry from St. George?')).toMatchObject({ kind: 'unmatched' });
    expect(resolveComposerCapability('When is the next NYC Ferry from St. George?')).not.toHaveProperty('source');
  });

  it('waits for a subject when warmer weather and indoor heat are both plausible', () => {
    expect(resolveComposerCapability('At 11 pm in January, how warm is a heated')).toMatchObject({ kind: 'unmatched' });
    expect(resolveComposerCapability('At 11 pm in January, how warm is a heated apartment required to be?'))
      .toMatchObject({ invocation: { id: 'law.rule_summary' } });
  });

  it('routes a Fahrenheit forecast to the outdoor heat coverage reply', () => {
    const forecast = 'Will it be 85°F outside tomorrow near Grand Concourse?';
    expect(isOutdoorWeatherQuestion(forecast)).toBe(true);
    expect(resolveComposerCapability(forecast)).toMatchObject({
      kind: 'ready', invocation: { id: 'heat.outdoor_exposure' },
    });
    expect(isOutdoorWeatherQuestion('What were the historical summer air temperatures outside on Grand Concourse?')).toBe(false);
  });

  it.each([
    'Will it drop below 35°F next Tuesday around 120 Broadway in Manhattan?',
    'Will it climb above 92°F on Monday near Grand Concourse?',
  ])('recognizes threshold forecasts with a weekday and NYC location, %s', forecast => {
    expect(isOutdoorWeatherQuestion(forecast)).toBe(true);
    expect(resolveComposerCapability(forecast)).toMatchObject({
      kind: 'ready', invocation: { id: 'heat.outdoor_exposure' },
    });
  });

  it.each([
    'What is the snow forecast for Denver?',
    'What is the forecast for Denver tomorrow?',
    'Will it be 85°F outside tomorrow in Denver?',
    'Will the temperature fall below freezing in Sacramento tomorrow?',
    'Will it be warmer than 90°F in Seattle next Wednesday?',
    'What is the outdoor temperature forecast in San Diego, California?',
    'Could it fall below 32°F on Thursday near Denver, Colorado?',
    'Will it snow next week?',
  ])('keeps a nonlocal or non-heat forecast outside the outdoor heat tool, %s', question => {
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'unmatched' });
  });

  it('treats a forecast near me as a request for local coverage guidance', () => {
    expect(resolveComposerCapability('What is the weather forecast near me?')).toMatchObject({
      kind: 'ready', invocation: { id: 'heat.outdoor_exposure' },
    });
    expect(resolveComposerCapability('What’s the temperature forecast in Washington Heights tomorrow?')).toMatchObject({
      kind: 'ready', invocation: { id: 'heat.outdoor_exposure' },
    });
    expect(resolveComposerCapability('Will the temperature fall below freezing in Sacramento tomorrow?')).toMatchObject({
      kind: 'unmatched', reason: 'handoff', prompt: 'AskNowNYC covers New York City. For a forecast, check your local weather service.',
    });
  });

  it.each([
    ['My apartment is 59°F at 2 a.m. in December. Does that meet the heating',
      'My apartment is 59°F at 2 a.m. in December. Does that meet the heating requirement?'],
    ['Map traffic crashes where cyclists were', 'Map traffic crashes where cyclists were injured near 360 Adams St'],
    ['What does NYC Administrative Code', 'What does NYC Administrative Code § 27-2029(a) say?'],
  ])('keeps the label provisional while the draft is incomplete, %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['Will it reach 92°F outdoors on', 'Will it reach 92°F outdoors on Monday? I’m asking for the forecast.'],
    ['In 2024, what was the NYC poverty threshold for two adult parents and two',
      'In 2024, what was the NYC poverty threshold for two adult parents and two children?'],
    ['Can you find food pantries serving on', 'Can you find food pantries serving on Tuesdays?'],
  ])('keeps the preview neutral while more information follows %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['What is the exact wording of NYC Charter', 'What is the exact wording of NYC Charter § 431?'],
    ['How warm does a landlord have to keep a NYC', 'How warm does a landlord have to keep a NYC apartment?'],
    ['Find LinkNYC Wi-Fi', 'Find LinkNYC Wi-Fi kiosks near 360 Adams St'],
    ['Please find public bathrooms with wheelchair', 'Please find public bathrooms with wheelchair access near 360 Adams St'],
    ['Show step-free subway stations for downtown', 'Show step-free subway stations for downtown trains in Astoria'],
  ])('waits for the remaining tool or qualifier terms after %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it('routes afternoon heat with a requested indoor temperature and a separate outdoor reading', () => {
    const question = "Is my landlord required to keep the apartment at 68°F this afternoon if it's 47°F outside in February?";
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'ready', invocation: { id: 'law.rule_summary' } });
  });

  it('keeps the workforce label provisional for an incomplete split and accepts the final age phrase', () => {
    const draft = 'Show retail workforce placements divided into full-time';
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft))).toBe(false);
    const completed = draft + ' and part-time for people 25 and up.';
    expect(resolveComposerCapability(completed)).toMatchObject({ kind: 'ready', invocation: { id: 'neighborhood_data.lookup' } });
    expect(shouldPreviewTool(completed, resolveComposerCapability(completed))).toBe(true);
  });

  it.each([
    ['At 2 p.m. in January, it is 45°F outdoors and 65°F inside my apartment. Is my landlord meeting the heating',
      'At 2 p.m. in January, it is 45°F outdoors and 65°F inside my apartment. Is my landlord meeting the heating requirement?'],
    ['At 1 a.m. in December, it is 61°F inside my apartment and 57°F outside. Is the landlord providing enough',
      'At 1 a.m. in December, it is 61°F inside my apartment and 57°F outside. Is the landlord providing enough heat?'],
    ['What was NYC’s poverty threshold for a family of two parents',
      'What was NYC’s poverty threshold for a family of two parents and two children?'],
    ['¿Qué despensas de alimentos están abiertas el', '¿Qué despensas de alimentos están abiertas el sábado?'],
  ])('waits while a factual preamble or qualifier is still unfinished, %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['Which borough had a higher', 'Which borough had a higher poverty rate in 2024, Brooklyn or the Bronx?'],
    ['In February my apartment is 61°F at 1 a.m. Is that enough',
      'In February my apartment is 61°F at 1 a.m. Is that enough heat?'],
    ['Will the outdoor temperature hit 88°F', 'Will the outdoor temperature hit 88°F tomorrow near Crown Heights?'],
  ])('holds the preview through a topic or time still being typed in %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it('offers restaurant grades and public benches separately with the same address', () => {
    const question = 'Show inspection grades for restaurants or locate public benches near 200 Eastern Pkwy.';
    expect(resolveComposerCapability(question)).toMatchObject({
      kind: 'choose',
      choices: [
        { id: 'health.restaurant_grades', parameters: { question: 'Show inspection grades for restaurants near 200 Eastern Pkwy' } },
        { id: 'dot.public_seating', parameters: { question: 'locate public benches near 200 Eastern Pkwy' } },
      ],
    });
    const location = { label: '200 Eastern Pkwy, Brooklyn', point: [-73.96, 40.67] as [number, number] };
    expect(parseRestaurantQuestion('Show inspection grades for restaurants', location)).toMatchObject({
      kind: 'ready', parameters: { location, name: undefined, grade: 'all' },
    });
    expect(resolveComposerCapability('Show restaurant seating near 200 Eastern Pkwy.')).not.toMatchObject({
      invocation: { id: 'dot.public_seating' },
    });
  });

  it('offers unfiltered inspection grades and street benches as separate lookups', () => {
    const question = 'Find restaurants with an inspection grade or look up street benches around 360 Adams St.';
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'choose', choices: [
      { id: 'health.restaurant_grades', parameters: { question: 'Find restaurants with an inspection grade near 360 Adams St' } },
      { id: 'dot.public_seating', parameters: { question: 'look up street benches around 360 Adams St' } },
    ] });
    expect(parseRestaurantQuestion('Find restaurants with an inspection grade')).toMatchObject({ kind: 'clarify', missing: 'place' });
    const location = { label: '360 Adams St, Brooklyn', point: [-73.99, 40.69] as [number, number] };
    expect(parseRestaurantQuestion('Find restaurants with an inspection grade', location)).toMatchObject({
      kind: 'ready', parameters: { location, name: undefined, grade: 'all' },
    });
  });

  it.each([
    'Find restaurants with an A inspection letter grade around 120 Broadway.',
    'Find restaurants with an inspection letter grade of A around 120 Broadway.',
    'Find restaurants with a posted A letter inspection grade near 120 Broadway.',
  ])('uses the A filter for a compound restaurant grade label, %s', question => {
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'ready', invocation: { id: 'health.restaurant_grades' } });
    const location = { label: '120 Broadway, Manhattan', point: [-74.01, 40.709] as [number, number] };
    expect(parseRestaurantQuestion(question, location)).toMatchObject({ kind: 'ready', parameters: { location, grade: 'A', name: undefined } });
  });

  it('parses a named restaurant after a compound grade label', () => {
    expect(parseRestaurantQuestion('What is the restaurant inspection letter grade for Norm’s Pizza?')).toMatchObject({
      kind: 'ready', parameters: { name: "Norm's Pizza", grade: 'all' },
    });
  });

  it.each([
    ['What does the text of Charter § 431 say?', 'charter § 431'],
    ['Show me the exact language in Charter § 431', 'charter § 431'],
    ['Could I get the exact language in Charter § 431 for my notes?', 'charter § 431'],
    ['I need the original text of Charter § 431. Can you show it?', 'charter § 431'],
    ['I’m looking for the wording of Administrative Code § 23-314(e). Could you open it?', 'administrative code § 23-314(e)'],
    ['Can you show me what 24 RCNY § 135-03(b)(2) actually says?', '24 rcny § 135-03(b)(2)'],
    ['What’s the exact wording of Administrative Code § 27-2029(a)?', 'administrative code § 27-2029(a)'],
  ])('opens one exact citation from %s', (question, reference) => {
    expect(requestedCitationQuery(question)).toBe(reference);
    expect(resolveComposerCapability(question)).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
  });

  it('keeps requests for interpretation or multiple sections out of one-citation lookup', () => {
    expect(requestedCitationQuery('What does Charter § 431 mean for my situation?')).toBeUndefined();
    expect(requestedCitationQuery('What does Charter § 431 say compared with § 432?')).toBeUndefined();
    expect(requestedCitationQuery('What does Charter § 431(b say?')).toBeUndefined();
    expect(requestedCitationQuery('I need the original text of Charter § 431. Can you explain what it means?')).toBeUndefined();
    expect(requestedCitationQuery('I need the original text of Charter § 431 and Charter § 432. Can you show them?')).toBeUndefined();
  });

  it('holds a worded citation preview while the reader can still specify the code', () => {
    const partial = 'Open § 17-503 from the NYC Admin';
    const question = partial + ' Code';
    for (const [draft, visible] of [[partial, false], [question, true], ['§ 17-503', true]] as const) {
      const selection = resolveComposerCapability(draft);
      expect(selection).toMatchObject({ invocation: { id: 'law.search' } });
      expect(shouldPreviewTool(draft, selection)).toBe(visible);
    }
  });

  it.each([
    ['When can I let my dog off leash', 'When can I let my dog off leash in NYC parks?'],
    ['How many cyclists were injured in', 'How many cyclists were injured in collisions during 2025'],
    ['Read the full text of Administrative Code §', 'Read the full text of Administrative Code § 27-2029'],
  ])('delays the label for %s until its detail is present', (partial, complete) => {
    const pending = resolveComposerCapability(partial);
    expect(pending.kind).not.toBe('unmatched');
    expect(shouldPreviewTool(partial, pending)).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it('keeps a recognized topic neutral until the place is specific enough to preview', () => {
    const draft = 'Find rain gardens close to';
    const pending = resolveComposerCapability(draft);
    expect(pending).toMatchObject({ kind: 'ready', invocation: { id: 'dep.rain_gardens' } });
    expect(shouldPreviewTool(draft, pending)).toBe(false);
    const question = draft + ' 200 Eastern Pkwy';
    expect(shouldPreviewTool(question, resolveComposerCapability(question))).toBe(true);
  });

  it('holds a single label when an incomplete shared address interrupts the choice', () => {
    const draft = 'Check constructed rain gardens or map Parks capital projects around 314';
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft))).toBe(false);
    const question = draft + ' Pacific St';
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'choose' });
  });

  it.each([
    'Compare poverty rates for Staten Island and Brooklyn in 2024',
    'Look up Fair Student Funding for P.S. 261 in Brooklyn in school year 2024–25',
  ])('recognizes a reporting period as a complete qualifier in %s', question => {
    const selection = resolveComposerCapability(question);
    expect(selection).toMatchObject({ invocation: { id: 'neighborhood_data.lookup' } });
    expect(shouldPreviewTool(question, selection)).toBe(true);
  });

  it.each([
    'Pay my DOB permit fee for me.',
    'Can I pay the building permit fee online?',
    'Where can I make a payment on my Department of Buildings application?',
  ])('offers payment help instead of permit history for %s', draft => {
    for (const selectedArea of [undefined, 'building-records'] as const) {
      expect(resolveComposerCapability(draft, { selectedArea })).toMatchObject({
        kind: 'unmatched', reason: 'handoff', source: { url: 'https://www.nyc.gov/site/buildings/industry/payment-buildfaqs.page' },
      });
    }
  });

  it('keeps public permit records and cited fee rules available', () => {
    expect(resolveComposerCapability('Find issued DOB permits at 375 Pearl St.')).toMatchObject({
      kind: 'ready', invocation: { id: 'building_records.hpd' },
    });
    expect(resolveComposerCapability('Show the law on how I pay DOB permit fees in the Administrative Code.')).toMatchObject({
      kind: 'ready', invocation: { id: 'law.search' },
    });
  });

  it('leaves bill payments with the provider and still routes searches for public payments', () => {
    expect(resolveComposerCapability('Can you pay the gas bill for my apartment?')).toMatchObject({
      kind: 'unmatched', reason: 'handoff', prompt: 'Use your provider’s payment page to pay a bill.',
    });
    expect(resolveComposerCapability('How much did the city pay the HRA office lease at 375 Pearl St?')).toMatchObject({
      kind: 'ready', invocation: { id: 'building_records.hpd' },
    });
  });

  it('holds an inferred label during an unfinished condition or unspecific permit request', () => {
    const examples = [
      ['Find playgrounds that have', 'Find playgrounds that have inclusive play equipment.'],
      ['Were there permits at 375 Pearl St', 'Were there construction permits at 375 Pearl St'],
    ];
    for (const [prefix, completed] of examples) {
      const partial = resolveComposerCapability(prefix);
      expect(partial.kind, prefix).toBe('ready');
      expect(shouldPreviewTool(prefix, partial)).toBe(false);
      const full = resolveComposerCapability(completed);
      expect(full.kind, completed).toBe('ready');
      expect(shouldPreviewTool(completed, full)).toBe(true);
    }
  });

  it('withholds a specific label during an unfinished filter or second request', () => {
    for (const draft of ['Find a public bench with a', 'Find a library computer or show neighborhood']) {
      const selection = resolveComposerCapability(draft);
      expect(selection.kind, draft).toBe('ready');
      expect(shouldPreviewTool(draft, selection)).toBe(false);
    }
    const filter = 'Find a public bench with a back near 360 Adams St';
    expect(shouldPreviewTool(filter, resolveComposerCapability(filter))).toBe(true);
    const alternatives = 'Find a library computer or show public seating';
    const selection = resolveComposerCapability(alternatives);
    expect(selection.kind).toBe('choose');
    expect(shouldPreviewTool(alternatives, selection)).toBe(true);
  });

  it('routes a request for Charter text to the exact source question before matching its explanatory context', () => {
    const question = 'Please pull up the text of Charter § 431; I\'m reading about who appoints the police commissioner.';
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'ready', invocation: { id: 'law.search', parameters: { question } } });
    expect(requestedCitationQuery(question)).toBe('charter § 431');
    expect(parseCitationLookup(requestedCitationQuery(question)!)).toMatchObject({ section: '431' });
    expect(requestedCitationQuery('Show the wording of 24 RCNY § 135-03(b)(2) for my notes.')).toBe('24 rcny § 135-03(b)(2)');
    expect(requestedCitationQuery('Open the text of Charter § 431 and § 432')).toBeUndefined();
    expect(requestedCitationQuery('Open the text of Charter § 431 (b')).toBeUndefined();
    expect(requestedCitationQuery('Who appoints the police commissioner under Charter § 431?')).toBeUndefined();
  });

  it('recognizes a first-person request to read one exact source', () => {
    const draft = 'Can I read the full text of Charter § 394 on city property?';
    expect(requestedCitationQuery(draft)).toBe('charter § 394');
    expect(resolveComposerCapability(draft)).toMatchObject({ invocation: { id: 'law.search' } });
    expect(requestedCitationQuery('Where can I read NYC Charter § 394(a) for my notes?')).toBe('nyc charter § 394(a)');
    expect(requestedCitationQuery('May I see Charter § 394 and section 395?')).toBeUndefined();
    expect(requestedCitationQuery('Can I do that under Charter § 394?')).toBeUndefined();
  });

  it.each([
    ['I have a handout that cites NYC Charter § 431. Can I read the complete section?', 'nyc charter § 431'],
    ['A notice refers to 24 RCNY § 135-03(b)(2). Could you show me the exact wording?', '24 rcny § 135-03(b)(2)'],
    ['The letter cites Administrative Code § 27-2029(a). Where can I read it?', 'administrative code § 27-2029(a)'],
  ])('opens a cited provision from a separate request to read it, %s', (question, reference) => {
    expect(requestedCitationQuery(question)).toBe(reference);
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
  });

  it.each([
    'The handout cites Charter § 431. Can you explain what it means for me?',
    'The handout cites Charter § 431 and § 432. Can I read the complete section?',
    'The handout mentions § 430 and cites Charter § 431. Can I read it?',
    'The handout cites Charter § 431(b. Can I read the complete section?',
  ])('requires a single complete citation and a request for the text, %s', question => {
    expect(requestedCitationQuery(question)).toBeUndefined();
  });

  it('holds a partial condition or comparison while retaining submit routing', () => {
    for (const [question, id] of [
      ['How many street trees can you map if there are', 'street_trees.nearby'],
      ['Compare historical summertime outdoor heat with the city if it', 'heat.outdoor_exposure'],
    ]) {
      const selection = resolveComposerCapability(question);
      expect(selection, question).toMatchObject({ invocation: { id } });
      expect(shouldPreviewTool(question, selection)).toBe(false);
    }
  });

  it('waits on a temperature subject even when the preamble mentions outdoor conditions', () => {
    const preamble = "It's 54 outside in February at noon. How warm is";
    for (const draft of [preamble, preamble + ' my']) {
      expect(shouldPreviewTool(draft, resolveComposerCapability(draft))).toBe(false);
    }
    const question = preamble + ' my landlord required to keep the apartment?';
    const selection = resolveComposerCapability(question);
    expect(selection).toMatchObject({ invocation: { id: 'law.rule_summary' } });
    expect(shouldPreviewTool(question, selection)).toBe(true);
  });

  it('keeps a factual sentence neutral before the question about the heat rule', () => {
    const reading = 'November at 4 p.m., 64°F in my apartment and 48°F outside.';
    expect(shouldPreviewTool(reading, resolveComposerCapability(reading))).toBe(false);
    const question = reading + ' Does that meet the NYC daytime heating standard?';
    const selection = resolveComposerCapability(question);
    expect(selection).toMatchObject({ invocation: { id: 'law.rule_summary' } });
    expect(shouldPreviewTool(question, selection)).toBe(true);
  });

  it('waits for the subject of a second map command before displaying a tool', () => {
    const first = 'List restaurants with an A grade or plot public';
    expect(resolveComposerCapability(first)).toMatchObject({ kind: 'unmatched', reason: 'continuation' });
    expect(resolveComposerCapability(first + ' benches near 1 Centre St')).toMatchObject({
      kind: 'choose',
      choices: [{ id: 'health.restaurant_grades' }, { id: 'dot.public_seating' }],
    });
  });

  it('offers BikeStat and hearings with their own question and shared address', () => {
    const draft = 'Find bike summonses or show public hearings near 27 Union Sq W.';
    expect(resolveComposerCapability(draft)).toMatchObject({
      kind: 'choose',
      choices: [
        { id: 'bikestat.summonses', parameters: { question: 'Find bike summonses near 27 Union Sq W' } },
        { id: 'dcas.public_hearings', parameters: { question: 'show public hearings near 27 Union Sq W' } },
      ],
    });
    const openAlternative = 'Find bike summonses or show public';
    const selection = resolveComposerCapability(openAlternative);
    expect(selection).toMatchObject({ kind: 'unmatched', reason: 'continuation' });
  });

  it('treats joined “lookup” wording as a separate request when both tools are present', () => {
    const partial = 'Lookup e-bike tickets or find City Record public';
    const question = `${partial} hearings near 360 Adams St.`;
    expect(resolveComposerCapability(question)).toMatchObject({ kind: 'choose', choices: [
      { id: 'bikestat.summonses', parameters: { question: 'Lookup e-bike tickets near 360 Adams St' } },
      { id: 'dcas.public_hearings', parameters: { question: 'find City Record public hearings near 360 Adams St' } },
    ] });
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(resolveComposerCapability('Lookup my e-bike ticket near 360 Adams St.')).not.toMatchObject({
      invocation: { id: 'bikestat.summonses' },
    });
  });

  it('waits for City Record attribution and gives the hearings tool the complete question', () => {
    const partial = 'Which hearings were published in the City';
    expect(resolveComposerCapability(partial)).toMatchObject({ kind: 'unmatched' });
    const withSource = partial + ' Record';
    for (const [draft, visible] of [[withSource, false], [withSource + ' near 360 Adams St for December 9, 2026?', true]] as const) {
      const selection = resolveComposerCapability(draft);
      expect(selection).toMatchObject({ kind: 'ready', invocation: { id: 'dcas.public_hearings' } });
      expect(shouldPreviewTool(draft, selection)).toBe(visible);
    }
  });

  it('holds a forecast preview at a comma when a jurisdiction qualifier may follow', () => {
    const partial = 'Will it climb above 90°F next Monday near San Diego,';
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    const completed = 'Will it climb above 90°F next Monday near Grand Concourse, Bronx?';
    const selection = resolveComposerCapability(completed);
    expect(selection).toMatchObject({ kind: 'ready', invocation: { id: 'heat.outdoor_exposure' } });
    expect(shouldPreviewTool(completed, selection)).toBe(true);
  });

  it('waits for a place after a walking-distance qualifier in a license question', () => {
    const partial = 'Are there active premises licenses within walking distance of';
    const draft = resolveComposerCapability(partial);
    expect(draft).toMatchObject({ invocation: { id: 'neighborhood.records' } });
    expect(shouldPreviewTool(partial, draft)).toBe(false);
    const question = `${partial} 89-27 118 St, Queens?`;
    const completed = resolveComposerCapability(question);
    expect(completed).toMatchObject({ kind: 'ready', invocation: { id: 'neighborhood.records' } });
    expect(shouldPreviewTool(question, completed)).toBe(true);
  });

  it('requires outdoor context before a Fahrenheit reading can trigger the outdoor heat label', () => {
    for (const draft of ["It's 60°F", "It's 55°F outside.", "It's 60°F inside my apartment at 12:30"]) {
      expect(resolveComposerCapability(draft)).toMatchObject({ kind: 'unmatched' });
    }
    expect(resolveComposerCapability("It's 60°F inside my apartment at 12:30 a.m. in December. Is that enough heat?"))
      .toMatchObject({ invocation: { id: 'law.rule_summary' } });
    expect(resolveComposerCapability('What were the summer highs in °F near 350 5 Ave?'))
      .toMatchObject({ invocation: { id: 'heat.outdoor_exposure' } });
    expect(resolveComposerCapability('Is it 85°F outside today in Queens?'))
      .toMatchObject({ invocation: { id: 'heat.outdoor_exposure' } });
  });

  it('keeps both linked playground filters without redirecting a separate restroom request', () => {
    const location = { label: '160 Convent Ave, Manhattan', point: [-73.949, 40.819] as [number, number] };
    expect(parsePlaygroundQuestion('Show playgrounds near 160 Convent Ave with wheelchair access and public restrooms', location))
      .toMatchObject({ kind: 'ready', parameters: { filters: ['play', 'publicRestroom'] } });
    expect(resolveComposerCapability('Find playgrounds with public restrooms and show public bathrooms near 160 Convent Ave'))
      .toMatchObject({ kind: 'choose', choices: [{ id: 'playgrounds.nearby' }, { id: 'operations.public_restrooms' }] });
  });

  it('carries benefit language, the two boroughs, calendar date, and grade into the local lookups', () => {
    const snap = 'Necesito una despensa en Queens CD 2 y también orientación para pedir SNAP.';
    expect(foodSnapHandoff(snap)).toEqual({ pantry: 'Necesito una despensa en Queens CD 2', language: 'es' });
    expect(parseFoodQuestion(snap)).toMatchObject({ kind: 'ready', snapLanguage: 'es', request: { area: { kind: 'district', id: '402' } } });
    expect(parseNeighborhoodDataQuestion('How did the poverty rate differ between Brooklyn and Queens in 2024?'))
      .toMatchObject({ kind: 'ready', parameters: { kind: 'rates', year: 2024, boroughs: ['Brooklyn', 'Queens'] } });
    expect(parseParkingQuestion('Do the alternate-side parking rules pause by 120 Broadway on Christmas Day 2026?'))
      .toEqual({ kind: 'ready', parameters: { kind: 'calendar', date: '2026-12-25' } });
    const location = { label: '120 Broadway, Manhattan', point: [-74.01, 40.709] as [number, number] };
    expect(parseRestaurantQuestion('Which restaurants have an A inspection grade around 120 Broadway?', location))
      .toMatchObject({ kind: 'ready', parameters: { grade: 'A', location } });
  });

  it('keeps a broad permit preview from jumping ahead of the type of work', () => {
    const draft = 'Are there DOB permits for construction at';
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft))).toBe(false);
    const question = 'Are there DOB permits for construction at night near 120 Broadway?';
    const selection = resolveComposerCapability(question);
    expect(selection).toMatchObject({ invocation: { id: 'after_hours.permits' } });
    expect(shouldPreviewTool(question, selection)).toBe(true);
  });

  it.each([
    ['Check after-hours construction', 'Check after-hours construction permits near 360 Adams St'],
    ['Show restaurant inspection', 'Show restaurant inspection grades near 360 Adams St'],
    ['When is alternate-side', 'When is alternate-side parking suspended?'],
  ])('keeps %s provisional while allowing an explicit tool selection', (partial, complete) => {
    const draft = resolveComposerCapability(partial);
    expect(draft).toMatchObject({ kind: 'ready' });
    expect(shouldPreviewTool(partial, draft)).toBe(false);
    expect(shouldPreviewTool(partial, draft, 'neighborhood')).toBe(true);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['When will DSNY pick up the', 'When will DSNY pick up the recycling?'],
    ['Is 60°F in my apartment enough heat at 1', 'Is 60°F in my apartment enough heat at 1 a.m.?'],
    ['Show food pantries open on', 'Show food pantries open on Saturday.'],
  ])('waits for the missing detail in %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['Can you map the City Council', 'Can you map the City Council district for 360 Adams St'],
    ['The radiators go off at night. What temperature must the landlord', 'The radiators go off at night. What temperature must the landlord maintain?'],
    ['¿Qué despensas de alimentos abren los', '¿Qué despensas de alimentos abren los domingos?'],
    ['How did poverty rates', 'How did poverty rates compare in 2024 between Queens and the Bronx?'],
    ['Could you show food pantries that serve food on', 'Could you show food pantries that serve food on Saturdays?'],
    ['Find traffic crashes involving a', 'Find traffic crashes involving a cyclist injury near 360 Adams St.'],
    ['Find public bathrooms listed as wheelchair', 'Find public bathrooms listed as wheelchair accessible near 360 Adams St.'],
    ['Will it go above 90°F outside next', 'Will it go above 90°F outside next Monday near 350 5 Ave?'],
    ['Will alternate-side parking be', 'Will alternate-side parking be suspended on Christmas Day?'],
    ['What does the modeled stormwater flood', 'What does the modeled stormwater flood depth show near 120 Broadway?'],
    ['Can you check whether SLAM covers permitted street', 'Can you check whether SLAM covers permitted street events near 120 Broadway?'],
    ['Find public toilets with a changing', 'Find public toilets with a changing table near 120 Broadway.'],
    ['How hot did the historical summer afternoons', 'How hot did the historical summer afternoons get in Astoria?'],
  ])('waits for a layer, verb or day to complete %s', (partial, complete) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    expect(shouldPreviewTool(complete, resolveComposerCapability(complete))).toBe(true);
  });

  it.each([
    ['At 1 p.m. in November, my apartment is 66°F and it is 50°F outside. Does that meet the heating', ' rule?'],
    ['My apartment was 65°F at 11 a.m. in January, and it was 52°F outside. Does it meet the daytime heating', ' standard?'],
    ['At noon in December, my apartment is 67°F and it is 54°F outdoors. Does that comply with the city heat', ' standard?'],
    ["It's 2:20 p.m. in December, 46°F outside and 66°F in my apartment. Does this meet the heating", ' standard?'],
    ["It's 3:30 pm in January. My apartment was 64°F indoors", ' and it was 45°F outside. Does that meet the NYC heat rule?'],
    ['Does 59°F indoors at 11:30 pm in December meet the apartment heating', ' minimum?'],
  ])('labels completed apartment temperature assessments after the question is clear', (partial, suffix) => {
    expect(shouldPreviewTool(partial, resolveComposerCapability(partial))).toBe(false);
    const question = partial + suffix;
    const selection = resolveComposerCapability(question);
    expect(selection).toMatchObject({ kind: 'ready', invocation: { id: 'law.rule_summary' } });
    expect(shouldPreviewTool(question, selection)).toBe(true);
  });

  it('waits for a location or a complete question before previewing an unqualified temperature forecast', () => {
    const draft = 'Will it drop below 35°F next Tuesday';
    expect(shouldPreviewTool(draft, resolveComposerCapability(draft))).toBe(false);
    const local = draft + ' near 120 Broadway?';
    expect(shouldPreviewTool(local, resolveComposerCapability(local))).toBe(true);
    const finished = draft + '?';
    expect(shouldPreviewTool(finished, resolveComposerCapability(finished))).toBe(true);
  });

  it('routes a Council district topic and previews it when the place is known', () => {
    const partial = 'Which council member’s';
    const district = `${partial} district`;
    const question = `${district} contains 314 Pacific St in Brooklyn?`;
    expect(resolveComposerCapability(partial)).toMatchObject({ kind: 'unmatched' });
    for (const [draft, visible] of [[district, false], [question, true]] as const) {
      const selection = resolveComposerCapability(draft);
      expect(selection).toMatchObject({ kind: 'ready', invocation: { id: 'geography.districts' } });
      expect(shouldPreviewTool(draft, selection)).toBe(visible);
    }
    expect(resolveComposerCapability('Show the FY2027 Schedule C awards for the Council member’s district near 314 Pacific St.'))
      .toMatchObject({ invocation: { id: 'council.schedule_c' } });
  });

  it('finds rain gardens with either distance expression and keeps legal questions with the law tool', () => {
    for (const question of ['What rain gardens are close to 134 7th Ave?', 'Any bioswales close by 1 E 161 St?']) {
      expect(resolveComposerCapability(question)).toMatchObject({ invocation: { id: 'dep.rain_gardens' } });
    }
    expect(resolveComposerCapability('What laws regulate building a rain garden close to a sidewalk?'))
      .toMatchObject({ invocation: { id: 'law.search' } });
  });

  it('passes the requested borough, family, schedule, and road-user category to the local parsers', () => {
    expect(parseNeighborhoodDataQuestion('Was Brooklyn above or below the NYC poverty rate in 2024?'))
      .toMatchObject({ kind: 'ready', parameters: { kind: 'rates', boroughs: ['Brooklyn'], year: 2024 } });
    expect(parseNeighborhoodDataQuestion('Poverty threshold in 2024 for a household of two adults, two children'))
      .toMatchObject({ kind: 'ready', parameters: { kind: 'threshold', year: 2024 } });
    expect(parseFoodQuestion('¿Qué despensas de alimentos abren el domingo?', { label: 'Test place', point: [-73.99, 40.69] }))
      .toMatchObject({ kind: 'ready', language: 'es', request: { days: [6], services: ['pantry'] } });
    expect(trafficCrashFilter('Colisiones con un ciclista lesionado')).toBe('cyclist');
  });
});
