import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, pipeline } from '@huggingface/transformers';

const revision = 'c12ccc8ff95eb4cb225b0884fe95896c60ae90e4';
const model = 'Xenova/all-MiniLM-L6-v2';
const modelRevision = '751bff37182d3f1213fa05d7196b954e230abad9';
const root = fileURLToPath(new URL('..', import.meta.url));
const input = process.env.ASKNOWNYC_UPSTREAM_CACHE ?? resolve(root, '.cache/betanyc', revision);
const output = process.env.ASKNOWNYC_DATA_DIR ?? resolve(root, 'public/data');
const upstream = `https://raw.githubusercontent.com/BetaNYC/nyc-charter-laws-rules/${revision}/`;
const maxCharacters = 1350;
const dimension = 384;
const normalizeWhitespace = text => text.replace(/\s+/g, ' ').trim();

const corpora = [
  { id: 'charter', name: 'NYC Charter', slug: 'NYCcharter' },
  { id: 'admin_code', name: 'NYC Administrative Code', slug: 'NYCadmin' },
  { id: 'rules', name: 'Rules of the City of New York', slug: 'NYCrules' },
];
const corpusIds = new Set(corpora.map(book => book.id));

const rulesChapters = new Map([
  ['16', /^(?:1|4|15|16)-/], // Residential collection, recycling and enforcement hours.
  ['24', /^(?:12-|(131|161)\.)/], // Window guards and public nuisances.
  ['28', /^(?:25|51|53|54|56|59)-/], // Housing maintenance rules and disclosures.
  ['34', /^4-/], // Traffic, parking and street use.
  ['56', /^(?:1|2|3|5)-/], // Parks use, recreation, permitting and trees.
]);

function selectSection(section) {
  const { citation, corpus, level, text, titleNumber } = section;
  if (!text?.trim() || !citation.startsWith('§ ') || (level && level !== 'Section')) return false;
  const number = citation.slice(2);
  if (corpus === 'charter') {
    // Elected offices, land use, agency oversight, hearings and community boards.
    return /^(?:[1-9]|[23]\d|4[589]|8[1-6]|9[3-6]|19[567][-\w]*|25[89]|43[01]|440|64[35]|104[138]|1138|280[01])$/i.test(number);
  }
  if (corpus === 'admin_code') {
    // Housing maintenance and enforcement, open data, public health, public ways and commerce.
    return number === '28-105.8.1' // Sidewalk shed permit duration
      || /^(?:27-20\d\d|27-21[01]\d|17-50\d|24-163|28-220|23-50\d|20-1[01]\d|20-4[456]\d|20-70\d)(?:\.\d+)*$/.test(number)
      // Sanitation, sidewalks and streets, noise, consumer and worker protections, and civil rights.
      || /^(?:8-10[1-9]|10-12\d|16-[134]\d\d|19-1\d\d|20-(?:84|91|92|93|94)\d|24-2\d\d)(?:[a-z]*|[.-][a-z0-9.-]+)$/i.test(number);
  }
  return rulesChapters.get(titleNumber)?.test(number) ?? false;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function asset(path, localName = basename(path)) {
  const file = resolve(input, localName);
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(upstream + path);
  if (!response.ok) throw new Error(`BetaNYC download failed for ${path} (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return bytes;
}

function structureChunks(text, blocks) {
  if (text.length <= maxCharacters || !blocks.length) return splitLongBlock(text, '');
  const parts = [];
  let start = 0;
  let subdivision = '';
  for (const block of blocks) {
    const startsSubdivision = block.depth === 1 && Boolean(block.anchor);
    if (block.start > start && (startsSubdivision || block.end - start > maxCharacters)) {
      parts.push(...splitLongBlock(text.slice(start, block.start), subdivision));
      start = block.start;
      subdivision = block.anchor ?? subdivision;
    } else if (block.start === start && block.anchor) {
      subdivision = block.anchor;
    }
  }
  return parts.concat(splitLongBlock(text.slice(start), subdivision));
}

function splitLongBlock(text, subdivision) {
  const pieces = [];
  let rest = text.trim();
  while (rest.length > maxCharacters) {
    const prefix = rest.slice(0, maxCharacters);
    const boundary = prefix.lastIndexOf('. ');
    const space = prefix.lastIndexOf(' ');
    const end = boundary >= maxCharacters / 2 ? boundary + 1 : space > 0 ? space : maxCharacters;
    pieces.push({ text: rest.slice(0, end), subdivision });
    rest = rest.slice(end).trimStart();
  }
  if (rest) pieces.push({ text: rest, subdivision });
  return pieces;
}

function parentChapter(parents, groups, sourceBase) {
  if (!Array.isArray(parents)) return undefined;
  const index = parents.findLastIndex(id => Object.hasOwn(groups, id) && groups[id]?.level === 'Chapter');
  if (index < 0) return undefined;
  const chapterId = parents[index];
  const chapter = groups[chapterId];
  if (!/^\d+(?:-\d+){3}$/.test(chapterId)
    || typeof chapter.label !== 'string' || !chapter.label.trim()
    || typeof chapter.heading !== 'string' || !chapter.heading.trim()) return undefined;

  // Chapter numbers repeat across titles. Use the publisher's ancestor ID to disambiguate them.
  const titleId = parents.slice(0, index).findLast(id => Object.hasOwn(groups, id) && groups[id]?.level === 'Title');
  const title = titleId ? groups[titleId]?.label : undefined;
  return {
    citation: [typeof title === 'string' ? title.trim() : '', chapter.label.trim()].filter(Boolean).join(', '),
    title: chapter.heading.trim(),
    sourceUrl: sourceBase + chapterId,
  };
}

const [versionBytes, provenance, license] = await Promise.all([
  asset('data/index/json/versions.json'),
  asset('DATA-SOURCES.json'),
  asset('LICENSE'),
]);
const versions = JSON.parse(versionBytes);
const passages = [];
const catalog = [];
const sectionCounts = {};
const sectionHash = createHash('sha256');
for (const { id, name, slug } of corpora) {
  const [source, hierarchy] = await Promise.all([
    asset(`data/index/json/${id}.json`),
    asset(`data/structure/${id}.json`, `${id}-structure.json`),
  ]);
  const version = versions[id];
  const structure = JSON.parse(hierarchy);
  if (digest(source) !== version.sha256 || structure.indexSha256 !== version.sha256) {
    throw new Error(`BetaNYC ${id} records and structure do not match the pinned index checksum.`);
  }
  const records = JSON.parse(source);
  if (!Array.isArray(records) || !Array.isArray(structure.sections) || records.length !== version.sectionCount
    || structure.corpus !== id || !structure.groups || Array.isArray(structure.groups) || typeof structure.groups !== 'object') {
    throw new Error(`Unexpected BetaNYC ${id} index schema.`);
  }
  const bySourceId = new Map(structure.sections.map(record => [record.id, record]));
  const sourceBase = `https://codelibrary.amlegal.com/codes/newyorkcity/latest/${slug}/`;
  for (const record of records) {
    if (!record.citation?.trim() || !record.heading?.trim() || !/^\d+(?:-\d+){3}$/.test(record.id)) continue;
    // The catalog carries reference metadata for every indexed record. Only selected text becomes answer evidence.
    catalog.push([id, record.id, record.citation, record.heading, record.titleNumber ?? '']);
  }
  const selected = records.filter(selectSection);
  sectionCounts[id] = selected.length;
  for (const section of selected) {
    // Fingerprint the original search fields, in source order, before making passages.
    sectionHash.update(JSON.stringify([id, section.id, section.citation, section.heading, section.text]) + '\n');
    const structureEntry = bySourceId.get(section.id);
    const chapter = parentChapter(structureEntry?.parents, structure.groups, sourceBase);
    const chunks = structureChunks(section.text, structureEntry?.blocks ?? []);
    if (normalizeWhitespace(chunks.map(chunk => chunk.text).join(' ')) !== normalizeWhitespace(section.text)) {
      throw new Error(`Chunk boundaries altered the legal text of ${id} ${section.citation} (${section.id}).`);
    }
    let sectionOffset = 0;
    chunks.forEach((chunk, index) => {
      const start = section.text.indexOf(chunk.text, sectionOffset);
      if (start < 0) throw new Error(`Passage offset is missing for ${id} ${section.citation}.`);
      sectionOffset = start + chunk.text.length;
      const references = [...new Set((structureEntry?.links ?? [])
        .filter(link => link.start >= start && link.end <= sectionOffset && corpusIds.has(link.to?.corpus) && /^\d+(?:-\d+){3}$/.test(link.to?.id))
        .map(({ to }) => `${to.corpus}:${to.id}`))];
      passages.push({
        id: `${id}-${section.id}-${index + 1}`,
        sourceId: section.id,
        corpus: name,
        corpusId: id,
        title: section.heading,
        citation: section.citation,
        text: chunk.text,
        sourceUrl: sourceBase + section.id,
        versionDate: version.indexedAt.slice(0, 10),
        ...(chunk.subdivision ? { subdivision: chunk.subdivision } : {}),
        ...(section.titleNumber ? { titleNumber: section.titleNumber } : {}),
        ...(chapter ? { chapter } : {}),
        ...(references.length ? { references } : {}),
      });
    });
  }
}

if (new Set(passages.map(passage => passage.id)).size !== passages.length) {
  throw new Error('Generated passage identifiers must be unique.');
}

env.allowLocalModels = false;
env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? resolve(root, '.cache/minilm');
const embed = await pipeline('feature-extraction', model, { dtype: 'q8', revision: modelRevision });
const vectors = Buffer.alloc(passages.length * dimension);
const batchSize = 24;
console.log(`Selected ${JSON.stringify(sectionCounts)}. Embedding ${passages.length} passages.`);
try {
  for (let offset = 0; offset < passages.length; offset += batchSize) {
    const texts = passages.slice(offset, offset + batchSize).map(({ title, text }) => `${title}\n${text}`);
    const matrix = await embed(texts, { pooling: 'mean', normalize: true });
    for (let row = 0; row < texts.length; row++) {
      const vector = matrix.data.subarray(row * dimension, (row + 1) * dimension);
      const scale = 127 / Math.max(...vector.map(Math.abs));
      vector.forEach((value, col) => vectors.writeInt8(Math.round(value * scale), (offset + row) * dimension + col));
    }
  }
} finally {
  await embed.dispose();
}

const compact = JSON.stringify(passages);
const compactCatalog = JSON.stringify(catalog);
const version = digest(Buffer.concat([Buffer.from(revision), Buffer.from(compact), vectors, Buffer.from(compactCatalog)])).slice(0, 16);
const manifest = {
  version,
  versionDate: Object.values(versions).map(x => x.indexedAt.slice(0, 10)).sort().at(-1),
  sectionCount: Object.values(sectionCounts).reduce((sum, value) => sum + value, 0),
  sectionTextSha256: sectionHash.digest('hex'),
  passageCount: passages.length,
  catalogCount: catalog.length,
  catalog: `catalog-${version}.json`,
  passages: `passages-${version}.json`,
  embeddings: `embeddings-${version}.i8`,
  embedding: { model, revision: modelRevision, dtype: 'q8', dimension, pooling: 'mean', normalized: true },
  upstream: { repository: 'https://github.com/BetaNYC/nyc-charter-laws-rules', revision },
  corpora: corpora.map(({ id, name }) => ({ id, name, selectedSections: sectionCounts[id], ...versions[id] })),
};

await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(resolve(output, manifest.passages), compact),
  writeFile(resolve(output, manifest.embeddings), vectors),
  writeFile(resolve(output, manifest.catalog), compactCatalog),
  writeFile(resolve(output, 'BETANYC-DATA-SOURCES.json'), provenance),
  writeFile(resolve(output, 'BETANYC-LICENSE.txt'), license),
  writeFile(resolve(output, 'BETANYC-VERSIONS.json'), versionBytes),
]);
await writeFile(resolve(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${manifest.sectionCount} sections and ${manifest.passageCount} passages to ${output} (${version}).`);
