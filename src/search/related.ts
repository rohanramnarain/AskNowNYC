import type { RankedPassage } from './retrieval';
import type { Passage } from './types';

export function relatedSectionPassages(hits: readonly RankedPassage[], passages: readonly Passage[]): Passage[] {
  const first = hits[0]?.passage;
  if (!first) return [];
  const shown = new Set(hits.map(hit => hit.passage.id));
  const key = (passage: Passage) => `${passage.corpusId ?? passage.corpus}:${passage.sourceId}`;
  const available = passages.filter(passage => !shown.has(passage.id));
  // Start with the rest of the leading provision, then bring in nearby provisions and direct cross-references.
  const primary = new Set(hits.slice(0, 4).map(hit => key(hit.passage)));
  const linked = new Set(hits.slice(0, 4).flatMap(hit => hit.passage.references ?? []));
  const subdivisionKey = (passage: Passage) => `${key(passage)}:${passage.subdivision}`;
  const subdivisions = new Set(hits.filter(hit => hit.passage.subdivision).map(hit => subdivisionKey(hit.passage)));
  const continuations = available.filter(passage => passage.subdivision && subdivisions.has(subdivisionKey(passage))).slice(0, 8);
  const continued = new Set(continuations.map(passage => passage.id));
  const remaining = available.filter(passage => !continued.has(passage.id));
  const leading = remaining.filter(passage => key(passage) === key(first)).slice(0, 12);
  const definitionSections = new Set(hits.filter(({ passage }) => /\bdefinitions?\.?$/i.test(passage.title.trim())).map(({ passage }) => key(passage)));
  const definitions = passages.filter(passage => definitionSections.delete(key(passage)) && key(passage) !== key(first)
    && !shown.has(passage.id) && !continued.has(passage.id)).slice(0, 2);
  const definitionIds = new Set(definitions.map(passage => passage.id));
  const neighbors = remaining.filter(passage => key(passage) !== key(first) && primary.has(key(passage))
    && !definitionIds.has(passage.id)).slice(0, 6 - definitions.length);
  const crossReferences = remaining.filter(passage => !primary.has(key(passage)) && linked.has(key(passage)) && !definitionIds.has(passage.id));
  const linkedSections = new Set<string>();
  const linkedHeads = crossReferences.filter(passage => {
    const section = key(passage);
    if (linkedSections.has(section)) return false;
    linkedSections.add(section);
    return true;
  });
  const headIds = new Set(linkedHeads.map(passage => passage.id));
  const references = linkedHeads.concat(crossReferences.filter(passage => !headIds.has(passage.id))).slice(0, 6);
  return [...continuations, ...leading, ...definitions, ...neighbors, ...references];
}
