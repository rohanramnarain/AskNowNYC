# Corpus coverage and ingestion

The December 19 release of the November 27, 2026 snapshot contains 1,096 full-text sections and 5,642 search passages. Corpus version `0403bf96bf2347d0` adds NYC Administrative Code § 23-314 from the same upstream revision. Its usage-policy paragraph, (b)(9), is indexed separately for exact citation lookup. [Corpus manifest](../public/data/manifest.json) · [Pinned source revision](https://github.com/BetaNYC/nyc-charter-laws-rules/tree/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4)

| Book | Indexed text sections | Excluded text sections | Passages | Catalog entries | Catalog-only entries | Upstream index date (UTC) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| NYC Charter | 62 | 706 | 369 | 856 | 794 | November 26 |
| NYC Administrative Code | 768 | 8,006 | 3,258 | 12,995 | 12,227 | November 27 |
| Rules of the City of New York | 266 | 6,886 | 2,015 | 8,786 | 8,520 | November 27 |
| Total | 1,096 | 15,598 | 5,642 | 22,637 | 21,541 | |

The text-section denominator counts nonempty upstream records with a section citation beginning with § and a section level or no level. The catalog also includes headings, special citation forms, and records that lack searchable text. Book, title number, and source ID distinguish identical citation numbers in different places. Catalog-only entries can take people to the publisher and supply no text for AI answers.

The index date records when upstream built the source. The stored publisher currency labels describe the snapshot and can differ by book. The index lacks earlier versions, and the underlying conversion can omit publisher annotations and alter some symbols or formatting. Check the publisher for the complete and current text. [Upstream provenance and known gaps](../public/data/BETANYC-DATA-SOURCES.json) · [American Legal Publishing NYC code library](https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview)

## Provenance and integrity

The upstream project provides an MIT notice for its repository and software. Its data source notices record no publisher-stated license for the Charter, Administrative Code, or Rules. American Legal Publishing provides bulk XML at the NYC code library and notes that the displayed text may have delays, errors, or omissions. Preserve both the MIT notice and per-book publisher attribution when packaging a candidate. Review any third-party material such as reference standards, images, and forms before adding it to a public build. [MIT notice](../public/data/BETANYC-LICENSE.txt) · [Data source notices](../public/data/BETANYC-DATA-SOURCES.json) · [Publisher overview](https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview)

The ingestion script checks the SHA-256 of the upstream versions file, provenance notice, license, and structure for each book against the pinned revision. The upstream versions file supplies the exact text index hashes. Each structure must also identify the expected text index hash. The script checks that splitting each section preserves its text modulo whitespace. The output manifest records coverage, source hashes, and hashes for every generated corpus asset and preserved notice. Local corruption probes changed the cached license and the Charter structure separately. Both got a SHA-256 error before creating an output manifest.

## Rebuild and roll back

Run the build in a separate output directory so the candidate can be verified while the current snapshot is still available. The upstream revision, selection rules, and MiniLM revision are declared in the ingestion script. It uses mean pooling and normalized embeddings, then stores one signed byte per element. Cached inputs avoid another download. [Ingestion script](../scripts/ingest.mjs)

```sh
candidate_dir=$(mktemp -d)
ASKNOWNYC_DATA_DIR="$candidate_dir" npm run ingest
node --input-type=module - "$candidate_dir" <<'EOF'
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const directory = process.argv[2];
const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json')));
const snapshot = createHash('sha256').update(manifest.upstream.revision);
for (const file of [manifest.passages, manifest.embeddings, manifest.catalog]) {
  snapshot.update(readFileSync(join(directory, file)));
}
if (snapshot.digest('hex').slice(0, 16) !== manifest.version) throw new Error('Snapshot version mismatch');
for (const [file, hash] of Object.entries(manifest.assetSha256 ?? {})) {
  const actual = createHash('sha256').update(readFileSync(join(directory, file))).digest('hex');
  if (actual !== hash) throw new Error(`Checksum mismatch for ${file}`);
}
console.log(`Verified corpus ${manifest.version}`);
EOF
```

During the original audit, a local run with Node 20.19.5 and warm caches took 1 minute 52 seconds. It reproduced corpus `2fcdf6ca58660e54`, the original section text hash, all three versioned assets, and the three notices byte for byte. Timing includes index generation and embedding on an Apple M4, with model downloads already cached.

Keep the last approved build or its exact repository revision before promoting a new corpus. Archive the manifest with its named assets, notices, and matching evaluation report. Restore that set from the archived build or the recorded revision and verify it before rebuilding. The snapshot version check also works for the earlier 1,095-section manifest without separate asset hashes. The ingestion script stages output and moves `manifest.json` into place last. A change to selection or source text produces new asset names so earlier files can be restored together.

When refreshing the upstream revision, obtain the new versions file, structure files, and notices directly from that revision before updating their pinned hashes. Review changes to record schemas, publisher notices, and currency labels, then rebuild and rerun local evaluation.

## Candidate expansion and download budget

The original 300-section test included a narrower set of housing, public space, government, and business provisions. The current snapshot extends those areas and keeps a separate citation catalog for all three books. Its full text still omits most topics. The next local candidate can add whole chapters that fit resident questions and preserve nearby definitions, cross-references, and exceptions.

| Candidate chapter | Additional sections | Additional passages | Added raw vectors |
| --- | ---: | ---: | ---: |
| Charter Chapter 8, City Planning | 12 | 45 | 17,280 B |
| Administrative Code Title 26, Chapters 5 and 13, Unlawful Eviction and Legal Services | 15 | 28 | 10,752 B |
| 34 RCNY Chapter 2, Highway Rules | 24 | 423 | 162,432 B |
| First candidate total | 51 | 496 | 190,464 B |
| Administrative Code Title 26, Chapters 3 and 4, Rent Control and Stabilization | 47 | 401 | 153,984 B |

Counts are from book-qualified chapter ancestors in the pinned structures, excluding current sections and applying the existing chunker. The first candidate's source text compresses to about 117 KiB using gzip per chapter before passage metadata. Test it on new chapter-level questions and check references to state law where the NYC index ends. Defer the larger rent-control and stabilization chapters until the smaller candidate has measured retrieval gains and the relevant exceptions and external authorities have been reviewed.

| Current asset | Raw bytes | Gzip bytes |
| --- | ---: | ---: |
| Search passages | 6,987,000 | 1,093,135 |
| Quantized vectors | 2,161,920 | 2,000,158 |
| Citation catalog | 2,050,567 | 419,026 |

The cached MiniLM weights add 22,972,370 bytes before runtime and tokenizer assets. Gzip sizes are measured locally and vary from browser transfer sizes depending on hosting compression and cache state. Keep citation access and initial keyword retrieval usable with the corpus data alone. Measure lexical-first semantic reranking before adding more vector shards, and prefer chapter-level candidates over bundling all 15,599 omitted text sections.
