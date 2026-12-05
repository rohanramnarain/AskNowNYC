# B2 retrieval device profile

Measured against corpus `2fcdf6ca58660e54` (1,095 full-text sections, 5,630 passages). Each cold browser scenario used a fresh browser context on an Apple M4 with Playwright Chromium `159.0.8154.6`. The probe exercised the built search worker and served versioned corpus assets, the ONNX runtime, and the pinned MiniLM files from loopback. No external origins were requested. The generated-answer model was outside the timing profile.

## Asset and ingestion costs

| Asset | Raw bytes | Brotli body bytes |
|---|---:|---:|
| Passage text | 6,987,000 | 870,587 |
| Int8 vectors | 2,161,920 | 1,993,269 |
| Citation catalog, loaded when needed | 2,050,567 | 355,284 |
| MiniLM weights and tokenizer | 23,685,047 | 15,917,496 |
| Semantic worker module and ONNX runtime | 22,517,395 | 3,925,906 |

Brotli estimates use Node zlib quality 5 and exclude headers. The loopback server used the same encoding for measured transfers. CDN compression, connection setup, and actual phone bandwidth can differ. The full cold semantic retrieval sent 22.71 MB and about 19.84 MB came from the model and runtime alone. Reingesting with cached source/model files took 116.74 seconds wall clock, including embeddings and output writes. The passage, vector, and catalog SHA-256 digests matched the checked-in baseline.

To reproduce the ingestion measurement, choose an empty scratch directory and run `ASKNOWNYC_DATA_DIR=/path/to/scratch /usr/bin/time -l npm run ingest` with the caches described in the project README. File transfer sizes can be reproduced by applying Node's `brotliCompressSync` with `BROTLI_PARAM_QUALITY` set to `5` to the files in `public/data`, the semantic bundle in `dist/assets`, and the pinned files under `.cache/minilm`.

## Browser observations

| Baseline path | First keyword results | Final results | Response bodies |
|---|---:|---:|---:|
| Cold qualified citation | — | 455 ms | 0.87 MB |
| Cold natural-language hybrid | 437 ms | 1,236 ms | 22.71 MB |
| Warm hybrid, same worker, 10 searches | — | 20 ms median | 0.36 MB total |
| Hybrid, new worker with cached assets | 370 ms | 915 ms | 725 bytes |
| Cold natural-language, failed model module | 408 ms | 550 ms | 3.22 MB |

The baseline's warm outlier loaded the citation catalog once. The cached-worker run revalidated only the manifest. The failure path had already requested the vectors, so it transferred more than keyword-only execution would need. Approximate renderer RSS changes from immediately before to immediately after one cold query were +110 MiB for citation, +441 MiB for hybrid, and +138 MiB for the failed module. RSS includes Chromium's renderer and buffers and can vary with allocation and cleanup. These are single local observations, with no phone or peak-memory measurement.

The final build finished a cold qualified citation in 145 ms with about +98 MiB renderer RSS. It loads the catalog to find citation alternatives, bringing those response bodies to 1.23 MB. A normal cold hybrid query finished in 1,251 ms and sent 22.71 MB again. A new worker with cached assets revalidated only the 1,252-byte manifest and finished in 918 ms.

At a 390 × 844 emulated viewport, Chromium's Data Saver setting reached the worker through the app's search form. Searching for smoking restrictions in Sources only mode ranked § 17-503 first. The search requested 1.23 MB of passage and catalog assets, with zero requests for vectors, model files, or the semantic runtime. The app had already loaded the manifest. Separate citation checks confirmed that unqualified `§ 2801` offers its catalog-only `3 RCNY § 2801` alternative alongside the Charter result and that `RCNY Title 56 § 1-04 (i)(3)` puts the requested subdivision first with results only from Rules Title 56.

A second run in the installed Chrome `158.0.8127.108` tested Data Saver with Local AI selected. The daytime heating benchmark question returned keyword sources and requested only 1.23 MB of text and catalog bodies after the manifest loaded. No semantic or answer-model worker assets were requested, and the subsequent Sources only query reused the cached assets.

## Sharding tradeoffs

- **One book at a time.** Splitting the existing text and vectors by book gave 0.19 MB for the Charter, 1.06 MB for Rules, and 1.63 MB for the Administrative Code. Fetching every book cost 2.88 MB, close to the 2.86 MB combined index, with extra requests. This can suit explicitly scoped searches if the text index grows.
- **One topic at a time.** A simulated disjoint partition based on the citations and titles already selected by ingestion produced five shards at 0.12–1.78 MB, totaling 2.88 MB. A question spanning topics would need more than one shard to preserve recall. The shared MiniLM files remain an approximately 19.84 MB fixed cost.
- **Lexical first.** Keyword-only retrieval can stop after the text, with the catalog when needed, for about 0.87–1.23 MB. Semantic reranking of the first 40 lexical candidates still requires an embedding model and the existing vector payload. The development-only comparison also found lower recall with that candidate restriction. [B2 retrieval comparison](README.md#b2-search-comparison)

For this corpus size, keep the global index and lazy semantic initialization. The data-saving route skips semantic downloads and keeps exact citations and local keyword results available. Profile expanded coverage again before introducing book or topic routing.
