import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { env } from '@huggingface/transformers';
import { isCitationLookup } from '../src/search/citations';
import type { GroundedClaim } from '../src/ai/grounding';
import { LegalCatalog } from '../src/search/catalog';
import { parseCitationLookup } from '../src/search/citations';
import { embedText, embeddingDimension, embeddingModel, embeddingRevision } from '../src/search/embedding';
import { assessEvidence } from '../src/search/evidence';
import { LegalSearch, searchLanguage } from '../src/search/retrieval';
import type { CatalogRecord, CorpusManifest, Passage } from '../src/search/types';
import { searchImplementationSha256 } from './search-fingerprint';
import { answerMetrics, latency, rankEvidence, retrievalMetrics, sectionKey, type AnswerReview, type PilotCase } from './pilot-metrics';

type PilotRow = {
  id: string;
  family: string;
  topic: string;
  intent: PilotCase['intent'];
  coverage: 'full' | 'catalog-limited' | 'missing' | 'none';
  route: 'location' | 'rule' | 'local-ai' | 'citation' | 'clarify' | 'partial' | 'sources';
  exactMatch: boolean | null;
  abstention: boolean | null;
  clarification: boolean | null;
  followUp?: string;
  evidenceSha256: string;
  reply: { status: string; claims: GroundedClaim[] };
  replySha256: string;
  supportedCitations: number;
  targetSources: { section: string; citation: string | undefined; sourceUrl?: string; date?: string }[];
  exactLookup: ReturnType<typeof rankEvidence>;
  keyword: ReturnType<typeof rankEvidence>;
  vector: ReturnType<typeof rankEvidence>;
  hybrid: ReturnType<typeof rankEvidence>;
  lexicalShortlist: ReturnType<typeof rankEvidence>;
  hybridPlusRelated: ReturnType<typeof rankEvidence>;
  misses: {
    targetIndex: number;
    section: string;
    kind: 'missing-section' | 'missing-excerpt' | 'section-outside-top-10' | 'excerpt-outside-top-10';
    foundInContext: boolean;
  }[];
  timing: {
    keywordMs: number;
    hybridMs: number;
    embedMs: number;
    hybridRankMs: number;
    vectorRankMs: number;
    lexicalShortlistRankMs: number;
    rankedSearch: boolean;
    modelMs?: number;
  };
};

const dataset = new URL('../evaluation/pilot/', import.meta.url);
const splitFiles = ['development-housing.json', 'development-civic.json', 'confirmation.json'];
const baselineIndex = '2fcdf6ca58660e54';
const cap = 10;
const option = (name: string) => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const sha = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
const payloadHash = (input: unknown) => sha(JSON.stringify(input));

const split = option('split') ?? 'development';
if (!['development', 'confirmation', 'all'].includes(split)) throw new Error('Use --split=development, confirmation or all.');
const dataDir = process.env.ASKNOWNYC_DATA_DIR;
const manifestUrl = dataDir ? pathToFileURL(resolve(dataDir, 'manifest.json')) : new URL('../public/data/manifest.json', import.meta.url);
const manifestFile = await readFile(manifestUrl, 'utf8');
const manifest: CorpusManifest = JSON.parse(manifestFile);
if (!manifest.catalog) throw new Error('The corpus manifest must include a citation catalog.');
const [passagesFile, vectors, catalogFile] = await Promise.all([
  readFile(new URL(manifest.passages, manifestUrl), 'utf8'),
  readFile(new URL(manifest.embeddings, manifestUrl)),
  readFile(new URL(manifest.catalog, manifestUrl), 'utf8'),
]);
const passages: Passage[] = JSON.parse(passagesFile);
const records: CatalogRecord[] = JSON.parse(catalogFile);
if (passages.length !== manifest.passageCount || records.length !== manifest.catalogCount
  || vectors.length !== embeddingDimension * passages.length) throw new Error('Index assets do not match the manifest.');

const bySection = new Map<string, Passage[]>();
for (const passage of passages) {
  const key = sectionKey(passage);
  const pool = bySection.get(key) ?? [];
  pool.push(passage);
  bySection.set(key, pool);
}
const catalogKeys = new Set(records.map(([book, id]) => `${book}:${id}`));
const catalogCitations = new Map(records.map(([book, id, citation]) => [`${book}:${id}`, citation]));
const corpusEvidence = (key: string, excerpt: string) => bySection.get(key)?.some(passage => passage.text.includes(excerpt)) ?? false;
const priorPrompts = new Set<string>();
const seenQuestions = new Set<string>();
const seenIds = new Set<string>();
const devSections = new Set<string>();
const devFamilies = new Set<string>();
const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const citationKey = (value: string) => value.replace(/^§\s*/, '').trim().toLowerCase();

const files = await Promise.all(splitFiles.map(name => readFile(new URL(name, dataset), 'utf8')));
type PreviousTarget = { book: string; citation: string; title?: string; prefix?: boolean };
const previousCases: { q: string; book?: string; citation?: string; title?: string; reply: string }[] =
  JSON.parse(await readFile(new URL('../evaluation/new-questions.json', import.meta.url), 'utf8'));
const previousTargets: PreviousTarget[] = previousCases.flatMap(({ book, citation, title, reply }) =>
  book && citation ? [{ book, citation, title, prefix: reply === 'location' }] : []);
for (const { q } of previousCases) priorPrompts.add(normalize(q));
const publicRun: { questions: { question: string; targets: { corpus: string; citation: string; prefix?: boolean }[] }[] } =
  JSON.parse(await readFile(new URL('../public/data/search-performance.json', import.meta.url), 'utf8'));
for (const { question, targets } of publicRun.questions) {
  priorPrompts.add(normalize(question));
  previousTargets.push(...targets.map(({ corpus, ...target }) => ({ ...target, book: corpus })));
}
const knownSections = new Set(records.filter(([book, , citation, , title]) =>
  previousTargets.some(target => book === target.book && (!target.title || target.title === title)
    && (target.prefix ? citationKey(citation).startsWith(citationKey(target.citation)) : citationKey(citation) === citationKey(target.citation))))
  .map(([book, id]) => `${book}:${id}`));

const groups = files.map((content, index) => {
  const cases: PilotCase[] = JSON.parse(content);
  if (cases.length !== [30, 30, 40][index]) throw new Error(`Unexpected number of cases in ${splitFiles[index]}.`);
  const development = index !== 2;
  for (const [offset, item] of cases.entries()) {
    const fail = (reason: string): never => { throw new Error(`${splitFiles[index]} ${item.id}: ${reason}`); };
    const expectedId = (development ? 'D' : 'H') + String(offset + 1 + (index === 1 ? 30 : 0)).padStart(2, '0');
    if (item.id !== expectedId || seenIds.has(item.id)) fail(`Expected unique ID ${expectedId}.`);
    if (typeof item.q !== 'string' || !item.q.trim() || item.q.length > 500 || seenQuestions.has(normalize(item.q))) fail('Nonempty unique question required.');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.family) || !item.topic?.trim()) fail('Expected a legal family slug and topic.');
    if (!['answer', 'citation', 'clarify', 'abstain'].includes(item.intent)) fail('Invalid intent.');
    if (!development && (item.known || devFamilies.has(item.family) || priorPrompts.has(normalize(item.q)))) fail('Confirmation case is already known or shares a development family.');
    if (!Array.isArray(item.targets) || ((item.intent === 'answer' || item.intent === 'citation') && !item.targets.length)) fail('Missing required authority.');
    if (!development && item.targets.some(target => devSections.has(target.section) || knownSections.has(target.section))) {
      fail('Confirmation case shares a development or previously evaluated authority.');
    }
    for (const descriptions of [item.facts, item.exceptions, item.tags]) {
      if (!Array.isArray(descriptions) || descriptions.some(value => typeof value !== 'string' || !value.trim())) fail('Expected nonempty text entries.');
    }
    if (!item.facts.length) fail('Expected at least one scoring criterion.');
    const targets = new Set<string>();
    for (const { section, excerpt } of item.targets) {
      const key = JSON.stringify([section, excerpt]);
      if (!/^(?:admin_code|charter|rules):[\w.-]+$/.test(section) || targets.has(key)
        || (item.intent === 'answer' && !excerpt?.trim())) fail('Expected a unique, book-qualified evidence target.');
      if (manifest.version === baselineIndex && ((!bySection.has(section) && !catalogKeys.has(section)) || (excerpt && !corpusEvidence(section, excerpt)))) {
        fail(`Authority or verbatim excerpt is absent in the pinned corpus: ${section}.`);
      }
      targets.add(key);
      if (development) devSections.add(section);
    }
    seenQuestions.add(normalize(item.q));
    seenIds.add(item.id);
    if (development) devFamilies.add(item.family);
  }
  return cases;
});

const caseCounts = { development: groups[0].length + groups[1].length, confirmation: groups[2].length };
if (process.argv.includes('--validate-only')) {
  console.log(JSON.stringify({ corpus: manifest.version, ...caseCounts, valid: true }, null, 2));
} else {
  // Load the pinned model from the local filesystem cache and hard-disable remote assets.
  env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? fileURLToPath(new URL('../.cache/minilm/', import.meta.url));
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  await run();
}

async function run() {
  const search = new LegalSearch(passages);
  const catalog = new LegalCatalog(records);
  const embeddings = new Int8Array(vectors.buffer, vectors.byteOffset, vectors.byteLength);
  const queries = split === 'all' ? groups.flat() : split === 'confirmation' ? groups[2] : [...groups[0], ...groups[1]];
  const replyPath = option('replies');
  type SuppliedReply = { id: string; evidenceSha256: string; status: 'answered' | 'insufficient' | 'invalid' | 'error'; claims?: GroundedClaim[]; milliseconds?: number };
  const supplied: SuppliedReply[] = replyPath ? JSON.parse(await readFile(replyPath, 'utf8')) : [];
  const replyById = new Map(supplied.map(reply => [reply.id, reply]));
  if (replyById.size !== supplied.length) throw new Error('Duplicate model reply IDs.');
  const rows: PilotRow[] = [];
  const modelCases = [];
  const searchStarted = performance.now();
  for (const item of queries) {
    const { id, q, intent, targets } = item;
    const coverage = !targets.length ? 'none' : targets.every(target => target.excerpt
      ? corpusEvidence(target.section, target.excerpt) : bySection.has(target.section)) ? 'full'
      : targets.every(target => catalogKeys.has(target.section)) ? 'catalog-limited' : 'missing';
    const started = performance.now();
    const exact = search.citation(q);
    const exactPassages = exact?.slice(0, cap);
    const keyword = exactPassages ?? search.keyword(q, cap);
    const keywordMs = performance.now() - started;
    const embedStarted = performance.now();
    const vector = exact ? undefined : await embedText(searchLanguage(q));
    const embedMs = performance.now() - embedStarted;
    const rankStarted = performance.now();
    const hybrid = vector ? search.hybrid(q, vector, embeddings, cap) : keyword;
    const hybridRankMs = performance.now() - rankStarted;
    const vectorStarted = performance.now();
    const vectorOnly = vector ? search.semantic(vector, embeddings, cap) : keyword;
    const vectorRankMs = performance.now() - vectorStarted;
    const shortlistStarted = performance.now();
    const lexicalShortlist = vector ? search.hybrid(q, vector, embeddings, cap, 'lexical') : keyword;
    const lexicalShortlistRankMs = performance.now() - shortlistStarted;
    const ranked = hybrid.map(hit => hit.passage);
    const assessed = exact ? undefined : assessEvidence(q, hybrid, passages);
    const evidence = [...ranked, ...(assessed?.related ?? [])];
    const fullTextMatches = exactPassages?.map(hit => hit.passage) ?? [];
    const shownSections = new Set(fullTextMatches.map(sectionKey));
    const references = exact && (parseCitationLookup(q) || !exact.length) ? catalog.exact(q, shownSections) : [];
    const exactLookup = rankEvidence(fullTextMatches, targets);
    const exactSectionOrder = [...shownSections, ...references.map(ref => ref.id)].slice(0, cap);
    exactLookup.sectionRanks = [...new Set(targets.map(target => target.section))].map(section =>
      exactSectionOrder.indexOf(section) + 1 || null);
    const isLookup = Boolean(exact) || isCitationLookup(q);
    const plan = assessed?.plan;
    const direct = !isLookup && assessed?.canAnswer && plan?.kind === 'direct' && plan.answer.status === 'answered'
      ? plan.answer.claims : undefined;
    const followUp = !isLookup && assessed?.evidence && plan?.kind === 'clarify' ? plan.question : undefined;
    const route = isLookup ? (keyword.length || references.length ? 'citation' : 'sources')
      : direct ? (direct[0]?.kind === 'location' ? 'location' : 'rule')
      : followUp ? 'clarify' : assessed?.canAnswer ? 'local-ai' : assessed?.evidence ? 'partial' : 'sources';
    const evidenceSha256 = payloadHash({ q, evidence });
    const suppliedReply = replyById.get(id);
    if (route === 'local-ai') modelCases.push({ id, q, passes: true, hits: evidence, evidenceSha256 });
    if (suppliedReply && (route !== 'local-ai' || suppliedReply.evidenceSha256 !== evidenceSha256
      || !['answered', 'insufficient', 'invalid', 'error'].includes(suppliedReply.status)
      || (suppliedReply.status === 'answered' && !suppliedReply.claims?.length)
      || (suppliedReply.milliseconds !== undefined && (!Number.isFinite(suppliedReply.milliseconds) || suppliedReply.milliseconds < 0)))) {
      throw new Error(`${id}: Model reply is malformed or does not match the current evidence.`);
    }
    replyById.delete(id);
    const reply = direct ? { status: 'answered', claims: direct } : suppliedReply
      ? { status: suppliedReply.status, claims: suppliedReply.status === 'answered' ? suppliedReply.claims ?? [] : [] }
      : { status: route === 'local-ai' ? 'not-run' : route, claims: [] };
    const supportedCitations = reply.claims.filter(claim => claim.quote?.trim()
      && evidence.some(passage => claim.sourceId === passage.id && passage.text.includes(claim.quote))).length;
    const citedSections = new Set([...ranked.map(sectionKey), ...references.map(ref => ref.id)]);
    const misses: PilotRow['misses'] = [];
    if (intent === 'answer') targets.forEach(({ section, excerpt }, targetIndex) => {
      const matches = (passage: Passage) => sectionKey(passage) === section && (!excerpt || passage.text.includes(excerpt));
      if (ranked.some(matches)) return;
      const kind = !bySection.has(section) ? 'missing-section' : excerpt && !corpusEvidence(section, excerpt) ? 'missing-excerpt'
        : !ranked.some(passage => sectionKey(passage) === section) ? 'section-outside-top-10' : 'excerpt-outside-top-10';
      misses.push({ targetIndex, section, kind, foundInContext: evidence.some(matches) });
    });
    rows.push({
      id, family: item.family, topic: item.topic, intent, coverage, route,
      exactMatch: intent === 'citation' ? route === 'citation' && targets.every(target => citedSections.has(target.section)) : null,
      abstention: intent === 'abstain' ? !['rule', 'location', 'citation', 'clarify'].includes(route) && reply.status !== 'answered'
        && (route !== 'local-ai' || reply.status === 'insufficient' || reply.status === 'invalid') : null,
      clarification: intent === 'clarify' ? Boolean(followUp) : null,
      followUp,
      evidenceSha256, reply, replySha256: payloadHash(reply), supportedCitations,
      targetSources: targets.map(({ section, excerpt }) => {
        const passage = bySection.get(section)?.find(item => !excerpt || item.text.includes(excerpt));
        return { section, citation: passage?.citation ?? catalogCitations.get(section), sourceUrl: passage?.sourceUrl, date: passage?.versionDate };
      }),
      exactLookup,
      keyword: rankEvidence(keyword.map(hit => hit.passage), targets),
      vector: rankEvidence(vectorOnly.map(hit => hit.passage), targets),
      hybrid: rankEvidence(ranked, targets),
      lexicalShortlist: rankEvidence(lexicalShortlist.map(hit => hit.passage), targets),
      hybridPlusRelated: rankEvidence(evidence, targets),
      misses,
      timing: { keywordMs, hybridMs: hybridRankMs + embedMs, embedMs, hybridRankMs, vectorRankMs, lexicalShortlistRankMs, rankedSearch: !exact, modelMs: suppliedReply?.milliseconds },
    });
  }
  if (replyById.size) throw new Error('Model replies include IDs outside the selected run.');

  const reviewPath = option('review');
  const review: AnswerReview[] = reviewPath ? JSON.parse(await readFile(reviewPath, 'utf8')) : [];
  const seen = new Set<string>();
  const rowsById = new Map(rows.map(row => [row.id, row]));
  const casesById = new Map(queries.map(item => [item.id, item]));
  for (const item of review) {
    const row = rowsById.get(item.id);
    const test = casesById.get(item.id);
    if (!row || !test || row.reply.status === 'not-run' || row.replySha256 !== item.replySha256
      || seen.has(item.id) || !item.reviewer?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(item.reviewedAt)
      || typeof item.dispositionCorrect !== 'boolean'
      || [[item.facts, test.facts.length], [item.exceptions, test.exceptions.length], [item.supportedClaims, row.reply.claims.length]]
        .some(([grades, count]) => !Array.isArray(grades) || grades.length !== count || grades.some(grade => typeof grade !== 'boolean'))) {
      throw new Error(`Invalid, duplicate or stale answer review for ${item.id}.`);
    }
    seen.add(item.id);
  }
  const metrics = (selected: typeof rows) => {
    const covered = selected.filter(row => row.intent === 'answer' && row.coverage === 'full');
    const ranked = selected.filter(row => row.timing.rankedSearch);
    // Exclude the first ranked query from the warm samples. It initializes the embedding pipeline.
    const cold = rows.find(row => row.timing.rankedSearch);
    const warm = ranked.filter(row => row !== cold);
    const checks = (values: (boolean | null)[]) => ({
      successes: values.filter(value => value === true).length,
      total: values.filter(value => value !== null).length,
    });
    return {
      cases: selected.length,
      inScopeAnswers: covered.length,
      knownDevelopment: selected.filter(row => casesById.get(row.id)?.known).length,
      route: Object.fromEntries(['rule', 'location', 'local-ai', 'citation', 'clarify', 'partial', 'sources'].map(route =>
        [route, selected.filter(row => row.route === route).length])),
      coveredAnswersWithoutReply: covered.filter(row => row.reply.status !== 'answered' && row.reply.status !== 'not-run').length,
      coveredAnswersPendingInference: covered.filter(row => row.reply.status === 'not-run').length,
      exact: checks(selected.map(row => row.exactMatch)),
      exactLookup: retrievalMetrics(selected.filter(row => row.intent === 'citation').map(row => row.exactLookup)),
      exactOnlyOnAnswers: retrievalMetrics(covered.map(row => row.exactLookup)),
      abstention: checks(selected.map(row => row.abstention)),
      clarification: checks(selected.map(row => row.clarification)),
      keyword: retrievalMetrics(covered.map(row => row.keyword)),
      vector: retrievalMetrics(covered.map(row => row.vector)),
      hybrid: retrievalMetrics(covered.map(row => row.hybrid)),
      lexicalShortlist: retrievalMetrics(covered.map(row => row.lexicalShortlist)),
      // Related evidence can come after slot ten. Report it as a separate context check.
      completeContext: covered.filter(row =>
        row.hybridPlusRelated.sectionRanks.every(rank => rank !== null) && row.hybridPlusRelated.excerptRanks.every(rank => rank !== null)).length,
      misses: selected.flatMap(row => row.misses.length ? [{ id: row.id, targets: row.misses }] : []),
      claimsWithVerbatimCitation: selected.reduce((total, row) => total + row.supportedCitations, 0),
      displayedClaims: selected.reduce((total, row) => total + row.reply.claims.length, 0),
      review: answerMetrics(review.filter(item => selected.some(row => row.id === item.id))),
      timing: {
        keyword: latency(warm.map(row => row.timing.keywordMs)),
        hybrid: latency(warm.map(row => row.timing.hybridMs)),
        embedding: latency(warm.map(row => row.timing.embedMs)),
        hybridRank: latency(warm.map(row => row.timing.hybridRankMs)),
        vectorRank: latency(warm.map(row => row.timing.vectorRankMs)),
        lexicalShortlistRank: latency(warm.map(row => row.timing.lexicalShortlistRankMs)),
        localInference: latency(selected.flatMap(row => row.timing.modelMs === undefined ? [] : [row.timing.modelMs])),
        firstHybridMs: cold && ranked.includes(cold) ? cold.timing.hybridMs : null,
      },
    };
  };
  const summary = {
    split,
    caseCounts,
    corpus: { version: manifest.version, date: manifest.versionDate, upstreamRevision: manifest.upstream.revision, manifestSha256: sha(manifestFile) },
    rankerSha256: searchImplementationSha256(),
    relatedEvidenceSha256: sha(await readFile(new URL('../src/search/related.ts', import.meta.url))),
    assetSha256: { passages: sha(passagesFile), embeddings: sha(vectors), catalog: sha(catalogFile) },
    suiteSha256: Object.fromEntries(splitFiles.map((name, index) => [name, sha(files[index])])),
    embedding: { model: embeddingModel, revision: embeddingRevision, network: 'disabled' },
    runtime: { node: process.version, platform: process.platform, architecture: process.arch },
    elapsedMs: performance.now() - searchStarted,
    results: Object.fromEntries(['development', 'confirmation'].flatMap(name => {
      const selected = rows.filter(row => row.id.startsWith(name === 'development' ? 'D' : 'H'));
      return selected.length ? [[name, metrics(selected)]] : [];
    })),
  };
  const summaryJson = JSON.stringify(summary, null, 2) + '\n';
  process.stdout.write(summaryJson);
  const output = option('out');
  const summaryOutput = option('summary-out');
  const fixtures = option('fixtures');
  if (output) await writeFile(output, JSON.stringify({ summary, rows }, null, 2) + '\n');
  if (summaryOutput) await writeFile(summaryOutput, summaryJson);
  if (fixtures) await writeFile(fixtures, JSON.stringify(modelCases) + '\n');
}
