import type { RankedPassage } from './retrieval';

export interface Passage {
  id: string;
  sourceId: string;
  corpus: string;
  title: string;
  citation: string;
  text: string;
  sourceUrl: string;
  versionDate: string;
  subdivision?: string;
  titleNumber?: string;
  chapter?: { citation: string; title: string; sourceUrl: string };
}

export interface CorpusMetadata {
  version: string;
  versionDate: string;
  sectionCount: number;
  passageCount: number;
  corpora: { id: string; name: string; selectedSections: number; currentThrough: string; indexedAt: string }[];
}

export interface CorpusManifest extends CorpusMetadata {
  passages: string;
  embeddings: string;
  sectionTextSha256: string;
  upstream: { repository: string; revision: string };
}

export type SearchRequest = { type: 'metadata' } | { type: 'search'; id: number; query: string };
export type SearchEvent =
  | { type: 'metadata'; metadata: CorpusMetadata }
  | { type: 'metadata-error' }
  | { type: 'error'; id: number; message: string }
  | { type: 'results'; id: number; hits: RankedPassage[]; done: boolean; mode: 'exact' | 'keyword' | 'hybrid'; evidence: boolean; related?: Passage[]; notice?: string };
