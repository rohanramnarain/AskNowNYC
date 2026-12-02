import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { LegalCatalog } from '../src/search/catalog';
import { embedText } from '../src/search/embedding';
import { assessEvidence } from '../src/search/evidence';
import { LegalSearch, searchLanguage, type RankedPassage } from '../src/search/retrieval';
import type { CatalogRecord, CorpusManifest, Passage } from '../src/search/types';

type Prompt = { id: string; q: string; book?: string; title?: string; citation?: string; clause?: string; reply: string };

const fixture = new URL('../evaluation/new-questions.json', import.meta.url);
const manifestUrl = new URL('../public/data/manifest.json', import.meta.url);
const manifest: CorpusManifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
if (!manifest.catalog) throw new Error('Run ingestion to generate a citation catalog.');
env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? fileURLToPath(new URL('../.cache/minilm/', import.meta.url));
const [questionsFile, passagesFile, vectors, catalogFile] = await Promise.all([
  readFile(fixture, 'utf8'), readFile(new URL(manifest.passages, manifestUrl), 'utf8'),
  readFile(new URL(manifest.embeddings, manifestUrl)), readFile(new URL(manifest.catalog, manifestUrl), 'utf8'),
]);
const questions: Prompt[] = JSON.parse(questionsFile);
const passages: Passage[] = JSON.parse(passagesFile);
const byId = new Map(passages.map(passage => [passage.id, passage]));
const records: CatalogRecord[] = JSON.parse(catalogFile);
if (passages.length !== manifest.passageCount || records.length !== manifest.catalogCount || vectors.length !== 384 * passages.length) throw new Error('Index assets do not match the manifest.');
const search = new LegalSearch(passages);
const catalog = new LegalCatalog(records);
const embeddings = new Int8Array(vectors.buffer, vectors.byteOffset, vectors.byteLength);
const fixtureSha = createHash('sha256').update(questionsFile).digest('hex');

function matches(passage: Pick<Passage, 'corpusId' | 'titleNumber' | 'citation'>, question: Prompt) {
  return passage.corpusId === question.book && (!question.title || passage.titleNumber === question.title)
    && (question.reply === 'location' ? passage.citation.startsWith(question.citation!) : passage.citation === question.citation);
}

const localFixtures = [];
const measured = [];
for (const question of questions) {
  const { id, q, reply } = question;
  if (reply === 'catalog') {
    const targets = new Set(records.filter(([book, , citation, , title]) => matches({ corpusId: book, citation, titleNumber: title }, question)).map(([book, id]) => `${book}:${id}`));
    if (!targets.size) throw new Error(`Unknown catalog target for ${id}.`);
    const correct = !search.citation(q)?.length && catalog.exact(q).some(result => targets.has(result.id));
    measured.push({ id, expected: reply, route: correct ? 'catalog' : 'miss', correct });
    continue;
  }

  if (question.citation && !passages.some(passage => matches(passage, question))) throw new Error(`The expected source for ${id} is not indexed.`);
  const keyword = search.keyword(q, 10);
  const hybrid = search.hybrid(q, await embedText(searchLanguage(q)), embeddings, 10);
  const { related, plan, canAnswer } = assessEvidence(q, hybrid, passages);
  const hits = [...hybrid.map(hit => hit.passage), ...related];
  const rank = (items: readonly RankedPassage[]) => items.findIndex(hit => matches(hit.passage, question)) + 1 || null;
  const direct = plan?.kind === 'direct' && plan.answer.status === 'answered' ? plan.answer.claims : undefined;
  const route = !canAnswer ? 'sources' : direct ? (direct[0].kind === 'rule' ? 'rule' : 'location') : 'local-ai';
  const proof = direct?.some(claim => {
    const passage = byId.get(claim.sourceId);
    return passage && hits.includes(passage) && matches(passage, question) && passage.text.includes(claim.quote)
      && (!question.clause || passage.subdivision === question.clause);
  });
  const found = question.citation ? { keyword: rank(keyword), hybrid: rank(hybrid) } : undefined;
  // The original fixture expected AI for these answers. A verified summary now serves the same request.
  const expectedRoute = reply === route || (reply === 'local-ai' && route === 'rule');
  const correct = reply === 'abstain' ? !canAnswer : expectedRoute && (direct ? Boolean(proof) : Boolean(found?.hybrid));
  measured.push({ id, expected: reply, route, correct, found });
  localFixtures.push({ id, q, passes: canAnswer, hits });
}

const ranked = measured.flatMap(item => item.found ? [item.found] : []);
const hitsAt = (strategy: 'keyword' | 'hybrid', k: number) => ranked.filter(row => row[strategy] !== null && row[strategy]! <= k).length;
console.log(`Index ${manifest.version}, ${manifest.sectionCount} detailed sections, ${manifest.catalogCount} catalog records.`);
console.log(`${questions.length} frozen prompts: ${fixtureSha}`);
for (const strategy of ['keyword', 'hybrid'] as const) console.log(`${strategy} top 5: ${hitsAt(strategy, 5)}/${ranked.length}. Top 10: ${hitsAt(strategy, 10)}/${ranked.length}.`);
for (const row of measured) console.log(`${row.id}\t${row.expected}\t${row.route}\t${row.found?.keyword ?? '—'}\t${row.found?.hybrid ?? '—'}\t${row.correct ? 'pass' : 'miss'}`);
console.log('Route and citation checks only. Score generated text separately against the cited clauses.');

const fixturesPath = process.argv.find(arg => arg.startsWith('--fixtures='))?.slice('--fixtures='.length);
if (fixturesPath) await writeFile(fixturesPath, JSON.stringify(localFixtures));
