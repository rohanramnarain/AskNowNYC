import { openPublicCache } from './public-cache';
import { LegalSearch, searchLanguage, type RankedPassage } from './retrieval';
import { LegalCatalog } from './catalog';
import { parseCitationLookup } from './citations';
import { assessVerifiedEvidence } from './evidence';
import type { AnswerDisposition, CatalogRecord, CorpusManifest, Passage, SearchEvent, SearchRequest } from './types';
import { usesBundledSnapshots } from '../platform';

const scope = self as DedicatedWorkerGlobalScope;
const base = new URL(`${import.meta.env.BASE_URL}data/`, scope.location.href);
const bundled = usesBundledSnapshots();
const cacheName = 'asknownyc-corpus';
const limit = 10;

let manifestRequest: Promise<CorpusManifest> | undefined;
let searchRequest: Promise<LegalSearch> | undefined;
let corpusPassages: Passage[] = [];
let vectorRequest: Promise<Int8Array> | undefined;
let catalogRequest: Promise<LegalCatalog> | undefined;
let latestSearch = 0;
let semanticQueue = Promise.resolve();

async function loadAsset(name: string, options: { revalidate?: boolean; expectedBytes?: number } = {}): Promise<Response> {
  const { revalidate, expectedBytes } = options;
  const url = new URL(name, base);
  if (url.protocol !== base.protocol || url.host !== base.host || !url.pathname.startsWith(base.pathname)) {
    throw new Error('Invalid corpus asset path.');
  }
  const cache = bundled ? undefined : await openPublicCache(cacheName);
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached && (!revalidate || scope.navigator.onLine === false)) return cached;
  if (!bundled && scope.navigator.onLine === false) throw new Error('This part of the legal index is unavailable offline.');
  try {
    const response = await fetch(url, { cache: revalidate ? 'no-cache' : 'default' });
    const looksLikeHTML = response.headers.get('Content-Type')?.includes('text/html');
    // Hosting can label compressed files with an unknown extension as HTML.
    // Verify their decoded byte count before caching, including after an SPA rewrite.
    if (!response.ok || (looksLikeHTML && (!expectedBytes || (await response.clone().arrayBuffer()).byteLength !== expectedBytes))) {
      throw new Error(`Corpus request failed (${response.status}).`);
    }
    await cache?.put(url, response.clone()).catch(() => undefined);
    return response;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

function getManifest() {
  manifestRequest ??= loadAsset('manifest.json', { revalidate: true }).then((response) => response.json() as Promise<CorpusManifest>).catch((error) => {
    manifestRequest = undefined;
    throw error;
  });
  return manifestRequest;
}

function post(event: SearchEvent) {
  scope.postMessage(event);
}

function getCatalog(manifest: CorpusManifest) {
  if (!manifest.catalog) return Promise.resolve(undefined);
  catalogRequest ??= loadAsset(manifest.catalog).then(async response => {
    const records: CatalogRecord[] = await response.json();
    if (!Array.isArray(records) || records.length !== manifest.catalogCount) throw new Error('Invalid citation catalog.');
    return new LegalCatalog(records);
  }).catch(error => { catalogRequest = undefined; throw error; });
  return catalogRequest.catch(() => undefined);
}

async function search({ id, query, saveData = false, keywordOnly, followUpSourceIds }: Extract<SearchRequest, { type: 'search' }>) {
  try {
    const manifest = await getManifest();
    const lookup = parseCitationLookup(query);
    const citationCatalog = lookup ? getCatalog(manifest) : undefined;
    searchRequest ??= loadAsset(manifest.passages).then(async (response) => {
      const passages: Passage[] = await response.json();
      if (passages.length !== manifest.passageCount) throw new Error('Corpus manifest does not match the passages.');
      corpusPassages = passages;
      return new LegalSearch(passages);
    }).catch((error) => {
      searchRequest = undefined;
      throw error;
    });
    const index = await searchRequest;
    if (id !== latestSearch) return;
    post({ type: 'metadata', metadata: manifest });
    const exact = index.citation(query);
    if (exact && !lookup) {
      await publish(exact.slice(0, limit), 'exact', undefined, saveData);
      return;
    }
    if (exact) {
      const hits = exact.slice(0, limit);
      const shown = new Set(hits.map(({ passage }) => `${passage.corpusId}:${passage.sourceId}`));
      const catalog = await (citationCatalog ?? (hits.length ? undefined : getCatalog(manifest)));
      const references = catalog?.exact(query, shown);
      const subdivision = lookup?.subdivision;
      const ambiguous = shown.size + (references?.length ?? 0) > 1;
      const notice = ambiguous ? 'Several laws use this citation. Choose the book or Rules title below.'
        : subdivision && hits.length && !hits.some(({ passage }) => passage.subdivision?.toLowerCase().startsWith(subdivision))
          ? 'This snapshot has no separate passage for that subdivision. Open the publisher’s text to read the complete section.' : undefined;
      if (id === latestSearch) post({ type: 'results', id, hits, done: true, mode: 'exact', evidence: hits.length > 0, references, canAnswer: false, notice });
      return;
    }
    const keyword = index.keyword(query, limit);
    if (saveData || keywordOnly || (bundled && scope.navigator.onLine === false)) {
      await publish(keyword, 'keyword', saveData ? 'Data Saver is on. Using keyword search and available rule summaries.' : undefined, saveData);
      return;
    }
    post({ type: 'results', id, hits: keyword, done: false, mode: 'keyword', evidence: false });

    async function refine() {
      if (id !== latestSearch) return;
      try {
        const expectedBytes = manifest.passageCount * 384;
        vectorRequest ??= loadAsset(manifest.embeddings, { expectedBytes }).then(async (response) => {
          const bytes = await response.arrayBuffer();
          if (bytes.byteLength !== expectedBytes) throw new Error('Invalid vector index length.');
          return new Int8Array(bytes);
        }).catch((error) => {
          vectorRequest = undefined;
          throw error;
        });
        const [embeddings, { embedText }] = await Promise.all([vectorRequest, import('./embed-browser')]);
        if (id !== latestSearch) return;
        const vector = await embedText(searchLanguage(query));
        if (id !== latestSearch) return;
        const hits = index.hybrid(query, vector, embeddings, limit);
        await publish(hits, 'hybrid');
      } catch {
        if (id === latestSearch) await publish(keyword, 'keyword', 'Semantic search is unavailable. Keyword matches are shown.');
      }
    }

    async function publish(hits: RankedPassage[], mode: 'hybrid' | 'keyword' | 'exact', notice?: string, dataSaver = false) {
      const ranked = hits.map(hit => hit.passage);
      const assessment = assessVerifiedEvidence(query, hits, corpusPassages, followUpSourceIds);
      const { evidence, related, plan } = assessment;
      const explicitAbstention = plan?.kind === 'abstain';
      const citationOnly = explicitAbstention && plan.allowCitationLink;
      const eligible = assessment.canAnswer && (!dataSaver || plan?.kind === 'direct');
      const catalog = mode === 'exact' || citationOnly || (!eligible && !explicitAbstention) ? await getCatalog(manifest) : undefined;
      const shown = new Set(ranked.map(passage => `${passage.corpusId}:${passage.sourceId}`));
      const references = mode === 'exact' || citationOnly ? catalog?.exact(query, explicitAbstention ? undefined : shown) : catalog?.titles(query, ranked);
      const clarify = mode === 'exact' && !explicitAbstention && references?.length
        ? { kind: 'clarify' as const, question: 'More than one law uses this citation. Which book or Rules title did you mean?' }
        : plan?.kind === 'clarify' && evidence ? { kind: 'clarify' as const, question: plan.question } : undefined;
      const canAnswer = eligible && !clarify;
      const disposition: AnswerDisposition = clarify ?? { kind: canAnswer ? 'answer' : evidence ? 'partial' : 'insufficient' };
      if (id === latestSearch) post({ type: 'results', id, hits: explicitAbstention ? [] : hits, done: true, mode: citationOnly ? 'exact' : mode,
        evidence, related: explicitAbstention ? [] : related, references, canAnswer, notice, disposition });
    }

    semanticQueue = semanticQueue.then(refine);
  } catch {
    if (id === latestSearch) post({ type: 'error', id, message: 'The legal index could not load. Check your connection and try again.' });
  }
}

scope.onmessage = ({ data }: MessageEvent<SearchRequest>) => {
  if (data.type === 'metadata') {
    void getManifest().then((metadata) => post({ type: 'metadata', metadata })).catch(() => post({ type: 'metadata-error' }));
  } else {
    latestSearch = data.id;
    void search(data);
  }
};
