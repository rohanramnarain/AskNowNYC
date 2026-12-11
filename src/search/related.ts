import type { RankedPassage } from './retrieval';
import type { Passage } from './types';

function terms(text: string) {
  return new Set((text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [])
    .map(word => word.replace(/s$/, '')));
}

const sentence = new Intl.Segmenter('en', { granularity: 'sentence' });
const categoryDefinition = /(?:^|[.!?]\s+)\([a-z0-9]{1,5}\)\s+[^.]{2,90}\.\s+the term [“"]([^”"]{3,65})[”"]\s+(?:shall\s+)?means?\b/gi;
const categoryAssignment = /\b(?:classified|categorized|categorised|designated|identified)\s+(?:as|for|under)\s+(?:(?:the|an?)\s+)?/gi;
const operative = /\b(?:shall|must|may|is prohibited|are prohibited|is required|are required)\b/i;

function complementaryBranches(context: readonly Passage[], beyond: readonly Passage[], query: ReadonlySet<string>) {
  if (query.size < 2) return [];
  const categoryNames = new Set<string>();
  for (const passage of context) {
    const body = terms(passage.text);
    if ([...query].filter(word => body.has(word)).length < 2) continue;
    const siblings = [...passage.text.matchAll(categoryDefinition)].map(([, name]) => name.toLowerCase());
    if (new Set(siblings).size >= 2) for (const name of siblings) categoryNames.add(name);
  }
  if (!categoryNames.size) return [];

  const candidates = beyond.flatMap(passage => [...sentence.segment(passage.text)].flatMap(({ segment }) => {
    if (!operative.test(segment)) return [];
    const names = [...segment.toLowerCase().matchAll(categoryAssignment)].flatMap(match => {
      const assigned = segment.toLowerCase().slice(match.index + match[0].length);
      return [...categoryNames].filter(name => assigned.startsWith(name) && !/[\p{L}\p{N}-]/u.test(assigned[name.length] ?? ''));
    });
    if (!names.length) return [];
    const body = terms(segment);
    const overlap = [...query].filter(word => body.has(word)).length;
    return overlap >= 2 ? names.map(name => ({ name, passage, overlap })) : [];
  })).sort((a, b) => b.overlap - a.overlap);
  const selected = new Set<string>();
  const related = new Map<string, Passage>();
  for (const { name, passage } of candidates) {
    if (related.size >= 2) break;
    if (selected.has(name)) continue;
    selected.add(name);
    related.set(passage.id, passage);
  }
  return [...related.values()];
}

export function relatedSectionPassages(hits: readonly RankedPassage[], passages: readonly Passage[], query = ''): Passage[] {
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
  const section = remaining.filter(passage => key(passage) === key(first));
  const leading = section.slice(0, 12);
  const queryTerms = terms(query);
  const beyond = section.slice(leading.length);
  const branchContext = [...hits.map(hit => hit.passage), ...continuations].filter(passage => key(passage) === key(first));
  const branches = complementaryBranches([...branchContext, ...leading], beyond, queryTerms);
  const branchIds = new Set(branches.map(passage => passage.id));
  const later = beyond.filter(passage => !branchIds.has(passage.id)).map(passage => {
    const body = terms(passage.text);
    const overlap = [...queryTerms].filter(word => body.has(word)).length;
    return { passage, overlap };
  }).filter(entry => entry.overlap >= 2).sort((a, b) => b.overlap - a.overlap).slice(0, 3).map(({ passage }) => passage);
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
  return [...continuations, ...branches, ...leading, ...later, ...definitions, ...neighbors, ...references];
}
