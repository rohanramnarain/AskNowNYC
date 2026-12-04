import { describe, expect, it } from 'vitest';
import type { Passage } from '../src/search/types';
import { answerMetrics, latency, rankEvidence, retrievalMetrics } from './pilot-metrics';

const sample = (id: string, sourceId: string, text: string, corpusId = 'admin_code'): Passage => ({
  id, sourceId, corpusId, corpus: corpusId, text, title: 'Sample', citation: '§ 1-01',
  sourceUrl: 'https://example.test/' + sourceId, versionDate: '2026-11-27',
});

describe('pilot scoring', () => {
  it('requires book-qualified evidence, credits unique sections, and checks each excerpt separately', () => {
    const found = rankEvidence([
      sample('wrong-book', 'same', 'Minimum rule', 'rules'),
      sample('other-part', 'same', 'Definitions'),
      sample('right-part', 'same', 'Minimum rule'),
    ], [
      { section: 'admin_code:same', excerpt: 'Minimum rule' },
      { section: 'admin_code:same', excerpt: 'Exception' },
      { section: 'admin_code:missing', excerpt: 'Second authority' },
    ]);
    expect(found).toEqual({ sectionRanks: [2, null], excerptRanks: [3, null, null] });
    const metrics = retrievalMetrics([found, { sectionRanks: [7], excerptRanks: [7] }]);
    expect(metrics.at5.anySection).toMatchObject({ hits: 1, total: 2 });
    expect(metrics.at10.sectionRecall).toMatchObject({ hits: 2, total: 3 });
    expect(metrics.at10.allRequiredMultiSection).toMatchObject({ hits: 0, total: 1 });
    expect(metrics.at10.excerptRecall).toMatchObject({ hits: 2, total: 4 });
    expect(metrics.mrr10).toBeCloseTo((1 / 2 + 1 / 7) / 2);
  });

  it('counts missing ranks as misses and reports empty cohorts as unmeasured', () => {
    expect(retrievalMetrics([{ sectionRanks: [null], excerptRanks: [null] }]).mrr10).toBe(0);
    expect(retrievalMetrics([]).at5.anySection.rate).toBeNull();
    expect(latency([9, 1, 2, 3])).toEqual({ count: 4, medianMs: 2.5, p95Ms: 9 });
  });

  it('scores facts, exceptions and unsupported claims separately from disposition', () => {
    const summary = answerMetrics([{
      id: 'D01', replySha256: 'hash', reviewer: 'Engineering', reviewedAt: '2026-12-03',
      dispositionCorrect: true, facts: [true, false], exceptions: [false], supportedClaims: [true, false],
    }]);
    expect(summary.correctDisposition.hits).toBe(1);
    expect(summary.factCompleteness.rate).toBe(0.5);
    expect(summary.exceptionCompleteness.rate).toBe(0);
    expect(summary.unsupportedClaims.rate).toBe(0.5);
    expect(summary.fullyCorrect.rate).toBe(0);
    expect(answerMetrics([]).fullyCorrect.rate).toBeNull();
  });
});
