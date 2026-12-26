import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, pipeline } from '@huggingface/transformers';

const revision = 'c12ccc8ff95eb4cb225b0884fe95896c60ae90e4';
// The pinned versions file authenticates the text indexes. Lock the other inputs separately.
const pinnedSha256 = {
  'data/index/json/versions.json': 'f871bdcd6f9dd26d77f4d82e979eb5f814734f3d6233f43547ce68763d714a27',
  'data/structure/charter.json': '312ea1923f0cf412ed4877ec901cac3c7fac349b5712969ae0e341f4a8133482',
  'data/structure/admin_code.json': 'f632894195e8881d9d9f38e4bdde5eef00fae61801b15133e63025c5f72f85ec',
  'data/structure/rules.json': '99cc984841cacaefa5417d896019c360e43c8090f36433c753ef578c36356306',
  'DATA-SOURCES.json': '258e3cb58c2d4aa614da2c878311ecdac62316382b8bbdd1f9ac43263123de6c',
  LICENSE: '163f40e6d8cdd1b849674cba399364ddda09b2f0e049179b980f29f5076652f1',
};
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

function isTextSection({ citation, level, text }) {
  return Boolean(text?.trim()) && citation.startsWith('§ ') && (!level || level === 'Section');
}

function selectSection(section) {
  const { citation, corpus, titleNumber } = section;
  const number = citation.slice(2);
  if (corpus === 'charter') {
    // Elected offices, land use, agency oversight, hearings and community boards.
    return /^(?:[1-9]|[23]\d|4[589]|8[1-6]|9[3-6]|19[567][-\w]*|25[89]|394|43[01]|440|64[35]|104[138]|1138|280[01])$/i.test(number);
  }
  if (corpus === 'admin_code') {
    // Housing maintenance and enforcement, open data, public health, public ways and commerce.
    return number === '28-105.8.1' // Sidewalk shed permit duration
      || number === '23-314' // Broadband plan disclosures and limits.
      || /^(?:27-20\d\d|27-21[01]\d|17-50\d|24-163|28-220|23-50\d|20-1[01]\d|20-4[456]\d|20-70\d)(?:\.\d+)*$/.test(number)
      // Sanitation, sidewalks and streets, noise, consumer and worker protections, and civil rights.
      || /^(?:8-10[1-9]|10-12\d|16-[134]\d\d|19-1\d\d|20-(?:84|91|92|93|94)\d|24-2\d\d)(?:[a-z]*|[.-][a-z0-9.-]+)$/i.test(number);
  }
  return rulesChapters.get(titleNumber)?.test(number) ?? false;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function asset(path, expectedSha256, localName = basename(path)) {
  const file = resolve(input, localName);
  let bytes;
  let downloaded = false;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(upstream + path);
    if (!response.ok) throw new Error(`BetaNYC download failed for ${path} (HTTP ${response.status}).`);
    bytes = Buffer.from(await response.arrayBuffer());
    downloaded = true;
  }
  if (digest(bytes) !== expectedSha256) throw new Error(`BetaNYC ${path} does not match its pinned SHA-256.`);
  if (downloaded) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  return bytes;
}

function structureChunks(text, blocks, isolatedAnchor) {
  if (text.length <= maxCharacters || !blocks.length) return splitLongBlock(text, '');
  const parts = [];
  let start = 0;
  let subdivision = '';
  let previousIsolated = false;
  for (const block of blocks) {
    const startsSubdivision = block.depth === 1 && Boolean(block.anchor);
    const isolated = isolatedAnchor !== undefined && block.anchor === isolatedAnchor;
    if (block.start > start && (startsSubdivision || isolated || previousIsolated || block.end - start > maxCharacters)) {
      parts.push(...splitLongBlock(text.slice(start, block.start), subdivision));
      start = block.start;
      subdivision = block.anchor ?? subdivision;
    } else if (block.start === start && block.anchor) {
      subdivision = block.anchor;
    }
    previousIsolated = isolated;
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
  asset('data/index/json/versions.json', pinnedSha256['data/index/json/versions.json']),
  asset('DATA-SOURCES.json', pinnedSha256['DATA-SOURCES.json']),
  asset('LICENSE', pinnedSha256.LICENSE),
]);
const versions = JSON.parse(versionBytes);
const passages = [];
const catalog = [];
const coverage = [];
const sectionHash = createHash('sha256');
for (const { id, name, slug } of corpora) {
  const version = versions[id];
  const structurePath = `data/structure/${id}.json`;
  const [source, hierarchy] = await Promise.all([
    asset(`data/index/json/${id}.json`, version.sha256),
    asset(structurePath, pinnedSha256[structurePath], `${id}-structure.json`),
  ]);
  const structure = JSON.parse(hierarchy);
  if (structure.indexSha256 !== version.sha256) {
    throw new Error(`BetaNYC ${id} structure does not refer to the pinned index checksum.`);
  }
  const records = JSON.parse(source);
  if (!Array.isArray(records) || !Array.isArray(structure.sections) || records.length !== version.sectionCount
    || structure.corpus !== id || !structure.groups || Array.isArray(structure.groups) || typeof structure.groups !== 'object') {
    throw new Error(`Unexpected BetaNYC ${id} index schema.`);
  }
  const bySourceId = new Map(structure.sections.map(record => [record.id, record]));
  const sourceBase = `https://codelibrary.amlegal.com/codes/newyorkcity/latest/${slug}/`;
  const catalogStart = catalog.length;
  const passageStart = passages.length;
  for (const record of records) {
    if (!record.citation?.trim() || !record.heading?.trim() || !/^\d+(?:-\d+){3}$/.test(record.id)) continue;
    // The catalog carries reference metadata for every indexed record. Only selected text becomes answer evidence.
    catalog.push([id, record.id, record.citation, record.heading, record.titleNumber ?? '']);
  }
  const textSections = records.filter(isTextSection);
  const selected = textSections.filter(selectSection);
  const selectedIds = new Set(selected.map(section => section.id));
  const bookCatalog = catalog.slice(catalogStart);
  const catalogOnlyRecords = bookCatalog.filter(([, sourceId]) => !selectedIds.has(sourceId)).length;
  if (bookCatalog.length - catalogOnlyRecords !== selected.length) {
    throw new Error(`The ${id} citation catalog must include each selected section exactly once.`);
  }
  for (const section of selected) {
    // Fingerprint the original search fields, in source order, before making passages.
    sectionHash.update(JSON.stringify([id, section.id, section.citation, section.heading, section.text]) + '\n');
    const structureEntry = bySourceId.get(section.id);
    const chapter = parentChapter(structureEntry?.parents, structure.groups, sourceBase);
    // Retain the usage-policy paragraph as its own exact citation even if it fits with its siblings.
    const isolatedAnchor = id === 'admin_code' && section.citation === '§ 23-314' ? '(b)(9)' : undefined;
    const chunks = structureChunks(section.text, structureEntry?.blocks ?? [], isolatedAnchor);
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
  coverage.push({
    id, name, selectedSections: selected.length,
    eligibleSections: textSections.length,
    excludedSections: textSections.length - selected.length,
    catalogRecords: bookCatalog.length,
    catalogOnlyRecords,
    passageCount: passages.length - passageStart,
    structureSha256: pinnedSha256[structurePath],
    ...version,
  });
}

if (new Set(passages.map(passage => passage.id)).size !== passages.length) {
  throw new Error('Generated passage identifiers must be unique.');
}

env.allowLocalModels = false;
env.cacheDir = process.env.ASKNOWNYC_MODEL_CACHE ?? resolve(root, '.cache/minilm');
const embed = await pipeline('feature-extraction', model, { dtype: 'q8', revision: modelRevision });
const vectors = Buffer.alloc(passages.length * dimension);
const batchSize = 24;
console.log(`Selected ${coverage.map(book => `${book.selectedSections}/${book.eligibleSections} ${book.id}`).join(', ')}. Embedding ${passages.length} passages.`);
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
  sectionCount: coverage.reduce((sum, { selectedSections }) => sum + selectedSections, 0),
  sectionTextSha256: sectionHash.digest('hex'),
  passageCount: passages.length,
  catalogCount: catalog.length,
  catalog: `catalog-${version}.json`,
  passages: `passages-${version}.json`,
  embeddings: `embeddings-${version}.i8`,
  assetSha256: {
    [`catalog-${version}.json`]: digest(compactCatalog),
    [`passages-${version}.json`]: digest(compact),
    [`embeddings-${version}.i8`]: digest(vectors),
    'BETANYC-DATA-SOURCES.json': pinnedSha256['DATA-SOURCES.json'],
    'BETANYC-LICENSE.txt': pinnedSha256.LICENSE,
    'BETANYC-VERSIONS.json': pinnedSha256['data/index/json/versions.json'],
  },
  embedding: { model, revision: modelRevision, dtype: 'q8', dimension, pooling: 'mean', normalized: true },
  upstream: { repository: 'https://github.com/BetaNYC/nyc-charter-laws-rules', revision },
  corpora: coverage,
};

await mkdir(output, { recursive: true });
const staging = await mkdtemp(resolve(output, '.ingest-'));
try {
  const assets = [
    [manifest.passages, compact],
    [manifest.embeddings, vectors],
    [manifest.catalog, compactCatalog],
    ['BETANYC-DATA-SOURCES.json', provenance],
    ['BETANYC-LICENSE.txt', license],
    ['BETANYC-VERSIONS.json', versionBytes],
    ['manifest.json', `${JSON.stringify(manifest, null, 2)}\n`],
  ];
  for (const [name, content] of assets) {
    await writeFile(resolve(staging, name), content);
  }
  // Publish the manifest last so the app only sees references to complete assets.
  for (const [name] of assets) {
    await rename(resolve(staging, name), resolve(output, name));
  }
} finally {
  await rm(staging, { recursive: true, force: true });
}
console.log(`Wrote ${manifest.sectionCount} sections and ${manifest.passageCount} passages to ${output} (${version}).`);
