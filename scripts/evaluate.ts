import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { env } from '@huggingface/transformers'
import { embedText, embeddingDimension } from '../src/search/embedding'
import { LegalSearch, searchLanguage, type RankedPassage } from '../src/search/retrieval'
import type { CorpusManifest } from '../src/search/types'
import { betanycCommit, rankerSha256, runBetaNYCSearch, type IndexedPassage } from './betanyc-baseline'
import type { Corpus } from '../evaluation/upstream/betanyc/corpus'
import { searchImplementationSha256 } from './search-fingerprint'
import { hitRate, passageQuestion, scopeNames, type Method, type MeasuredQuestion, type PerformanceReport, type QuestionScope, type SearchResultReference } from '../src/performance/report'

const QUESTIONS_URL = `https://github.com/BetaNYC/nyc-charter-laws-rules/blob/${betanycCommit}/eval/questions.json`
const QUESTIONS_PATH = new URL('../evaluation/betanyc-questions.json', import.meta.url)
const REPORT_PATH = new URL('../evaluation/RESULTS.md', import.meta.url)
const MANIFEST_PATH = process.env.ASKNOWNYC_DATA_DIR
  ? pathToFileURL(resolve(process.env.ASKNOWNYC_DATA_DIR, 'manifest.json'))
  : new URL('../public/data/manifest.json', import.meta.url)
const LIMIT = 10
const QUESTION_SET_HASH = '361313ac17b0542765e40de563c3816fb1d5ed1444379878017b15498fbd6a3b'

type CitationTarget = { corpus: Corpus; citation: string; prefix?: boolean }
type EvaluationQuestion = {
  id: string
  q: string
  steps: {
    tool: string
    args: { corpus?: Corpus; citation?: string }
    check: {
      section_in_top?: { corpus: Corpus; citation: string }
      citation_in_top?: { citation: string }
      citation_prefix_in_top?: { prefix: string }
    }
  }[]
}

type Authority = { corpus: string; citation: string }

const CORPUS_NAMES: Record<Corpus, string> = {
  charter: 'Charter',
  admin_code: 'Administrative Code',
  rules: 'Rules of the City of New York',
}

function citationKey(citation: string): string {
  return citation.normalize('NFKC').trim().replace(/^§+\s*/, '').replace(/\.$/, '').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase()
}

function findTargets(question: EvaluationQuestion): CitationTarget[] {
  const targets = new Map<string, CitationTarget>()
  for (const { tool, args, check } of question.steps) {
    let target: CitationTarget | undefined
    if (tool === 'get_section' && args.corpus && args.citation) {
      target = { corpus: args.corpus, citation: args.citation }
    } else if (check.section_in_top) {
      target = check.section_in_top
    } else if (check.citation_prefix_in_top && args.corpus) {
      target = { corpus: args.corpus, citation: check.citation_prefix_in_top.prefix, prefix: true }
    } else if (check.citation_in_top) {
      // BetaNYC documents the corpus for Q10's unqualified citation in its README.
      const corpus = args.corpus ?? (question.id === 'Q10' ? 'admin_code' : undefined)
      if (!corpus) throw new Error(`Missing corpus for ${question.id}`)
      target = { corpus, citation: check.citation_in_top.citation }
    } else if (tool !== 'get_title' && tool !== 'get_version') {
      throw new Error(`Cannot adapt BetaNYC check for ${question.id} (${tool})`)
    }
    if (target) {
      const citation = citationKey(target.citation)
      targets.set(`${target.corpus}:${citation}:${Boolean(target.prefix)}`, { ...target, citation })
    }
  }
  return [...targets.values()]
}

function matches({ corpus, citation }: Authority, target: CitationTarget): boolean {
  const key = citationKey(citation)
  const corpusLabel = corpus.toLowerCase()
  const keyCorpus = corpusLabel.includes('charter') ? 'charter'
    : corpusLabel.includes('admin') ? 'admin_code'
    : corpusLabel.includes('rules') || corpusLabel === 'rcny' ? 'rules'
    : corpusLabel
  return keyCorpus === target.corpus && (target.prefix ? key.startsWith(target.citation) : key === target.citation)
}

function retrievalRank(passages: Authority[], targets: CitationTarget[]): number | null {
  // Count a pass when every distinct upstream target has a match by the cutoff.
  const ranks = targets.map(target => passages.findIndex(passage => matches(passage, target)) + 1)
  return ranks.some(rank => rank === 0) ? null : Math.max(...ranks)
}

function scopeOf(question: EvaluationQuestion, targets: CitationTarget[], passages: IndexedPassage[]): QuestionScope {
  if (targets.length) return targets.every(target => passages.some(passage => matches(passage, target))) ? 'covered' : 'outside'
  if (question.steps.every(step => step.tool === 'get_title')) return 'chapters'
  if (question.steps.every(step => step.tool === 'get_version')) return 'version'
  throw new Error(`Unknown scope for ${question.id}`)
}

function passageRef(hit: RankedPassage): SearchResultReference {
  const passage = hit.passage as IndexedPassage
  return { corpus: passage.corpusId, sourceId: passage.sourceId, citation: passage.citation, passageId: passage.id }
}

function expectedAuthority(targets: CitationTarget[], scope: QuestionScope) {
  return targets.map(target => `${CORPUS_NAMES[target.corpus]} § ${target.citation}${target.prefix ? '…' : ''}`).join(', ')
    || (scope === 'chapters' ? 'Charter chapters 1 and 2' : 'Corpus version information')
}

function markdownCell(value: string): string {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ')
}

function renderReport(report: PerformanceReport) {
  const { questions } = report
  const covered = questions.filter(question => question.scope === 'covered')
  const all = questions.filter(passageQuestion)
  const rates = (set: MeasuredQuestion[]) => (['betanyc', 'hybrid', 'keyword'] as const).flatMap(method =>
    ([5, 10] as const).map(cutoff => {
      const { hits, total, percent } = hitRate(set, method, cutoff)
      return `${hits}/${total} (${percent})`
    })).join(' | ')
  const rank = (question: MeasuredQuestion, method: Method) => question.scope === 'covered' ? question.ranks[method] ?? 'Miss' : '—'

  return [
    '# AskNowNYC search performance', '',
    `Measured ${report.measuredOn} on corpus build \`${report.indexVersion}\`, with ${report.sectionCount} sections and ${report.passageCount.toLocaleString('en-US')} passages.`, '',
    `Both engines received the original question across all three books. BetaNYC’s unmodified MCP keyword ranker searched the selected whole sections. AskNowNYC returned its production hybrid passage rankings. A hit requires every annotated citation or citation prefix in the correct book within the first five or ten displayed results. Repeated passages occupy a result slot. AskNowNYC’s MiniSearch-only results provide an additional comparison.`, '',
    `${covered.length} of ${all.length} section-retrieval questions fall within the snapshot. The all-section-question denominator counts missing authorities as misses. Two more upstream questions test chapter and version tools. AskNowNYC expands residential heating questions with minimum-temperature terminology. The winter-heating question was known during development. These scores measure retrieval. The [separate answer evaluation](b3/README.md) covers a limited sample of questions.`, '',
    '| Questions | BetaNYC top 5 | BetaNYC top 10 | Hybrid top 5 | Hybrid top 10 | AskNowNYC keyword top 5 | AskNowNYC keyword top 10 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| In scope | ${rates(covered)} |`,
    `| All section-retrieval questions | ${rates(all)} |`, '',
    '## Per-question ranks', '',
    '| ID | Original question | Expected authority | Scope | BetaNYC keyword | AskNowNYC hybrid | AskNowNYC keyword |',
    '| --- | --- | --- | --- | ---: | ---: | ---: |',
    ...questions.map(q => `| ${q.id} | ${markdownCell(q.question)} | ${q.expected} | ${scopeNames[q.scope]} | ${rank(q, 'betanyc')} | ${rank(q, 'hybrid')} | ${rank(q, 'keyword')} |`), '',
    `[Pinned BetaNYC questions](${QUESTIONS_URL}) · [BetaNYC search code](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/${betanycCommit}/src/corpus.ts) · [Ranked source IDs and checksums](../public/data/search-performance.json)`, '',
    'Run `npm run evaluate` to repeat the comparison. Use `npm run evaluate -- --write` to update both the downloadable results and this report.', '',
  ].join('\n')
}

async function main() {
  const manifest: CorpusManifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'))
  const [passagesFile, embeddingsFile, questionsFile] = await Promise.all([
    readFile(new URL(manifest.passages, MANIFEST_PATH), 'utf8'),
    readFile(new URL(manifest.embeddings, MANIFEST_PATH)),
    readFile(QUESTIONS_PATH),
  ])
  const passages = JSON.parse(passagesFile) as IndexedPassage[]
  const questionSetSha256 = createHash('sha256').update(questionsFile).digest('hex')
  if (questionSetSha256 !== QUESTION_SET_HASH) throw new Error('The question set differs from the pinned BetaNYC evaluation.')
  if (passages.length !== manifest.passageCount || embeddingsFile.length !== passages.length * embeddingDimension) {
    throw new Error('Passage and vector counts differ from the corpus manifest. Run npm run ingest.')
  }
  const { questions } = JSON.parse(questionsFile.toString()) as { questions: EvaluationQuestion[] }
  const baseline = await runBetaNYCSearch(passages, manifest, questions.filter(q => findTargets(q).length > 0), LIMIT)
  env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? fileURLToPath(new URL('../.cache/minilm/', import.meta.url))
  const embeddings = new Int8Array(embeddingsFile.buffer, embeddingsFile.byteOffset, embeddingsFile.byteLength)
  const search = new LegalSearch(passages)
  const measured: MeasuredQuestion[] = []

  for (const question of questions) {
    const targets = findTargets(question)
    const scope = scopeOf(question, targets, passages)
    const results: MeasuredQuestion['results'] = { betanyc: [], keyword: [], hybrid: [] }
    const ranks: MeasuredQuestion['ranks'] = { betanyc: null, keyword: null, hybrid: null }
    if (targets.length) {
      const vector = await embedText(searchLanguage(question.q))
      if (vector.length !== embeddingDimension || !(Math.abs(Math.hypot(...vector) - 1) <= 0.001)) throw new Error(`Invalid query vector for ${question.id}.`)
      results.betanyc = baseline.get(question.id)!.map(section => ({ corpus: section.corpus, sourceId: section.id, citation: section.citation }))
      results.keyword = search.keyword(question.q, LIMIT).map(passageRef)
      results.hybrid = search.hybrid(question.q, vector, embeddings, LIMIT).map(passageRef)
      for (const method of ['betanyc', 'keyword', 'hybrid'] as const) ranks[method] = retrievalRank(results[method], targets)
    }
    const target = targets[0]
    const sourceUrl = targets.length === 1 && !target.prefix ? passages.find(p => matches(p, target))?.sourceUrl : undefined
    measured.push({ id: question.id, question: question.q, expected: expectedAuthority(targets, scope), targets, scope, sourceUrl, ranks, results })
  }

  const report: PerformanceReport = {
    measuredOn: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
    indexVersion: manifest.version, snapshotDate: manifest.versionDate, sectionCount: manifest.sectionCount, passageCount: manifest.passageCount,
    sectionTextSha256: manifest.sectionTextSha256, upstreamRevision: betanycCommit, upstreamRankerSha256: rankerSha256,
    askNowSearchSha256: searchImplementationSha256(), questionSetSha256,
    questions: measured,
  }
  const markdown = renderReport(report)
  if (process.argv.includes('--write')) {
    await writeFile(new URL('search-performance.json', MANIFEST_PATH), JSON.stringify(report) + '\n')
    await writeFile(REPORT_PATH, markdown)
  }
  process.stdout.write(markdown)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
