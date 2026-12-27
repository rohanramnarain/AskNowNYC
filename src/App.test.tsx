// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import * as addressClient from './addresses/client';
import type { AddressReply, MapLocation } from './addresses/types';
import type { BoundaryResult } from './boundaries/types';
import type { NeighborhoodResult } from './neighborhood/types';
import { isCitationLookup } from './search/citations';
import type { CorpusManifest, Passage, SearchEvent, SearchRequest } from './search/types';
import { readSharedQuestion } from './shared-question';
import type { PerformanceReport } from './performance/report';
import * as urbanHeatData from './urban-heat/data';

class SearchWorker {
  onmessage?: (event: { data: SearchEvent }) => void;
  postMessage = vi.fn<(request: SearchRequest) => void>();
  terminate = vi.fn();
}
const passage: Passage = { id: 'charter:259:1', sourceId: '259', citation: '§ 259', title: 'Budget office', text: 'There shall be an independent budget office.', corpus: 'NYC Charter', sourceUrl: 'https://codelibrary.amlegal.com/', versionDate: '2026-11-27' };
const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
const snowQuestion = 'How soon after a snowstorm do I have to shovel the sidewalk outside my building?';
const snowPassages = passages.filter(source => source.citation === '§ 16-123');

let host: HTMLElement;
let root: Root;
let worker: SearchWorker;
let workerNames: string[];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  workerNames = [];
  vi.stubGlobal('Worker', class extends SearchWorker {
    constructor(_url: URL, options: WorkerOptions) { super(); worker = this; workerNames.push(options.name!); }
  });
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount() { await act(() => root.render(<App />)); }

it('starts with Around your block first and selected, and lets readers switch to NYC laws', async () => {
  await mount();
  const [around, laws] = host.querySelectorAll<HTMLButtonElement>('.query-area > button');
  expect(around.textContent).toBe('Around your block');
  expect(laws.textContent).toBe('NYC laws');
  expect(around.getAttribute('aria-pressed')).toBe('true');
  expect(laws.getAttribute('aria-pressed')).toBe('false');
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe('Search nearby');
  expect(host.querySelector('[aria-label="Around your block tools"]')).not.toBeNull();
  expect(workerNames).toEqual([]);
  await act(() => laws.click());
  expect(laws.getAttribute('aria-pressed')).toBe('true');
  expect(around.getAttribute('aria-pressed')).toBe('false');
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe('Search laws');
});

it('shows everyday questions and all covered benchmark questions in the same grid', async () => {
  const report: PerformanceReport = JSON.parse(readFileSync('public/data/search-performance.json', 'utf8'));
  const expected = report.questions.filter(row => row.scope === 'covered').map(row => row.question);
  await mount();
  const grid = host.querySelector<HTMLDivElement>('#example-grid')!;
  const everyday = host.querySelector<HTMLButtonElement>('.example-collections button:first-child')!;
  const benchmark = host.querySelector<HTMLButtonElement>('.example-collections button:last-child')!;
  expect(everyday.getAttribute('aria-pressed')).toBe('true');
  expect(grid.textContent).toContain('When are dogs allowed off leash in NYC parks?');
  expect(grid.textContent).toContain('How many 311 requests were made in Brooklyn Community District 4 in October 2026?');
  expect(grid.textContent).toContain('What was Brooklyn Community Board 4’s adopted budget for FY2027?');
  expect(grid.textContent).toContain('How hot does the water in my apartment have to be?');
  expect(grid.textContent).not.toContain('rulemaking');
  await act(() => benchmark.click());
  expect(benchmark.getAttribute('aria-pressed')).toBe('true');
  const cards = Array.from(grid.querySelectorAll('button'));
  expect(cards).toHaveLength(14);
  expect(cards.map(card => card.querySelector('strong')?.textContent).sort()).toEqual(expected.sort());

  await act(() => cards.at(-1)!.click());
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 1, query: cards.at(-1)!.querySelector('strong')?.textContent });
  expect(host.querySelectorAll('.topic')).toHaveLength(14);

  await act(() => everyday.click());
  expect(grid.textContent).toContain('When are dogs allowed off leash in NYC parks?');
});

it('explains local search in About without model branding', async () => {
  await mount();
  await act(() => host.querySelector<HTMLButtonElement>('[aria-label="About and coverage"]')!.click());
  const dialog = host.querySelector<HTMLDialogElement>('dialog[open]');
  expect(dialog?.textContent).toContain('Search for NYC laws by question or citation');
  expect(dialog?.textContent).not.toMatch(/MiniLM|MiniSearch|Hugging Face|Qwen|900 MB|WebGPU/i);
});

it('hands an address from SLAM to district maps and back without a second address lookup', async () => {
  const localWorkers = new Map<string, LocalWorker>();
  class LocalWorker {
    onmessage?: (event: { data: { id: number; result: NeighborhoodResult | BoundaryResult } | AddressReply }) => void;
    postMessage = vi.fn<(request: { id: number; question: string; address?: MapLocation }) => void>();
    terminate = vi.fn();
    constructor(_url: URL, options: WorkerOptions) { localWorkers.set(options.name!, this); }
  }
  vi.stubGlobal('Worker', LocalWorker);
  const location: MapLocation = { label: '375 Greenwich St, Manhattan', point: [-74.01, 40.72] };
  const click = async (text: string) => {
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === text);
    expect(button).toBeDefined();
    await act(() => button!.click());
  };

  await mount();
  await click('Around your block');
  await click(location.label);
  const addressWorker = localWorkers.get('asknownyc-addresses')!;
  const addressRequest = addressWorker.postMessage.mock.lastCall![0];
  await act(() => addressWorker.onmessage?.({ data: { id: addressRequest.id,
    matches: [{ ...location, borough: 'Manhattan', streetAddress: '375 Greenwich St' }],
  } }));
  const neighborhood = localWorkers.get('asknownyc-neighborhood')!;
  const first = neighborhood.postMessage.mock.lastCall![0];
  await act(() => neighborhood.onmessage?.({ data: { id: first.id, result: {
    kind: 'address', title: location.label, location, snapshotDate: '2026-12-10', categories: ['liquor'], records: [], total: 0,
  } } }));

  await click('See district map');
  const boundaries = localWorkers.get('asknownyc-boundaries')!;
  const district = boundaries.postMessage.mock.lastCall![0];
  expect(district.address).toEqual(location);
  await act(() => boundaries.onmessage?.({ data: { id: district.id, result: {
    kind: 'address', title: location.label, point: location.point, layerId: 'borough', regionId: '1', snapshot: {
      schema: 1, snapshotDate: '2026-11-02', layers: [{ id: 'borough', label: 'Boroughs', sourceUrl: 'https://data.cityofnewyork.us/',
        regions: [{ id: '1', name: 'Manhattan', polygons: [[[[-74.1, 40.7], [-73.9, 40.7], [-74.01, 40.8], [-74.1, 40.7]]]] }] }],
    },
  } } }));

  await click('See nearby records');
  expect(neighborhood.terminate).toHaveBeenCalledOnce();
  expect(boundaries.terminate).toHaveBeenCalledOnce();
  const restarted = localWorkers.get('asknownyc-neighborhood')!;
  expect(restarted).not.toBe(neighborhood);
  expect(restarted.postMessage.mock.lastCall![0].address).toEqual(location);
  expect(localWorkers.get('asknownyc-addresses')).toBe(addressWorker);
  expect(addressWorker.postMessage).toHaveBeenCalledTimes(1);
  expect(localWorkers.has('asknownyc-local-ai')).toBe(false);
});

it('opens and closes the coverage text inside the collection section', async () => {
  await mount();
  const toggle = host.querySelector<HTMLButtonElement>('.coverage-toggle')!;
  const details = host.querySelector<HTMLElement>('#' + toggle.getAttribute('aria-controls'))!;
  expect(details.hidden).toBe(true);

  await act(() => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(details.hidden).toBe(false);
  expect(details.closest('aside')).toBe(toggle.closest('aside'));
  expect(details.querySelector('a')?.textContent).toBe('BetaNYC');
  const charter = manifest.corpora.find(book => book.id === 'charter')!;
  expect(details.textContent).toContain(`${charter.selectedSections} of ${charter.eligibleSections} sections with full text`);
  expect(details.textContent).toContain('sections and headings at the publisher');
  expect(workerNames).toEqual([]);
  expect(host.querySelector('dialog[open]')).toBeNull();

  await act(() => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(details.hidden).toBe(true);
});

async function ask(value: string, enter = false) {
  const input = host.querySelector('textarea')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => {
    if (enter) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    else host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  });
}

it('routes bus questions, compares the MTA data, and refines the result without sending the draft', async () => {
  const monthly = gunzipSync(readFileSync('public/bus-performance/monthly-v1.json.gz'));
  const fetchAsset = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(monthly.toString('utf8')));
  vi.stubGlobal('fetch', fetchAsset);
  await mount();
  await ask('How fast do NYC buses go?');
  expect(host.querySelector('.bus-reply')?.textContent).toContain('Which NYC bus route should I check?');
  expect(fetchAsset).not.toHaveBeenCalled();
  await ask('SIM1');
  await vi.waitFor(() => expect(host.querySelector('.bus-reply')?.textContent).toContain('SIM1 averaged 16.66 mph'));
  expect(host.querySelector('.bus-reply a')?.getAttribute('href')).toBe('https://data.ny.gov/Transportation/MTA-Bus-Speeds-Beginning-2015/cudb-vcni');
  await ask('What about weekends?');
  await vi.waitFor(() => expect(host.querySelector('.bus-reply')?.textContent).toContain('No matching SIM1 rows'));
  await ask('How fast was the M15 SBS in November 2026?');
  await vi.waitFor(() => expect(host.querySelector('.bus-reply')?.textContent).toContain('M15 averaged 7.66 mph'));
  await ask('What about weekends?');
  await vi.waitFor(() => expect(host.querySelector('.bus-reply')?.textContent).toContain('Weekends · All published hours'));
  const button = [...host.querySelectorAll<HTMLButtonElement>('.bus-options button')].find(node => node.textContent === 'Off-Peak');
  expect(button).toBeDefined();
  await act(() => button!.click());
  await vi.waitFor(() => expect(host.querySelector('.bus-reply')?.textContent).toContain('Weekends · Off-Peak'));
  expect(fetchAsset.mock.calls).toEqual([['/bus-performance/monthly-v1.json.gz', { redirect: 'error' }]]);
  expect(window.location.hash).toBe('');
  expect(localStorage.length).toBe(0);
  expect(workerNames).toEqual([]);

  await ask('When is the next B41 bus near 360 Adams St?');
  const source = host.querySelector<HTMLAnchorElement>('.conversation-reply a');
  expect(source?.textContent).toBe('Open MTA Bus Time');
  expect(source?.href).toBe('https://bustime.mta.info/');
  expect(source?.rel).toBe('noreferrer');
  expect(fetchAsset).toHaveBeenCalledTimes(1);
});

function publish(id: number, hits = [passage], evidence = true) {
  worker.onmessage?.({ data: { type: 'results', id, hits: hits.map(item => ({ passage: item, score: 1 })), done: true, mode: 'hybrid', evidence } });
}

async function selectLaws() {
  const laws = [...host.querySelectorAll<HTMLButtonElement>('.query-area > button')].find(button => button.textContent === 'NYC laws');
  await act(() => laws?.click());
}

it('keeps an address or an unmatched question unclassified without starting a search worker', async () => {
  await mount();
  await ask('375 Pearl St, Manhattan');
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe('Check question');
  expect(host.querySelector('.conversation-reply')?.textContent).toContain('What would you like to know about this address?');
  await ask('Who won the Super Bowl?');
  expect(host.querySelector('.conversation-reply')?.textContent).toContain('No specific NYC tool matched');
  expect(workerNames).toEqual([]);
});

it('asks for a place and renders a heat comparison before its map with a direct source', async () => {
  const location = { label: '350 5 Ave, Manhattan 10118', point: [-73.98, 40.748] as [number, number] };
  const resolve = vi.spyOn(addressClient, 'resolveAddresses').mockResolvedValue([
    { ...location, streetAddress: '350 5 Ave', borough: 'Manhattan' },
  ]);
  const lookup = vi.spyOn(urbanHeatData, 'lookupUrbanHeat').mockResolvedValue({
    kind: 'heat', neighborhood: 'Midtown-Midtown South', borough: 'Manhattan', point: location.point,
    polygons: [[[[-73.99, 40.74], [-73.97, 40.74], [-73.98, 40.76], [-73.99, 40.74]]]],
    comparison: 'Midtown-Midtown South scored 3.4 out of 5, above the NYC median.',
    detail: 'This index compares historical conditions for the whole neighborhood.',
    source: { label: 'NYC Urban Heat Portal · Source data', url: 'https://urbanheat.nyc/#/download' },
    snapshotDate: '2025-03-26',
  });
  try {
    await mount();
    await ask('How does summer heat around my address compare with the rest of NYC?');
    expect(host.querySelector('[aria-label="One more detail"]')?.textContent).toContain('Which NYC street address or neighborhood should I check');
    expect(lookup).not.toHaveBeenCalled();

    await ask('How does summer heat around 350 5 Ave, Manhattan compare with the rest of NYC?');
    expect(lookup).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(location), false);
    const reply = host.querySelector('.urban-heat-reply');
    const answer = reply?.querySelector('.urban-heat-comparison');
    const map = reply?.querySelector('svg[role="img"]');
    expect(answer?.textContent).toContain('3.4 out of 5');
    expect(map?.querySelector('title')?.textContent).toBe('Map of Midtown-Midtown South showing the searched address');
    expect(answer!.compareDocumentPosition(map!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(reply?.querySelector('.urban-heat-source')?.getAttribute('href')).toBe('https://urbanheat.nyc/#/download');

    await act(() => reply?.querySelector<HTMLButtonElement>('.new-question-button')?.click());
    await ask('How does outdoor heat around the same address compare with the rest of NYC?');
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledTimes(2);
  } finally {
    resolve.mockRestore();
    lookup.mockRestore();
  }
});

it('passes device Data Saver to the worker without enabling a model mode', async () => {
  await mount();
  Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  try {
    await ask('Can my landlord increase the rent?');
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 1, query: 'Can my landlord increase the rent?', saveData: true });
    expect(host.querySelector('input[name="search-mode"]')).toBeNull();
  } finally {
    Reflect.deleteProperty(navigator, 'connection');
  }
});

async function supplyDetail(value: string) {
  const input = host.querySelector<HTMLInputElement>('#clarification-detail')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => input.form?.requestSubmit());
}

it('asks for BoardStat details and can use its verified district for a cited adopted budget', async () => {
  const snapshot = readFileSync('public/boardstat/monthly-311.json', 'utf8');
  const budget = readFileSync('public/community-budget/adopted.json', 'utf8');
  const fetchSnapshot = vi.fn(async (url: RequestInfo | URL) => new Response(String(url) === '/community-budget/adopted.json' ? budget : snapshot));
  vi.stubGlobal('fetch', fetchSnapshot);
  await mount();
  await ask('How many 311 requests?');
  expect(host.querySelector('.boardstat-reply .clarification-card')?.textContent).toContain('Which NYC community district?');
  expect(fetchSnapshot).not.toHaveBeenCalled();

  async function answerBoardStat(detail: string) {
    const input = host.querySelector<HTMLInputElement>('.boardstat-reply input')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, detail);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(() => input.form?.requestSubmit());
  }
  await answerBoardStat('Brooklyn Community District 4');
  expect(host.querySelector('.boardstat-reply .clarification-card')?.textContent).toContain('Which calendar month and year?');
  expect(fetchSnapshot).not.toHaveBeenCalled();
  await answerBoardStat('October 2026');

  expect(host.querySelector('.boardstat-count strong')?.textContent).toBe('5,143');
  expect(host.querySelector('.boardstat-period')?.textContent).toContain('Brooklyn Community District 4');
  const links = Array.from(host.querySelectorAll<HTMLAnchorElement>('.boardstat-sources a'), link => link.href);
  expect(links).toContain('https://www.beta.nyc/boardstat/district.html?geo=cd&id=304&start=2026-10-01&end=2026-10-31');
  expect(fetchSnapshot).toHaveBeenCalledOnce();
  expect(String(fetchSnapshot.mock.calls[0]?.[0])).toBe('/boardstat/monthly-311.json');
  expect(workerNames).toEqual([]);

  await ask('Show the adopted budget for the same community board in FY2027.');
  expect(host.querySelector('.boardstat-reply')).toBeNull();
  const reply = host.querySelector('.community-budget-reply')!;
  expect(reply.querySelector('.community-budget-total strong')?.textContent).toBe('$349,003');
  expect(reply.querySelector('.community-budget-period')?.textContent).toContain('Brooklyn Community Board 4');
  expect(Array.from(reply.querySelectorAll('tbody td'), cell => cell.textContent)).toEqual(['$256,628', '$31,407', '$60,968']);
  expect(Array.from(reply.querySelectorAll<HTMLAnchorElement>('.community-budget-sources a'), link => link.href)).toContain(
    'https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474',
  );
  expect(fetchSnapshot.mock.calls.map(([url]) => String(url))).toEqual(['/boardstat/monthly-311.json', '/community-budget/adopted.json']);
  expect(workerNames).toEqual([]);
});

it('asks for a missing detail supported by the retrieved idling law', async () => {
  const question = 'Can the city issue a ticket for idling my car for two minutes?';
  await mount();
  await selectLaws();
  await ask(question);
  await act(() => publish(1, passages.filter(source => source.citation === '§ 24-163')));
  expect(host.querySelector('#reply-title')?.textContent).toBe('One more detail');
  expect(host.querySelector('#clarification-prompt')?.textContent).toContain('next to a school');
  await supplyDetail('Next to a school.');
  expect(worker.postMessage).toHaveBeenCalledWith({
    type: 'search', id: 2, query: question + '\nNext to a school.',
  });
  expect(host.querySelector('.clarification-card')).toBeNull();
});

it('distinguishes related sources, an unsupported question, and a search load failure', async () => {
  await mount();
  await selectLaws();
  await ask('What does the city budget office do?');
  await act(() => worker.onmessage?.({ data: {
    type: 'results', id: 1, hits: [{ passage, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
    disposition: { kind: 'partial' },
  } }));
  expect(host.querySelector('.inline-note')?.textContent).toContain('couldn’t verify a direct answer');
  expect(host.querySelector('.source-card')).toBeTruthy();
  expect(host.querySelector('.answer-point')).toBeNull();
  await ask('Who won the Super Bowl?');
  await act(() => publish(2, [], false));
  expect(host.querySelector('.inline-note')?.textContent).toContain('don’t have enough evidence');
  expect(host.querySelector('.source-card')).toBeNull();

  await ask('What does the city budget office do?');
  await act(() => worker.onmessage?.({ data: { type: 'error', id: 3, message: 'The legal index could not load.' } }));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('The legal index could not load.');
  const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Retry search')!;
  await act(() => retry.click());
  expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'search', id: 4, query: 'What does the city budget office do?' });
});

describe('deterministic law results', () => {
  it('uses the reviewed mold clarification, then applies the submitted fact against its source', async () => {
    const law = passages.find(source => source.citation === '§ 27-2017.3' && source.subdivision === '(a)')!;
    const question = 'Is 18 square feet of visible mold in my NYC apartment in a multiple dwelling a hazardous violation?';
    await mount();
    await ask(question);
    await act(() => publish(1, [law]));
    const citation = host.querySelector<HTMLButtonElement>('.clarification-card .citation-button')!;
    expect(host.querySelector('#clarification-prompt')?.textContent).toBe('What surface is the visible mold on?');
    expect(citation.textContent).toContain('§ 27-2017.3');
    await act(() => citation.click());
    expect(host.querySelector('mark')?.textContent).toContain('except when such mold is present on tile or grout');

    const detail = 'All of the mold is on tile.';
    await supplyDetail(detail);
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'search', id: 2, query: question + '\n' + detail, followUpSourceIds: [law.id],
    });
    await act(() => publish(2, [law]));
    expect(host.querySelector('.answer-point')?.textContent).toContain('does not apply when all of the mold is on tile or grout');
  });

  it.each([
    ['There is no written or other contractual agreement with this manufacturer.', /^No\..*prohibits the manufacturer/],
    ['Yes.', /only if a contract covers the fee and the other party qualifies/],
    ['There is no written contract.', null],
  ])('checks the inline electronics detail against the exact law for %s', async (detail, answer) => {
    const law = passages.find(source => source.corpusId === 'admin_code' && source.citation === '§ 16-423' && source.subdivision === '(c)')!;
    const question = 'Can the manufacturer charge our business a fee to collect and recycle covered electronic equipment?';
    await mount();
    await selectLaws();
    await ask(question);
    await act(() => publish(1, [law]));
    expect(host.querySelector('#clarification-prompt')?.textContent).toBe('Does a contract with the manufacturer cover this charge?');
    await act(() => host.querySelector<HTMLButtonElement>('.clarification-card .citation-button')!.click());
    const quote = host.querySelector('mark')?.textContent;
    expect(quote).toContain('fee or other charge may be imposed by contractual agreement');
    await supplyDetail(detail);
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 2, hits: [{ passage: law, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
      disposition: { kind: 'partial' },
    } }));
    if (answer) {
      expect(host.querySelector('.answer-point')?.textContent).toMatch(answer);
      await act(() => host.querySelector<HTMLButtonElement>('.answer-point .citation-button')!.click());
      expect(host.querySelector('mark')?.textContent).toBe(quote);
    } else {
      expect(host.querySelector('.answer-point')).toBeNull();
      expect(host.querySelector('.answer-card')?.textContent).toContain('doesn’t establish how the cited rule applies');
    }
  });

  it('verifies both passages of a source-bound clarification and opens the controlling subdivision', async () => {
    const common = { ...passage, citation: '§ 99-201', title: 'Access to municipal garages',
      corpus: 'Rules of the City of New York', titleNumber: '52' };
    const definitions = {
      ...common, id: 'garage:definitions', subdivision: '(a)',
      text: 'The term “managed access” means barriers to vehicle access except the following: vehicles making deliveries to occupants. The term “restricted access” means temporary closure to vehicles.',
    };
    const restriction = {
      ...common, id: 'garage:restriction', subdivision: '(b)(8)(ii)',
      text: '(ii) Keep the lane clear. (9) No person shall remove the notice. (10) Unless explicitly permitted by the Department, no operator of a vehicle shall enter any municipal garage categorized as restricted access.',
    };
    const question = 'During municipal garage hours, can a delivery driver enter the garage with a vehicle? The department gave the driver no permission.';
    await mount();
    await selectLaws();
    await ask(question);
    await act(() => publish(1, [definitions, restriction]));
    expect(host.querySelector('#clarification-prompt')?.textContent).toContain('Managed Access or Restricted Access');
    expect(host.querySelector('.answer-point')).toBeNull();

    const detail = 'The garage is categorized as Restricted Access during those hours.';
    await supplyDetail(detail);
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'search', id: 2, query: question + '\n' + detail, followUpSourceIds: [restriction.id, definitions.id],
    });
    await act(() => publish(2, [restriction, definitions]));
    expect(host.querySelector('.answer-point')?.textContent).toMatch(/^No under the restricted access rule/);
    const citation = host.querySelector<HTMLButtonElement>('.answer-point .citation-button')!;
    expect(citation.textContent).toContain('52 RCNY § 99-201 (b)(10)');
    await act(() => citation.click());
    expect(host.querySelector('mark')?.textContent).toContain('no operator of a vehicle shall enter');
  });

  it('does not present a worker suggestion for a missing fact when the sources cannot verify it', async () => {
    await mount();
    await selectLaws();
    await ask('What does the city budget office do?');
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, hits: [{ passage, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
      disposition: { kind: 'clarify', question: 'Does the building have automatic sprinkler protection?' },
    } }));
    expect(host.querySelector('.clarification-card')).toBeNull();
    expect(host.querySelector('.citation-button')).toBeNull();
    expect(host.querySelector('.source-card')).toBeTruthy();
  });

  it('shows search progress and ignores stale worker results', async () => {
    await mount();
    await selectLaws();
    await ask('Who adopts the budget?');
    const reply = host.querySelector('.query')?.nextElementSibling;
    expect(reply?.classList.contains('conversation-reply')).toBe(true);
    expect(reply?.querySelector('.reply-activity')).toBeTruthy();
    expect(document.activeElement).toBe(reply?.querySelector('h2'));

    await ask(snowQuestion, true);
    await act(() => publish(1));
    expect(host.querySelector('.reply-activity')).toBeTruthy();
    expect(host.querySelector('.source-card')).toBeNull();
    await act(() => publish(2, snowPassages));
    expect(host.querySelector('.answer-point')?.textContent).toContain('4 hours after the snow stops');
    await act(() => publish(1));
    expect(host.querySelector('.answer-point')?.textContent).toContain('4 hours after the snow stops');
    expect(workerNames).toEqual(['asknownyc-search']);
  });

  it('gives cited snow guidance without WebGPU and ignores a saved AI preference', async () => {
    const gpu = vi.fn(() => { throw new Error('Law search must not check WebGPU.'); });
    Object.defineProperty(navigator, 'gpu', { get: gpu, configurable: true });
    localStorage.setItem('asknownyc.search-mode', 'ai');
    localStorage.setItem('unrelated', 'keep');
    try {
      await mount();
      await ask(snowQuestion);
      await act(() => publish(1, snowPassages));
      const reply = host.querySelector('.conversation-reply')!;
      expect(reply.querySelector('h2')?.textContent).toBe('Rule summary');
      expect(reply.querySelector('.answer-point')?.textContent).toContain('4 hours after the snow stops');
      expect(reply.querySelector('.citation-button')?.textContent).toContain('16-123');
      expect(gpu).not.toHaveBeenCalled();
      expect(workerNames).toEqual(['asknownyc-search']);
      expect(localStorage.getItem('asknownyc.search-mode')).toBeNull();
      expect(localStorage.getItem('unrelated')).toBe('keep');
      expect(host.querySelector('input[name="search-mode"]')).toBeNull();
    } finally {
      Reflect.deleteProperty(navigator, 'gpu');
    }
  });

  it('shows a publisher link for a catalog-only exact citation', async () => {
    await mount();
    await ask('NYC Charter § 292');
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, done: true, mode: 'exact', evidence: false, hits: [], canAnswer: false,
      references: [{ id: 'charter:292', title: 'Sinking fund', citation: 'NYC Charter § 292', sourceUrl: 'https://codelibrary.amlegal.com/' }],
    } }));
    expect(host.querySelector('#reply-title')?.textContent).toBe('Citation lookup');
    expect(host.querySelector('.catalog-references a')?.textContent).toBe('Sinking fund');
    expect(host.querySelector('.answer-point')).toBeNull();
  });

  it('shows a named law location and opens its verified publisher chapter link', async () => {
    const source: Passage = { ...passage, corpus: 'NYC Administrative Code',
      id: 'admin:library', citation: '§ 19-305', title: '§ 19-305 Community library access.', titleNumber: '19',
      chapter: { citation: 'Title 19, Chapter 3', title: 'Chapter 3: Public Libraries', sourceUrl: 'https://codelibrary.amlegal.com/chapter/' },
      text: 'The department shall provide access to neighborhood branches.',
    };
    await mount();
    await ask('Where is the NYC Community Library Access Law?');
    await act(() => publish(1, [source]));
    expect(host.querySelector('#reply-title')?.textContent).toBe('Law location');
    expect(host.querySelector('.answer-point')?.textContent).toContain('Public Libraries');
    await act(() => host.querySelector<HTMLButtonElement>('.answer-point .citation-button')!.click());
    expect(host.querySelector('mark')?.textContent).toBe(source.text);
    expect([...host.querySelectorAll('.source-card a')].some(link => link.getAttribute('href') === source.chapter!.sourceUrl)).toBe(true);
  });

  it('keeps useful keyword sources when semantic retrieval fails', async () => {
    await mount();
    await selectLaws();
    await ask('Does the city have an independent budget office?');
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, hits: [{ passage, score: 1 }], done: true, mode: 'keyword', evidence: true,
      notice: 'Semantic search is unavailable. Showing keyword matches.',
    } }));
    expect(host.textContent).toContain('Semantic search is unavailable');
    expect(host.querySelector('.result-state')?.textContent).toContain('Keyword matches');
    expect(host.querySelector('.source-card')?.textContent).toContain('Budget office');
    expect(host.querySelector('.answer-point')).toBeNull();
    expect(host.querySelector('.share-answer-button')).toBeNull();
  });

  it('puts a verified rule before its sources and highlights its exact supporting words', async () => {
    await mount();
    await ask(snowQuestion);
    await act(() => publish(1, snowPassages));
    const answer = host.querySelector('.answer-point')!;
    expect(answer.textContent).toContain('4 hours after the snow stops');
    const toggle = host.querySelector<HTMLButtonElement>('.sources-toggle')!;
    expect(toggle.textContent).toBe('View sources');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const citation = answer.querySelector('button')!;
    const card = document.getElementById(citation.getAttribute('aria-controls')!) as HTMLDetailsElement;
    expect(answer.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.open).toBe(false);
    await act(() => citation.click());
    expect(card.open).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const legalText = card.querySelector<HTMLElement>('section.legal-text')!;
    expect(legalText.tabIndex).toBe(0);
    expect(legalText.getAttribute('aria-label')).toMatch(/^Legal text for NYC Admin\. Code § 16-123/);
    expect(legalText.querySelector('mark')?.textContent).toContain('after the snow ceases to fall');
    expect(card.querySelector('a')?.getAttribute('href')).toBe(snowPassages[0].sourceUrl);
    const back = card.querySelector<HTMLButtonElement>('button')!;
    expect(back.textContent).toBe('Back to answer');
    await act(() => back.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('copies a local replay link beside New question', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await mount();
    await ask(snowQuestion);
    expect(host.querySelector('.share-answer-button')).toBeNull();
    await act(() => publish(1, snowPassages));
    const actions = host.querySelector('.reply-actions')!;
    expect(actions.querySelector('.new-question-button')?.textContent).toBe('New question');
    await act(() => actions.querySelector<HTMLButtonElement>('.share-answer-button')!.click());
    const url = new URL(writeText.mock.calls[0][0]);
    expect(url.search).toBe('');
    expect(readSharedQuestion(url.hash)).toEqual({ area: 'laws', question: snowQuestion });
    expect(actions.querySelector('[role="status"]')?.textContent).toBe('Link copied.');
  });

  it.each([false, true])('uses native sharing and respects cancellation (%s)', async abort => {
    const nativeShare = vi.fn(async (_data: ShareData) => {
      if (abort) throw new DOMException('Share cancelled', 'AbortError');
    });
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { share: nativeShare, canShare: () => true, clipboard: { writeText } });
    await mount();
    await ask(snowQuestion);
    await act(() => publish(1, snowPassages));
    await act(() => host.querySelector<HTMLButtonElement>('.share-answer-button')!.click());
    expect(nativeShare).toHaveBeenCalledOnce();
    const payload = nativeShare.mock.calls[0][0];
    expect(payload.title).toBe('AskNowNYC result');
    expect(payload.text).toBeUndefined();
    expect(readSharedQuestion(new URL(payload.url!).hash)).toEqual({ area: 'laws', question: snowQuestion });
    expect(writeText).not.toHaveBeenCalled();
    expect(host.querySelector('.share-copy')).toBeNull();
  });

  it('offers a selectable link when clipboard access is denied', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
    await mount();
    await ask(snowQuestion);
    await act(() => publish(1, snowPassages));
    await act(() => host.querySelector<HTMLButtonElement>('.share-answer-button')!.click());
    const field = host.querySelector<HTMLTextAreaElement>('.share-copy textarea')!;
    expect(field.readOnly).toBe(true);
    expect(readSharedQuestion(new URL(field.value).hash)).toEqual({ area: 'laws', question: snowQuestion });
    expect(document.activeElement).toBe(field);
  });

  it.each(['.clear-question', '.new-question-button'])('starts a fresh search with %s and restores focus', async selector => {
    await mount();
    await ask(snowQuestion);
    expect(host.querySelector(selector)).toBeNull();
    await act(() => publish(1, snowPassages));
    expect(host.querySelector('.answer-content')?.nextElementSibling?.querySelector('.new-question-button')?.textContent).toBe('New question');
    const firstWorker = worker;
    await act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
    expect(firstWorker.terminate).toHaveBeenCalledOnce();
    const input = host.querySelector('textarea')!;
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(host.querySelector('.clear-question')).toBeNull();
    expect(host.querySelector('.conversation-reply')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

    await selectLaws();
    await ask('Who adopts the budget?', true);
    await act(() => { publish(1, snowPassages); publish(2); });
    expect(host.querySelector('.source-card')?.textContent).toContain('Budget office');
    expect(host.querySelector('.answer-point')).toBeNull();
    expect(worker).not.toBe(firstWorker);
    expect(workerNames).toEqual(['asknownyc-search', 'asknownyc-search']);
  });

  it('opens a verified related subdivision and leaves unrelated context out of the displayed sources', async () => {
    const frozen = snowPassages.find(source => /frozen so hard/.test(source.text))!;
    const uncited: Passage = { ...passage, id: 'uncited', text: 'The director shall publish a report.' };
    const hits = snowPassages.filter(source => source.id !== frozen.id);
    await mount();
    await ask(snowQuestion);
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, hits: hits.map(source => ({ passage: source, score: 1 })),
      related: [frozen, uncited], done: true, mode: 'hybrid', evidence: true,
    } }));
    const citation = Array.from(host.querySelectorAll<HTMLButtonElement>('.answer-point .citation-button'))
      .find(button => button.getAttribute('aria-controls') === 'source-' + frozen.id)!;
    await act(() => citation.click());
    expect(document.getElementById('source-' + frozen.id)?.querySelector('mark')?.textContent).toContain('frozen so hard');
    expect(document.getElementById('source-' + uncited.id)).toBeNull();
  });
});

it('distinguishes exact lookups from questions about a citation', () => {
  for (const value of ['§ 27–2029', 'Charter § 259', '56 RCNY § 1-04', 'NYC Admin. Code § 17-503(b)', '259']) {
    expect(isCitationLookup(value)).toBe(true);
  }
  expect(isCitationLookup('What does § 27-2029 require?')).toBe(false);
});
