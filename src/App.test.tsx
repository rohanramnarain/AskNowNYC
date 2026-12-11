// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { MapLocation } from './addresses/types';
import type { BoundaryResult } from './boundaries/types';
import type { NeighborhoodResult } from './neighborhood/types';
import { checkLocalAI, createLocalAI, type LocalAI } from './ai/client';
import { makeConditionPrompt } from './ai/conditional-evidence';
import { describeProgress, isCitationLookup } from './ai/search-mode';
import type { CorpusManifest, Passage, SearchEvent, SearchRequest } from './search/types';
import type { PerformanceReport } from './performance/report';

vi.mock('./ai/client', () => ({ checkLocalAI: vi.fn(), createLocalAI: vi.fn() }));

class SearchWorker {
  onmessage?: (event: { data: SearchEvent }) => void;
  postMessage = vi.fn<(request: SearchRequest) => void>();
  terminate() {}
}
const passage: Passage = { id: 'charter:259:1', sourceId: '259', citation: '§ 259', title: 'Budget office', text: 'There shall be an independent budget office.', corpus: 'NYC Charter', sourceUrl: 'https://codelibrary.amlegal.com/', versionDate: '2026-11-27' };

let host: HTMLElement;
let root: Root;
let worker: SearchWorker;
let engine: LocalAI;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('Worker', class extends SearchWorker { constructor() { super(); worker = this; } });
  localStorage.clear();
  vi.mocked(checkLocalAI).mockReset().mockResolvedValue({ supported: true });
  vi.mocked(createLocalAI).mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  engine = { answer: vi.fn().mockResolvedValue({ status: 'insufficient' }), interrupt: vi.fn(), dispose: vi.fn() };
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount() { await act(() => root.render(<App />)); }

it('leads with everyday questions and offers all covered benchmark questions in the same carousel', async () => {
  const report: PerformanceReport = JSON.parse(readFileSync('public/data/search-performance.json', 'utf8'));
  const expected = report.questions.filter(row => row.scope === 'covered').map(row => row.question);
  await mount();
  const track = host.querySelector<HTMLDivElement>('#example-slides')!;
  const everyday = host.querySelector<HTMLButtonElement>('.example-collections button:first-child')!;
  const benchmark = host.querySelector<HTMLButtonElement>('.example-collections button:last-child')!;
  expect(everyday.getAttribute('aria-pressed')).toBe('true');
  expect(track.textContent).toContain('When are dogs allowed off leash in NYC parks?');
  expect(track.textContent).toContain('How hot does the water in my apartment have to be?');
  expect(track.textContent).not.toContain('rulemaking');
  await act(() => benchmark.click());
  expect(benchmark.getAttribute('aria-pressed')).toBe('true');
  const cards = Array.from(track.querySelectorAll('button'));
  expect(cards).toHaveLength(14);
  expect(cards.map(card => card.querySelector('strong')?.textContent).sort()).toEqual(expected.sort());

  Object.defineProperties(track, { clientWidth: { value: 300 }, scrollWidth: { value: 4200 } });
  const next = host.querySelector<HTMLButtonElement>('[aria-label="Next questions"]')!;
  const previous = host.querySelector<HTMLButtonElement>('[aria-label="Previous questions"]')!;
  const scroll = vi.spyOn(track, 'scrollBy');
  await act(() => track.dispatchEvent(new Event('scroll')));
  expect(previous.getAttribute('aria-disabled')).toBe('true');
  await act(() => next.click());
  expect(scroll).toHaveBeenCalledWith({ left: 300 });
  await act(() => { track.scrollLeft = 3900; track.dispatchEvent(new Event('scroll')); });
  expect(next.getAttribute('aria-disabled')).toBe('true');
  await act(() => previous.click());
  expect(scroll).toHaveBeenCalledWith({ left: -300 });

  await act(() => host.querySelector<HTMLInputElement>('input[value="sources"]')!.click());
  await act(() => cards.at(-1)!.click());
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 1, query: cards.at(-1)!.querySelector('strong')?.textContent });
  expect(host.querySelectorAll('.topic')).toHaveLength(14);

  await act(() => everyday.click());
  expect(track.scrollLeft).toBe(0);
  expect(track.textContent).toContain('When are dogs allowed off leash in NYC parks?');
});

it('identifies the two local models in About', async () => {
  await mount();
  await act(() => host.querySelector<HTMLButtonElement>('[aria-label="About and coverage"]')!.click());
  const dialog = host.querySelector<HTMLDialogElement>('dialog[open]');
  expect(dialog?.textContent).toContain('4-bit weights');
  expect(dialog?.querySelector('a[href$="Qwen2.5-1.5B-Instruct-q4f16_1-MLC"]')?.textContent).toBe('Qwen2.5-1.5B-Instruct');
  expect(dialog?.querySelector('a[href$="all-MiniLM-L6-v2"]')?.textContent).toBe('MiniLM-L6-v2');
});

it('hands an address from SLAM to district maps and back without a second address lookup', async () => {
  const localWorkers = new Map<string, LocalWorker>();
  class LocalWorker {
    onmessage?: (event: { data: { id: number; result: NeighborhoodResult | BoundaryResult } }) => void;
    postMessage = vi.fn<(request: { id: number; question: string; address?: MapLocation }) => void>();
    terminate() {}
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
  expect(neighborhood.postMessage.mock.lastCall![0].address).toEqual(location);
  expect(localWorkers.has('asknownyc-addresses')).toBe(false);
  expect(createLocalAI).not.toHaveBeenCalled();
});

it('opens and closes the coverage text inside the collection section', async () => {
  await mount();
  const metadata: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
  await act(() => worker.onmessage?.({ data: { type: 'metadata', metadata } }));
  const toggle = host.querySelector<HTMLButtonElement>('.coverage-toggle')!;
  const details = host.querySelector<HTMLElement>('#' + toggle.getAttribute('aria-controls'))!;
  expect(details.hidden).toBe(true);

  await act(() => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(details.hidden).toBe(false);
  expect(details.closest('aside')).toBe(toggle.closest('aside'));
  expect(details.querySelector('a')?.textContent).toBe('BetaNYC');
  expect(details.textContent).toContain('62 of 768 sections with full text');
  expect(details.textContent).toContain('sections and headings at the publisher');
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

function publish(id: number, hits = [passage], evidence = true) {
  worker.onmessage?.({ data: { type: 'results', id, hits: hits.map(item => ({ passage: item, score: 1 })), done: true, mode: 'hybrid', evidence } });
}

it('passes device Data Saver to the worker without changing the selected mode', async () => {
  await mount();
  Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  try {
    await ask('Can my landlord increase the rent?');
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 1, query: 'Can my landlord increase the rent?', saveData: true });
    expect(host.querySelector<HTMLInputElement>('input[value="ai"]')?.checked).toBe(true);
  } finally {
    Reflect.deleteProperty(navigator, 'connection');
  }
});

it('asks for a missing detail in the reply and searches again with only the current question', async () => {
  await mount();
  await ask('Can the city issue a ticket for idling my car for two minutes?');
  await act(() => worker.onmessage?.({ data: {
    type: 'results', id: 1, hits: [], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
    disposition: { kind: 'clarify', question: 'Was the vehicle next to a school, inside or next to a city park, or somewhere else?' },
  } }));
  expect(host.querySelector('#reply-title')?.textContent).toBe('One more detail');
  expect(createLocalAI).not.toHaveBeenCalled();
  const detail = host.querySelector<HTMLInputElement>('#clarification-detail')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(detail, 'Next to a school.');
    detail.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => detail.form?.requestSubmit());
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 2, query: 'Can the city issue a ticket for idling my car for two minutes?\nNext to a school.' });
  expect(host.querySelector('.clarification-card')).toBeNull();
});

it('distinguishes a partial source search from an abstention and leaves both out of model generation', async () => {
  await mount();
  await ask('What can I do?');
  await act(() => worker.onmessage?.({ data: {
    type: 'results', id: 1, hits: [{ passage, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
    disposition: { kind: 'partial' },
  } }));
  expect(host.querySelector('.inline-note')?.textContent).toContain('couldn’t verify a direct answer');
  expect(host.querySelector('.source-card')).toBeTruthy();
  await act(() => worker.onmessage?.({ data: {
    type: 'results', id: 1, hits: [], done: true, mode: 'hybrid', evidence: false, canAnswer: false,
    disposition: { kind: 'insufficient' },
  } }));
  expect(host.querySelector('.inline-note')?.textContent).toContain('don’t have enough evidence');
  expect(host.querySelector('.source-card')).toBeNull();
  expect(createLocalAI).not.toHaveBeenCalled();
});

function pendingModel() {
  let resolve!: (value: LocalAI) => void;
  const waiting = new Promise<LocalAI>(done => { resolve = done; });
  vi.mocked(createLocalAI).mockReturnValue(waiting);
  return resolve;
}

describe('local AI in the search flow', () => {
  it('verifies a reviewed follow-up, then applies a submitted fact without starting the model', async () => {
    const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
    const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
    const law = passages.find(passage => passage.citation === '§ 27-2017.3' && passage.subdivision === '(a)')!;
    const question = 'Is 18 square feet of visible mold in my NYC apartment in a multiple dwelling a hazardous violation?';
    await mount();
    await ask(question);
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, hits: [{ passage: law, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
      disposition: { kind: 'clarify', question: 'What surface is the visible mold on?' },
    } }));
    const citation = host.querySelector<HTMLButtonElement>('.clarification-card .citation-button')!;
    expect(citation.textContent).toContain('§ 27-2017.3');
    await act(() => citation.click());
    expect(host.querySelector('mark')?.textContent).toContain('except when such mold is present on tile or grout');
    const detail = 'All of the mold is on tile.';
    const input = host.querySelector<HTMLInputElement>('#clarification-detail')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, detail);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(() => input.form?.requestSubmit());
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 2, query: `${question}\n${detail}` });
    await act(() => publish(2, [law]));
    expect(host.querySelector('.answer-point')?.textContent).toContain('does not apply when all of the mold is on tile or grout');
    expect(createLocalAI).not.toHaveBeenCalled();
  });

  it.each([
    ['There is no written or other contractual agreement with this manufacturer.', true],
    ['There is no written contract.', false],
  ])('checks an inline detail against the exact law before drawing a conclusion from %s', async (detail, settled) => {
    const manifest: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
    const passages: Passage[] = JSON.parse(readFileSync(`public/data/${manifest.passages}`, 'utf8'));
    const law = passages.find(passage => passage.corpusId === 'admin_code' && passage.citation === '§ 16-423' && passage.subdivision === '(c)')!;
    const question = 'Can the manufacturer charge our business a fee to collect and recycle covered electronic equipment?';
    const condition = [...makeConditionPrompt(question, [], [law])!.options.values()]
      .find(option => option.condition === 'by contractual agreement')!;
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    vi.mocked(engine.answer).mockResolvedValueOnce({ status: 'clarify', condition });
    await mount();
    await ask(question);
    await act(() => publish(1, [law]));
    const input = host.querySelector<HTMLInputElement>('#clarification-detail')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, detail);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(() => input.form?.requestSubmit());
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 2, hits: [{ passage: law, score: 1 }], done: true, mode: 'hybrid', evidence: true, canAnswer: false,
      disposition: { kind: 'partial' },
    } }));
    expect(engine.answer).toHaveBeenCalledTimes(1);
    if (settled) {
      expect(host.querySelector('.answer-point')?.textContent).toMatch(/^No\..*prohibits the manufacturer/);
      await act(() => host.querySelector<HTMLButtonElement>('.answer-point .citation-button')!.click());
      expect(host.querySelector('mark')?.textContent).toBe(condition.quote);
    } else {
      expect(host.querySelector('.answer-point')).toBeNull();
      expect(host.querySelector('.answer-card')?.textContent).toContain('doesn’t establish how the cited rule applies');
    }
  });

  it('verifies the cited condition before showing a follow-up and highlights the original clause', async () => {
    const text = 'An owner may operate the facility only if the building has automatic sprinkler protection.';
    const law = { ...passage, text };
    const condition = { sourceId: law.id, quote: text, condition: 'the building has automatic sprinkler protection',
      question: 'Does the building have automatic sprinkler protection?' };
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    vi.mocked(engine.answer).mockResolvedValueOnce({ status: 'clarify', condition });
    await mount();
    const original = 'Can I operate the facility in my building?';
    await ask(original);
    await act(() => publish(1, [law]));
    expect(host.querySelector('.clarification-card')?.textContent).toContain(condition.question);
    expect(host.querySelector('.answer-point')).toBeNull();
    await act(() => host.querySelector<HTMLButtonElement>('.clarification-card .citation-button')!.click());
    expect(host.querySelector('.source-card')?.hasAttribute('open')).toBe(true);
    expect(host.querySelector('mark')?.textContent).toBe(text);

    const input = host.querySelector<HTMLInputElement>('#clarification-detail')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Yes.');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(() => input.form?.requestSubmit());
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 2, query: `${original}\n${condition.question} Yes.` });

    await act(() => publish(2, [law]));
    expect(host.querySelector('.clarification-card')).toBeNull();
    expect(host.querySelector('.answer-point')?.textContent).toContain('Your detail meets the condition');
    expect(engine.answer).toHaveBeenCalledTimes(1);

    vi.mocked(engine.answer).mockResolvedValueOnce({ status: 'clarify', condition: { ...condition, sourceId: 'invented' } });
    await ask('Could I operate the facility in my building?');
    await act(() => publish(3, [law]));
    expect(host.querySelector('.clarification-card')).toBeNull();
    expect(host.querySelector('.answer-card')?.textContent).toContain('couldn’t verify');
  });

  it('starts once for the newest eligible search and shows model progress with the sources', async () => {
    const ready = pendingModel();
    await mount();
    expect(createLocalAI).not.toHaveBeenCalled();
    expect(host.querySelector('#mode-help')?.textContent).toContain('900 MB');
    await ask('Who adopts the budget?');
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'search', id: 1, query: 'Who adopts the budget?' });
    expect(createLocalAI).not.toHaveBeenCalled();
    const reply = host.querySelector('.query')?.nextElementSibling;
    expect(reply?.classList.contains('conversation-reply')).toBe(true);
    expect(reply?.querySelector('.reply-activity')).toBeTruthy();
    expect(document.activeElement).toBe(reply?.querySelector('h2'));
    await ask('Which office is independent?', true);
    await act(() => { publish(1); publish(2); });
    expect(createLocalAI).toHaveBeenCalledTimes(1);
    const [progress] = vi.mocked(createLocalAI).mock.calls[0];
    await act(() => {
      progress({ text: 'Fetching param cache[3/12]: 78MB fetched.', progress: 0.23, timeElapsed: 2 });
    });
    expect(host.querySelector('progress')?.value).toBe(0.23);
    expect(host.querySelector('.load-stage')?.textContent).toContain('78 MB downloaded · 23%');
    expect(host.querySelector('.source-card')).toBeTruthy();
    await act(() => ready(engine));
    expect(engine.answer).toHaveBeenCalledExactlyOnceWith('Which office is independent?', [passage], expect.any(Function));
  });

  it('gives the cited snow rule immediately on browsers without WebGPU', async () => {
    const data: CorpusManifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
    const passages: Passage[] = JSON.parse(readFileSync(`public/data/${data.passages}`, 'utf8'));
    const snow = passages.filter(passage => passage.citation === '§ 16-123');
    vi.mocked(checkLocalAI).mockResolvedValue({ supported: false, reason: 'No WebGPU.' });
    await mount();
    await ask('How soon after a snowstorm do I have to shovel the sidewalk outside my building?');
    await act(() => publish(1, snow));
    expect(createLocalAI).not.toHaveBeenCalled();
    const reply = host.querySelector('.conversation-reply')!;
    expect(reply.querySelector('h2')?.textContent).toBe('Rule summary');
    expect(reply.querySelector('.answer-point')?.textContent).toContain('4 hours after the snow stops');
    expect(reply.querySelector('.citation-button')?.textContent).toContain('16-123');
  });

  it('shows a catalog link and skips the model when only the citation is available', async () => {
    await mount();
    await ask('NYC Charter § 292');
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, done: true, mode: 'exact', evidence: false, hits: [], canAnswer: false,
      references: [{ id: 'charter:292', title: 'Sinking fund', citation: 'NYC Charter § 292', sourceUrl: 'https://codelibrary.amlegal.com/' }],
    } }));
    expect(createLocalAI).not.toHaveBeenCalled();
    expect(host.querySelector('.catalog-references a')?.textContent).toBe('Sinking fund');
    expect(host.querySelector('.answer-point')).toBeNull();
  });

  it('honors source-only searches, cancels a pending model, and ignores its late completion', async () => {
    const ready = pendingModel();
    await mount();
    await act(() => host.querySelector<HTMLInputElement>('input[value="sources"]')!.click());
    await act(() => host.querySelector<HTMLButtonElement>('.topic')!.click());
    await act(() => publish(1));
    expect(createLocalAI).not.toHaveBeenCalled();
    expect(host.querySelector('.source-card')).toBeTruthy();
    await act(() => host.querySelector<HTMLInputElement>('input[value="ai"]')!.click());
    const [progress, options] = vi.mocked(createLocalAI).mock.calls[0];
    await act(() => host.querySelector<HTMLButtonElement>('.loading-card button')!.click());
    expect(options?.signal?.aborted).toBe(true);
    await act(() => {
      progress({ text: 'Late progress', progress: 1, timeElapsed: 2 });
      ready(engine);
    });
    expect(engine.dispose).toHaveBeenCalledOnce();
    expect(engine.answer).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain('Late progress');
    expect(host.querySelector('.source-card')).toBeTruthy();
    await act(() => root.unmount());
    root = createRoot(host);
    await mount();
    expect(host.querySelector<HTMLInputElement>('input[value="sources"]')?.checked).toBe(true);
  });

  it('opens a bare citation directly and retries initialization on the same question', async () => {
    vi.mocked(createLocalAI).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(engine);
    await mount();
    await act(() => host.querySelector<HTMLButtonElement>('.citation-hint button')!.click());
    expect(createLocalAI).not.toHaveBeenCalled();
    await ask('Where is the independent budget office established?');
    await act(() => publish(2));
    expect(host.querySelector('.answer-card')?.textContent).toContain('Local AI couldn’t load');
    await act(() => host.querySelector<HTMLButtonElement>('.answer-card button')!.click());
    expect(createLocalAI).toHaveBeenCalledTimes(2);
    expect(engine.answer).toHaveBeenCalledOnce();
  });

  it('waits for the initial device check after a suggested question and abstains when evidence is missing', async () => {
    let checked!: (value: { supported: boolean }) => void;
    vi.mocked(checkLocalAI).mockReturnValue(new Promise(done => { checked = done; }));
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    await mount();
    await act(() => host.querySelector<HTMLButtonElement>('.topic')!.click());
    expect(host.textContent).toContain('Checking this device for local AI');
    expect(createLocalAI).not.toHaveBeenCalled();
    await act(() => { publish(1, [], false); checked({ supported: true }); });
    expect(createLocalAI).toHaveBeenCalledOnce();
    expect(engine.answer).not.toHaveBeenCalled();
    expect(host.querySelector('.answer-card')?.textContent).toContain('enough evidence');
  });

  it('keeps search usable when the device lacks WebGPU', async () => {
    vi.mocked(checkLocalAI).mockResolvedValue({ supported: false, reason: 'No WebGPU adapter.' });
    await mount();
    expect(host.querySelector<HTMLInputElement>('input[value="ai"]')?.disabled).toBe(true);
    expect(host.querySelector<HTMLInputElement>('input[value="sources"]')?.checked).toBe(true);
    await ask('Which section covers the budget?');
    await act(() => publish(1));
    expect(createLocalAI).not.toHaveBeenCalled();
    expect(host.textContent).toContain('No WebGPU adapter.');
    expect(host.querySelector('.source-card')).toBeTruthy();
  });

  it('puts a paraphrase before the sources and opens its exact supporting words from the inline citation', async () => {
    const point = { sourceId: passage.id, quote: passage.text, text: 'The city has its own independent budget office.' };
    vi.mocked(engine.answer).mockImplementation(async (_question, _passages, publishClaim) => {
      publishClaim(point);
      return { status: 'answered', claims: [point] };
    });
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    await mount();
    await ask('Does the city have an independent budget office?');
    await act(() => publish(1));
    const answer = host.querySelector('.answer-point')!;
    const card = host.querySelector<HTMLDetailsElement>('.source-card')!;
    expect(answer.textContent).toContain(point.text);
    expect(answer.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.open).toBe(false);
    expect(host.querySelector<HTMLButtonElement>('.sources-toggle')?.getAttribute('aria-expanded')).toBe('false');
    const citation = answer.querySelector('button')!;
    expect(citation.textContent).toBe('NYC Charter § 259');
    await act(() => citation.click());
    expect(card.open).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('.sources-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(card.querySelector('mark')?.textContent).toBe(passage.text);
    expect(card.querySelector('a')?.getAttribute('href')).toBe(passage.sourceUrl);
    const back = card.querySelector<HTMLButtonElement>('button')!;
    expect(back.textContent).toBe('Back to answer');
    await act(() => back.click());
    expect(host.querySelector('.sources-toggle')?.getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['.clear-question', '.new-question-button'])('starts a fresh search with %s and keeps the model ready', async (selector) => {
    const claim = { sourceId: passage.id, text: 'The budget office is independent.', quote: passage.text };
    vi.mocked(engine.answer).mockResolvedValueOnce({ status: 'answered', claims: [claim] });
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    await mount();
    await ask('Which office is independent?');
    expect(host.querySelector(selector)).toBeNull();
    await act(() => publish(1));
    expect(host.querySelector('.answer-point')?.textContent).toContain(claim.text);
    expect(host.querySelector('.answer-content')?.nextElementSibling?.textContent).toBe('New question');

    const clear = host.querySelector<HTMLButtonElement>(selector)!;
    await act(() => clear.click());
    const input = host.querySelector('textarea')!;
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(host.querySelector('.clear-question')).toBeNull();
    expect(host.querySelector('.conversation-reply')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(engine.dispose).not.toHaveBeenCalled();
    expect(host.querySelector('.ai-indicator')?.textContent).toBe('AI ready');

    const other = { ...passage, id: 'housing:heat', title: 'Heat to be supplied', text: 'Heat must be supplied during the stated season.' };
    await ask('When is heat required?', true);
    await act(() => { publish(1); publish(2, [other]); });
    expect(createLocalAI).toHaveBeenCalledTimes(1);
    expect(engine.answer).toHaveBeenCalledTimes(2);
    expect(engine.answer).toHaveBeenLastCalledWith('When is heat required?', [other], expect.any(Function));
    expect(host.querySelector('[id="source-charter:259:1"]')).toBeNull();
  });

  it('never displays a model-supplied reference that does not belong to the results', async () => {
    const bad = { sourceId: 'unknown', quote: passage.text, text: 'An unsupported claim.' };
    vi.mocked(engine.answer).mockImplementation(async (_question, _passages, publishClaim) => {
      publishClaim(bad);
      return { status: 'answered', claims: [bad] };
    });
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    await mount();
    await ask('What does the budget office do?');
    await act(() => publish(1));
    expect(host.textContent).not.toContain(bad.text);
    expect(host.querySelector('.citation-button')).toBeNull();
    expect(host.querySelector('.source-card')).toBeTruthy();
  });

  it('opens a cited subdivision from the top-ranked section when more evidence was needed', async () => {
    const subdivision: Passage = { ...passage, id: 'charter:259:2', subdivision: '(b)', text: 'The director shall appoint such personnel as may be necessary.' };
    const uncited: Passage = { ...passage, id: 'charter:259:3', subdivision: '(c)', text: 'The director shall publish a report.' };
    const point = { sourceId: subdivision.id, text: 'The director appoints staff as needed.', quote: subdivision.text };
    vi.mocked(engine.answer).mockResolvedValue({ status: 'answered', claims: [point] });
    vi.mocked(createLocalAI).mockResolvedValue(engine);
    await mount();
    await ask('Who appoints staff to the independent budget office?');
    await act(() => worker.onmessage?.({ data: {
      type: 'results', id: 1, hits: [{ passage, score: 1 }], related: [subdivision, uncited], done: true, mode: 'hybrid', evidence: true,
    } }));
    expect(engine.answer).toHaveBeenCalledWith(expect.any(String), [passage, subdivision, uncited], expect.any(Function));
    expect(host.querySelectorAll('.source-card')).toHaveLength(2);
    await act(() => host.querySelector<HTMLButtonElement>('.citation-button')!.click());
    expect(document.getElementById('source-' + subdivision.id)?.querySelector('mark')?.textContent).toBe(subdivision.text);
  });
});

it('distinguishes exact lookups from questions about a citation', () => {
  for (const value of ['§ 27–2029', 'Charter § 259', '56 RCNY § 1-04', 'NYC Admin. Code § 17-503(b)', '259']) {
    expect(isCitationLookup(value)).toBe(true);
  }
  expect(isCitationLookup('What does § 27-2029 require?')).toBe(false);
});

it('distinguishes download, cache loading, GPU preparation, and indeterminate startup', () => {
  expect(describeProgress().fraction).toBeUndefined();
  expect(describeProgress({ text: 'Start to fetch params', progress: 0, timeElapsed: 0 }).fraction).toBeUndefined();
  expect(describeProgress({ text: 'Loading model from cache[1/10]: 60MB loaded.', progress: .25, timeElapsed: 1 })).toEqual({ stage: 'Loading cached model files', detail: '60 MB loaded', fraction: .25 });
  expect(describeProgress({ text: 'Loading GPU shader modules[2/8]:', progress: .25, timeElapsed: 2 }).stage).toBe('Preparing your GPU');
});
