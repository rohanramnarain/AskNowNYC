import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hitRate, passageQuestion, type MeasuredQuestion, type PerformanceReport } from './report';
import type { CorpusManifest, Passage } from '../search/types';

const data = new URL('../../public/data/', import.meta.url);
const report: PerformanceReport = JSON.parse(readFileSync(new URL('search-performance.json', data), 'utf8'));
const manifest: CorpusManifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));

describe('published retrieval comparison', () => {
  it('covers the original questions in order and uses the deployed corpus', () => {
    const original = JSON.parse(readFileSync(new URL('../../evaluation/betanyc-questions.json', import.meta.url), 'utf8'));
    expect(report.questions.map(q => [q.id, q.question])).toEqual(original.questions.map((q: { id: string; q: string }) => [q.id, q.q]));
    expect(report.indexVersion).toBe(manifest.version);
    expect(report.sectionTextSha256).toBe(manifest.sectionTextSha256);
    const passages: (Passage & { corpusId: string })[] = JSON.parse(readFileSync(new URL(manifest.passages, data), 'utf8'));
    const sources = new Set(passages.map(p => `${p.corpusId}/${p.sourceId}`));
    const passageIds = new Set(passages.map(p => p.id));
    expect(sources.size).toBe(report.sectionCount);
    for (const row of report.questions) {
      for (const method of ['betanyc', 'keyword', 'hybrid'] as const) {
        const results = row.results[method];
        expect(results.length).toBeLessThanOrEqual(10);
        if (!passageQuestion(row)) expect(results).toHaveLength(0);
        for (const hit of results) {
          expect(sources.has(`${hit.corpus}/${hit.sourceId}`)).toBe(true);
          if (method !== 'betanyc') expect(passageIds.has(hit.passageId!)).toBe(true);
        }
        const positions = row.targets.map(target => results.findIndex(hit => {
          const citation = hit.citation.toLowerCase().replace(/^§\s*/, '');
          return hit.corpus === target.corpus && (target.prefix ? citation.startsWith(target.citation) : citation === target.citation);
        }) + 1);
        const expected = positions.length && positions.every(position => position > 0) ? Math.max(...positions) : null;
        expect(row.ranks[method]).toBe(expected);
      }
    }
  });

  it('counts misses in the denominator and distinguishes a top-ten hit from a top-five hit', () => {
    const values = [1, 6, null].map(hybrid => ({ ...report.questions[0], ranks: { hybrid, keyword: null, betanyc: null } } satisfies MeasuredQuestion));
    expect(hitRate(values, 'hybrid', 5)).toEqual({ hits: 1, total: 3, percent: '33.3%' });
    expect(hitRate(values, 'hybrid', 10)).toEqual({ hits: 2, total: 3, percent: '66.7%' });
  });
});
