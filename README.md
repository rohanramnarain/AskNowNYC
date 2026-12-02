# AskNowNYC

AskNowNYC is an independent experimental tool for finding and reading New York City legal text. Optional local AI answers natural-language questions in plain English. Each point carries its legal citation. Select the citation to open the source card at the supporting text and follow its link to the publisher. Exact citations open the legal text directly.

AskNowNYC is not an official NYC service and does not provide legal advice. Its snapshot covers selected provisions on housing, public spaces, city government, and business. Consult the linked publication for current, complete text, including any applicable definitions and exceptions.

## Run locally

Use Node.js 20.19 or newer and npm.

```sh
npm ci
npm run dev
```

The repository includes a generated corpus, so running and building the application does not require re-ingestion. The browser downloads the static index and source text from the site. A natural-language search first shows keyword matches and then refines them with local semantic search. Exact citation lookups can skip the embedding download.

On a WebGPU-capable browser with 16-bit shader support, **Search laws** starts local AI and legal retrieval together. Pressing Enter and selecting a suggested question use the same flow. The first AI search downloads about 900 MB of Qwen model assets and may take several minutes. A reply opens directly beneath the question. It shows search activity and actual model download, cache-loading and GPU initialization progress. Verified plain-English points appear in the same reply, each with a citation that opens its supporting text. The ranked passages can also be opened while the model loads. Select **Sources only** before searching to skip the AI download, or during loading to cancel it. The browser remembers this mode preference and caches public assets, including the separate semantic-search model. Direct citation lookups open the legal text without starting Qwen. If WebGPU is unavailable, the app selects Sources only automatically. AI requires HTTPS or localhost.

## Rebuild the corpus

```sh
npm run ingest
```

Ingestion downloads pinned [BetaNYC JSON](https://github.com/BetaNYC/nyc-charter-laws-rules) and applies a checked-in scope selection to the upstream text. It retains identifiers, citations, source links, and publisher snapshot information. It writes the static artifacts to `public/data`. The first ingestion downloads the public `Xenova/all-MiniLM-L6-v2` ONNX model and runs it on the local machine. Both ingestion and browser query embedding use the same pinned model, q8 inference, mean pooling, and L2 normalization. Indexed vectors are stored as signed 8-bit values and scored by cosine similarity.

The checked-in build contains 300 sections and 1,455 passages. Ingestion verifies the pinned text against the upstream hashes and uses the publisher-derived subdivision offsets to split long sections. It preserves a publisher chapter reference when the upstream structure supplies one. Raw source and model files are cached under `.cache/`. Set `ASKNOWNYC_UPSTREAM_CACHE` or `ASKNOWNYC_MODEL_CACHE` to reuse a separate cache directory. Set `ASKNOWNYC_DATA_DIR` to generate a comparison build without overwriting the served data.

## Test, benchmark, and build

```sh
npm test
npm run evaluate
npm run build
npm run preview
```

The [public Search Performance page](https://asknownyc.web.app/search-performance/) compares BetaNYC’s MCP keyword search with production AskNowNYC hybrid retrieval. The evaluator also runs AskNowNYC’s MiniSearch-only control. It submits the original question to each engine across all three books and scores the expected citation in the first five and ten displayed results. The report lists all 17 questions, including coverage gaps and the two tool checks outside retrieval scoring. The home page starts with everyday examples. Select **Benchmark (14)** in the carousel to try the 14 covered benchmark questions in their original wording. Legal answer accuracy is untested.

The [vendored BetaNYC ranker](evaluation/upstream/betanyc/corpus.ts) is an unchanged copy of `src/corpus.ts` at revision `c12ccc8ff95eb4cb225b0884fe95896c60ae90e4`, copyright 2026 BetaNYC, distributed under the [upstream MIT license](public/data/BETANYC-LICENSE.txt). Evaluation verifies the code and question-set hashes, reconstructs complete sections, and checks them against a SHA-256 fingerprint of the ordered source fields taken during ingestion. It writes those sections to a temporary index and invokes the upstream `searchWithFallback` function through its supported `NYC_LAWS_INDEX_DIR` setting. AskNowNYC ranks the deployed passages and vectors from the same snapshot.

Use `npm run evaluate -- --write` after a corpus or retrieval change, then `npm run build`. The evaluator updates the [human-readable report](evaluation/RESULTS.md) and [downloadable rankings](public/data/search-performance.json). Vite renders `/search-performance/` as static HTML from those results. The page can be shared or read without running search or downloading a model. The unit tests also cover exact citations, hybrid fusion, missing evidence, and invalid source references.

## Firebase Hosting

`firebase.json` serves the Vite `dist` directory with SPA rewrites and static asset caching. `.firebaserc` points to the existing `asknownyc` project. Use Firebase CLI 15 or newer.

```sh
firebase login:list
firebase login
firebase projects:list --account product@pharmachute.com
npm run build
firebase deploy --only hosting --project asknownyc --account product@pharmachute.com
```

Sign in only if the expected account is missing from `firebase login:list`. This is a static Spark-compatible deployment. The project has a Firestore database, which the application does not use. Hosting deployment does not deploy Firestore rules, indexes, or data. No client Firebase SDK or credentials are needed.

## Retrieval, local AI, and privacy

- MiniSearch ranks titles, citations, and legal text in a browser worker. Exact citations are matched against section identifiers. Reciprocal rank fusion combines the keyword and embedding rankings on other questions. For natural-language queries, both methods prioritize up to two passages per section before filling with additional passages from the same section.
- WebLLM runs `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` in a separate browser worker. The 4,096-token context budget includes space for output. The model first selects supporting excerpts from the retrieved passages or abstains. It then explains each selected excerpt in plain English. For schedules with numbered time windows, the worker separates the clauses and preserves their dates, hours and thresholds. It checks numerical values against the original clause and asks the model to verify each point against the selected excerpt. It streams accepted points. The UI independently checks the passage ID and verbatim supporting excerpt before displaying a citation from corpus metadata. A failed check can withhold the answer. These checks do not establish legal accuracy or completeness.
- Residential heat searches use the housing code’s minimum-temperature terminology alongside the original question. The public retrieval report discloses that the winter-heating question was known during development.
- Named-law location lookups can display the title and chapter from source metadata. Answers can cite a supporting subdivision from the top-ranked section even if that subdivision fell outside the ranked results. For sidewalk shed duration questions, the worker prioritizes the permit term when that provision is in the retrieved results. Penalty thresholds alone do not establish a maximum duration.
- The app has no accounts, analytics, question logger, or cloud inference. Workers receive queries within the browser, and the current question is held in page memory. Hosting and model repositories receive requests for public assets. The browser stores public index and model assets for reuse. Official legal references open the publisher’s site.

## Attribution

The legal data and evaluation questions come from [BetaNYC’s NYC Charter, Laws and Rules project](https://github.com/BetaNYC/nyc-charter-laws-rules). The source legal publications come from [American Legal Publishing’s New York City Code Library](https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview). The upstream MIT license applies to BetaNYC’s project. Its data notices describe the publisher’s source and terms separately.

[Upstream MIT license](public/data/BETANYC-LICENSE.txt) · [Upstream provenance and terms](public/data/BETANYC-DATA-SOURCES.json) · [Upstream snapshot metadata](public/data/BETANYC-VERSIONS.json)

The interface uses locally hosted Bricolage Grotesque and DM Sans. Their [Bricolage Grotesque license](public/fonts/bricolage-grotesque-OFL.txt) and [DM Sans license](public/fonts/dm-sans-OFL.txt) accompany the distribution.

The [streetscape illustration](src/assets/corner-print.webp) was created for AskNowNYC with the built-in ImageGen tool. The prompt was “Original wide editorial risograph print for AskNowNYC. A diagonally viewed New York neighborhood street corner with brick fire escapes and a rooftop water tower, distant skyline, a few small pedestrians and a bold graphic subway entrance globe in the foreground. Restrained two-ink screenprint, deep pine green shadows and electric chartreuse highlights, cream paper, grainy halftone, confident cropped composition, architectural forms clear at small size. Fill the frame edge to edge, landscape 3:2. No lettering, logos, border or watermark.”
