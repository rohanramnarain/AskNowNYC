import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { assessVerifiedEvidence } from '../src/search/evidence';
import { embedText } from '../src/search/embedding';
import { lawResult, type ConditionContinuation, type LawOutcome } from '../src/search/law-result';
import { passageCitationSubdivision } from '../src/search/passage-citation';
import { LegalSearch, searchLanguage } from '../src/search/retrieval';
import type { CorpusManifest, Passage } from '../src/search/types';

type Case = { id: string; split: 'development' | 'holdout'; question: string; kind: 'answer' | 'clarify' | 'withhold';
  targets?: string[]; facts?: string[]; detail?: string; after?: string[] };
const suiteName = process.argv.includes('--city-rules') ? 'city-rules' : 'tenant-rights';
const caseFile = await readFile(new URL(`../evaluation/${suiteName}-blind-2026-12-12.json`, import.meta.url));
const cases: Case[] = JSON.parse(caseFile.toString()).cases;
const split = process.argv.find(arg => arg.startsWith('--split='))?.slice('--split='.length) ?? 'all';
if (!['all', 'development', 'holdout'].includes(split)) throw new Error(`Invalid split ${split}`);
const data = new URL('../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(await readFile(new URL('manifest.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(await readFile(new URL(manifest.passages, data), 'utf8'));
const vectors = new Int8Array(await readFile(new URL(manifest.embeddings, data)));
const index = new LegalSearch(passages);
const byId = new Map(passages.map(passage => [passage.id, passage]));
env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? fileURLToPath(new URL('../.cache/minilm/', import.meta.url));
env.allowLocalModels = true;
env.allowRemoteModels = false;

function sourceLabel(id: string, quote: string) {
  const passage = byId.get(id);
  if (!passage || !quote.trim() || !passage.text.includes(quote)) throw new Error(`Unverified evidence ${id}`);
  const book = passage.corpusId === 'admin_code' ? '' : passage.corpusId === 'rules' ? `${passage.titleNumber}:` : `${passage.corpusId}:`;
  return book + passage.citation.replace(/^§\s*/, '') + (passageCitationSubdivision(passage, quote) ?? '');
}

async function run(question: string, mode: 'keyword' | 'hybrid', continuation?: ConditionContinuation): Promise<LawOutcome> {
  const hits = mode === 'keyword' ? index.keyword(question, 10) : index.hybrid(question, await embedText(searchLanguage(question)), vectors, 10);
  const { related } = assessVerifiedEvidence(question, hits, passages, continuation ? continuation.bound?.sourceIds ?? [continuation.option.sourceId] : []);
  return lawResult({ id: 1, question, lookup: false, hits, related, phase: 'done', mode, continuation });
}

function inspect(outcome: LawOutcome) {
  if ('claims' in outcome) return {
    kind: outcome.kind, text: outcome.claims.map(claim => claim.text).join(' '),
    citations: outcome.claims.map(claim => sourceLabel(claim.sourceId, claim.quote)),
  };
  return {
    kind: outcome.kind, text: outcome.kind === 'clarify' ? outcome.question : '',
    citations: outcome.kind === 'clarify' && outcome.condition ? [sourceLabel(outcome.condition.sourceId, outcome.condition.quote)] : [],
  };
}

function covers(reply: ReturnType<typeof inspect>, expected: Case, facts = expected.facts) {
  const targets = expected.targets ?? [];
  const matches = (citation: string, target: string) => citation === target || citation.startsWith(`${target}(`);
  return (facts ?? []).every(fact => reply.text.toLowerCase().includes(fact.toLowerCase()))
    && targets.every(target => reply.citations.some(citation => matches(citation, target)))
    && reply.citations.every(citation => targets.some(target => matches(citation, target)));
}

let missed = 0;
for (const mode of ['keyword', 'hybrid'] as const) {
  const rows = [];
  for (const item of cases.filter(candidate => split === 'all' || candidate.split === split)) {
    const outcome = await run(item.question, mode);
    const reply = inspect(outcome);
    const after = item.detail && outcome.kind === 'clarify' && outcome.condition
      ? inspect(await run(`${item.question}\n${item.detail}`, mode,
        { question: item.question, detail: item.detail, option: outcome.condition, bound: outcome.bound })) : undefined;
    const pass = item.kind === 'withhold' ? ['unsupported', 'sources'].includes(outcome.kind)
      : outcome.kind === item.kind && covers(reply, item) && (!item.after || Boolean(after?.kind === 'answer' && covers(after, item, item.after)));
    rows.push({ id: item.id, split: item.split, expected: item.kind, pass, ...reply, ...(after && { after }) });
  }
  missed += rows.filter(row => !row.pass).length;
  console.log(JSON.stringify({ mode, corpus: manifest.version, fixtureSha256: createHash('sha256').update(caseFile).digest('hex'), rows }));
}
if (process.argv.includes('--assert') && missed) process.exitCode = 1;
