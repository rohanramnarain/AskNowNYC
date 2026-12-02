import type { RankedPassage } from './retrieval';
import type { Passage } from './types';

export function relatedSectionPassages(hits: readonly RankedPassage[], passages: readonly Passage[]): Passage[] {
  const first = hits[0]?.passage;
  if (!first) return [];
  const shown = new Set(hits.map(hit => hit.passage.id));
  // Relevant operative clauses may be in a different subdivision of the top-ranked section.
  return passages.filter(p => p.corpus === first.corpus && p.sourceId === first.sourceId && !shown.has(p.id)).slice(0, 32);
}
