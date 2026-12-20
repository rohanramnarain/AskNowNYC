import type { RankedPassage } from './retrieval';

export interface Passage {
  id: string;
  sourceId: string;
  corpusId?: string;
  corpus: string;
  title: string;
  citation: string;
  text: string;
  sourceUrl: string;
  versionDate: string;
  subdivision?: string;
  titleNumber?: string;
  chapter?: { citation: string; title: string; sourceUrl: string };
  references?: string[];
}

export type CatalogRecord = [book: 'charter' | 'admin_code' | 'rules', sourceId: string, citation: string, title: string, titleNumber: string];
export interface CatalogReference { id: string; citation: string; title: string; sourceUrl: string }

interface CorpusBookCoverage {
  id: string;
  name: string;
  selectedSections: number;
  currentThrough: string;
  indexedAt: string;
  eligibleSections?: number;
  excludedSections?: number;
  catalogRecords?: number;
  catalogOnlyRecords?: number;
  passageCount?: number;
  sectionCount?: number;
  sha256?: string;
  structureSha256?: string;
}

export interface CorpusMetadata {
  version: string;
  versionDate: string;
  sectionCount: number;
  passageCount: number;
  catalogCount?: number;
  corpora: CorpusBookCoverage[];
}

export interface CorpusManifest extends CorpusMetadata {
  passages: string;
  embeddings: string;
  catalog?: string;
  sectionTextSha256: string;
  assetSha256?: Record<string, string>;
  upstream: { repository: string; revision: string };
}

export type SearchRequest = { type: 'metadata' } | {
  type: 'search'; id: number; query: string; saveData?: boolean; keywordOnly?: boolean; followUpSourceIds?: string[];
};
export type AnswerDisposition = { kind: 'answer' | 'partial' | 'insufficient' } | { kind: 'clarify'; question: string };
export type SearchEvent =
  | { type: 'metadata'; metadata: CorpusMetadata }
  | { type: 'metadata-error' }
  | { type: 'error'; id: number; message: string }
  | { type: 'results'; id: number; hits: RankedPassage[]; done: boolean; mode: 'exact' | 'keyword' | 'hybrid'; evidence: boolean; related?: Passage[]; references?: CatalogReference[]; canAnswer?: boolean; notice?: string; disposition?: AnswerDisposition };
