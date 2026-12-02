import { LegalSearch, searchLanguage, type RankedPassage } from './retrieval';
import { LegalCatalog } from './catalog';
import { assessEvidence } from './evidence';
import type { CatalogRecord, CorpusManifest, Passage, SearchEvent, SearchRequest } from './types';

const scope = self as DedicatedWorkerGlobalScope;
const base = new URL(`${import.meta.env.BASE_URL}data/`, scope.location.origin);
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
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) throw new Error('Invalid corpus asset path.');
  const cache = await globalThis.caches?.open(cacheName).catch(() => undefined);
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached && !revalidate) return cached;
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

async function search(id: number, query: string) {
  try {
    const manifest = await getManifest();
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
    if (exact) {
      const references = exact.length ? undefined : (await getCatalog(manifest))?.exact(query);
      if (id === latestSearch) post({ type: 'results', id, hits: exact.slice(0, limit), done: true, mode: 'exact', evidence: exact.length > 0, references, canAnswer: false });
      return;
    }
    const keyword = index.keyword(query, limit);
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

    async function publish(hits: RankedPassage[], mode: 'hybrid' | 'keyword', notice?: string) {
      const ranked = hits.map(hit => hit.passage);
      const { evidence, related, canAnswer } = assessEvidence(query, hits, corpusPassages);
      const references = canAnswer ? undefined : (await getCatalog(manifest))?.titles(query, ranked);
      if (id === latestSearch) post({ type: 'results', id, hits, done: true, mode, evidence, related, references, canAnswer, notice });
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
    void search(data.id, data.query);
  }
};
