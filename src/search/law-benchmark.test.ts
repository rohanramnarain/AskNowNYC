import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PerformanceReport } from '../performance/report';
import { assessVerifiedEvidence } from './evidence';
import { lawResult } from './law-result';
import { LegalSearch } from './retrieval';
import type { CorpusManifest, Passage } from './types';

const data = new URL('../../public/data/', import.meta.url);
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const report: PerformanceReport = JSON.parse(readFileSync(new URL('search-performance.json', data), 'utf8'));
const passages: Passage[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
const byId = new Map(passages.map(passage => [passage.id, passage]));
const keywordIndex = new LegalSearch(passages);

describe.each(['keyword', 'hybrid'] as const)('%s benchmark answers', mode => {
  it.each(report.questions.filter(question => question.scope === 'covered'))('$id answers with the annotated authority', question => {
    const hits = mode === 'keyword' ? keywordIndex.keyword(question.question, 10) : question.results.hybrid.map(({ passageId }) => {
      const passage = byId.get(passageId ?? '');
      if (!passage) throw new Error(`Missing indexed benchmark passage ${passageId}`);
      return { passage, score: 1 };
    });
    const { related } = assessVerifiedEvidence(question.question, hits, passages);
    const outcome = lawResult({ id: 1, question: question.question, lookup: false, hits, related, phase: 'done', mode });
    expect(outcome.kind).toMatch(/^(?:answer|location)$/);
    if (!('claims' in outcome)) throw new Error(`Benchmark question ${question.id} did not produce a cited answer`);
    for (const claim of outcome.claims) {
      const passage = byId.get(claim.sourceId);
      expect(claim.quote).not.toBe('');
      expect(passage?.text).toContain(claim.quote);
    }
    for (const target of question.targets) {
      expect(outcome.claims.some(claim => {
        const passage = byId.get(claim.sourceId);
        const citation = passage?.citation.replace(/^§+\s*/, '');
        return passage?.corpusId === target.corpus && (target.prefix ? citation?.startsWith(target.citation) : citation === target.citation);
      })).toBe(true);
    }
  });
});

it('withholds a smoking overview when the restrictions and exceptions in a required subdivision are missing', () => {
  const question = 'Where is smoking banned in NYC?';
  const incomplete = passages.filter(passage => passage.citation === '§ 17-503' && passage.subdivision !== '(d)');
  const hits = incomplete.map(passage => ({ passage, score: 1 }));
  expect(lawResult({ id: 1, question, lookup: false, phase: 'done', mode: 'keyword', hits }).kind).toBe('sources');
});
