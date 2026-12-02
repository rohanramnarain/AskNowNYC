import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Corpus, Section } from '../evaluation/upstream/betanyc/corpus';
import type { CorpusManifest, Passage } from '../src/search/types';

export const betanycCommit = 'c12ccc8ff95eb4cb225b0884fe95896c60ae90e4';
export const rankerSha256 = 'b16e4de6888e49dea14af9cbbf94d27401508aa0e635cf4dee87e13caa911d13';
const corpusNames: Corpus[] = ['charter', 'admin_code', 'rules'];
export type IndexedPassage = Passage & { corpusId: Corpus };

export async function runBetaNYCSearch(
  passages: IndexedPassage[],
  manifest: CorpusManifest,
  questions: { id: string; q: string }[],
  limit: number,
): Promise<Map<string, Section[]>> {
  const source = await readFile(new URL('../evaluation/upstream/betanyc/corpus.ts', import.meta.url));
  if (manifest.upstream.revision !== betanycCommit || createHash('sha256').update(source).digest('hex') !== rankerSha256) {
    throw new Error('The corpus and the vendored BetaNYC keyword search must match the pinned revision.');
  }

  const books = { charter: new Map<string, Section>(), admin_code: new Map<string, Section>(), rules: new Map<string, Section>() };
  for (const passage of passages) {
    const book = books[passage.corpusId];
    const section = book.get(passage.sourceId);
    if (section) {
      section.text += ' ' + passage.text;
    } else {
      book.set(passage.sourceId, {
        corpus: passage.corpusId, id: passage.sourceId, citation: passage.citation,
        heading: passage.title, text: passage.text, titleNumber: passage.titleNumber,
      });
    }
  }

  const digest = createHash('sha256');
  for (const corpus of corpusNames) {
    const { selectedSections } = manifest.corpora.find(book => book.id === corpus)!;
    if (books[corpus].size !== selectedSections) throw new Error(`Section count mismatch in ${corpus}.`);
    for (const { id, citation, heading, text } of books[corpus].values()) {
      digest.update(JSON.stringify([corpus, id, citation, heading, text]) + '\n');
    }
  }
  if (digest.digest('hex') !== manifest.sectionTextSha256) {
    throw new Error('The comparison index differs from the original selected BetaNYC sections. Rebuild with npm run ingest.');
  }

  const directory = await mkdtemp(join(tmpdir(), 'asknownyc-keyword-'));
  const previous = process.env.NYC_LAWS_INDEX_DIR;
  try {
    const versions = Object.fromEntries(manifest.corpora.map(({ id, selectedSections, currentThrough, indexedAt }) => [
      id, { sectionCount: selectedSections, currentThrough, indexedAt },
    ]));
    await writeFile(join(directory, 'versions.json'), JSON.stringify(versions));
    await Promise.all(corpusNames.map(corpus => writeFile(join(directory, `${corpus}.json`), JSON.stringify([...books[corpus].values()]))));
    // Upstream resolves its index directory at module startup and lazily opens each book.
    process.env.NYC_LAWS_INDEX_DIR = directory;
    const { searchWithFallback } = await import('../evaluation/upstream/betanyc/corpus');
    return new Map(questions.map(({ id, q }) => [id, searchWithFallback(q, 'all', limit).results]));
  } finally {
    if (previous === undefined) delete process.env.NYC_LAWS_INDEX_DIR;
    else process.env.NYC_LAWS_INDEX_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
}
