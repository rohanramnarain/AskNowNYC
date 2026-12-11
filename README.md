# AskNowNYC

AskNowNYC helps residents find and read New York City law. It searches a versioned snapshot in your browser, shows the legal text, and can explain supported provisions in plain English with clickable citations. It is an independent experimental project and does not provide legal advice.

## Around your block preview

The main search field also looks up public records. Choose **Around your block** and try `375 Greenwich St, Manhattan`, or enter a covered community district. A confirmed address within SLAM coverage can serve as the map center even if there is no activity record at that address. Records include pending liquor applications, active liquor licenses, cannabis licenses and registrations, approved outdoor dining, and permitted street events. The address view shows an interactive map with real street lines and names from NYC Open Data. Select a pin to see the businesses or licenses there and jump to their source cards. Mapped results use an approximate 1,000-foot straight-line radius. Street events are listed for the whole district because the source does not supply event coordinates. Every card links to a publisher record or dataset.

The December 10, 2026 snapshot contains 4,780 district listings from BetaNYC’s SLAM and public data partners. It covers Manhattan districts 1 and 6, Bronx district 2, and Brooklyn districts 1, 4, and 9. Statuses reflect the dated snapshot. Addresses, selected districts, and filters stay in the browser. The lookup downloads a fixed same-origin snapshot and the address map downloads a separate street file. Neither needs a language model, remote geocoder, or map tiles. [SLAM coverage](https://slam.beta.nyc/about/) · [Record provenance](public/neighborhood/SLAM-PROVENANCE.json) · [Street provenance](public/neighborhood/SLAM-STREETS-PROVENANCE.json)

```sh
npm run ingest:neighborhood -- --offline
npm run ingest:neighborhood-streets -- --offline
```

Use `--offline` to reproduce both assets from raw files in `.cache/slam-neighborhood`, or `--refresh` with each command in the same order to download new data. The second command reads the activity snapshot to scope its City Centerline queries. Each importer records source update times and SHA-256 hashes in its provenance notice. `ASKNOWNYC_SLAM_CACHE` and `ASKNOWNYC_SLAM_STREETS_CACHE` select the input caches. `ASKNOWNYC_SLAM_OUTPUT` selects the shared output directory.

## District maps preview

Ask “Which City Council district covers 375 Greenwich St, Manhattan?” or choose **District maps** and try “Map Brooklyn Community Board 4.” The result opens a map under the same question field. Switch layers to see overlapping areas at a mapped point, choose any region by name, or zoom out to the citywide view.

The compact NYC Department of City Planning snapshot contains five boroughs, 59 community districts, 51 City Council districts, 78 police precincts, and 32 school districts. The shapes use DCP release 26c. NYC addresses, district names and numbers, and latitude and longitude work citywide. The map uses simplified shoreline geometry, and near-edge lookups direct readers to the publisher for exact assignment. School districts describe administrative boundaries. The browser downloads fixed same-origin files and runs the lookup without a model, third-party tiles, or a remote geocoder. [Source and build provenance](public/boundaries/PROVENANCE.json) · [BetaNYC’s Boundaries Map](https://boundaries.beta.nyc/)

```sh
npm run ingest:boundaries -- --offline
```

Use `--refresh` to fetch the latest City datasets. `ASKNOWNYC_BOUNDARIES_CACHE` and `ASKNOWNYC_BOUNDARIES_OUTPUT` override the default input cache and output paths.

## Address autocomplete

Start a question such as “What’s licensed near 375 Greenw” to open address suggestions beneath the question field. Selecting one keeps the rest of the sentence and leaves submission to the reader. Each choice shows its borough and available ZIP. A fully typed address can resolve on submit, and multiple exact matches ask the reader to choose. **See district map** and **See nearby records** switch views using the resolved point. SLAM distinguishes a recognized address outside its six districts from a covered search with zero records and can still open the district map for that location. If the address index fails to load, the suggestion panel offers a retry in place.

The address worker searches 967,870 official OTI NYC AddressPoint records in a fixed 7.3 MB compressed asset. The browser downloads it on the first address lookup and can reuse the file from cache. The URL is the same for every query. No API key, model, remote geocoder, or user address transmission is required. The index can miss new, alternate, or interpolated addresses. [Address source and provenance](public/addresses/manifest.json)

```sh
npm run ingest:addresses -- --offline
```

The importer rebuilds from `.cache/addresses/oti-20260707.csv`. It can fetch the source when the cache is missing and requires the pinned input SHA-256. `--refresh` re-downloads and checks that same revision. `ASKNOWNYC_ADDRESSES_CACHE` and `ASKNOWNYC_ADDRESSES_OUTPUT` override the paths.

## Status on December 1, 2026

The November 27 snapshot has **1,095 sections with full text** and **5,630 passages**. A separate catalog has **22,637 title and citation records** across the NYC Charter, Administrative Code, and Rules. The full-text selection includes housing, sanitation, waste collection, street use, traffic, parks, noise, local government, consumer and worker protections, and business. Exact citations outside the full-text selection can open the publisher’s version through the catalog. The catalog contains reference metadata and supplies no passages to the model.

The snow-clearing and window-guard summaries now come directly from the applicable clauses. The snow summary preserves the overnight pause and the frontage and frozen-pavement exceptions. The window-guard summary preserves the duty to honor a written request and the fire escape and required-exit exceptions. Off-leash hours, overnight apartment heat, park idling, and sidewalk shed permits and renewals also use source-backed summaries. A changed or missing clause withholds its summary. The reply can still show source text and publisher links.

## December 3 retrieval update

Exact citations now bring the requested subdivision to the top when it is separately indexed. When the same number refers to several laws, the reply shows the matching indexed sections and relevant publisher links. The collection panel reports full-text coverage by book. The November 27 snapshot has full text for 1,095 of the 16,694 text-bearing sections in the source indexes. See the [coverage audit and next expansion candidate](docs/b2-corpus.md).

The default remains hybrid search. When the browser reports that Data Saver is on, AskNowNYC uses the keyword index and available rule summaries without starting model downloads for that question. Exact citations use the local catalog and passages without loading the semantic model or building the keyword index. [Device profile](evaluation/pilot/retrieval-device-profile.md)

## December 4 answer update

The reply can ask for a fact that changes which rule applies, such as where a vehicle was idling. Adding that detail runs a fresh search for the current question. When the evidence falls short, the reply can still show relevant sources or say there is too little evidence to answer. A legal citation outside the full-text selection can still lead to the publisher.

Known rules with verified summaries lead with the answer and put a clickable citation beside it. In the general answer path, AskNowNYC ranks the operative clauses and uses Qwen to check the words that answer the question. The reply preserves the selected clause's subjects, requirements, conditions, and exceptions. The worker can ask for a missing fact on its own when a retrieved clause makes that fact relevant. The question then includes a citation that opens and highlights the legal text. A genuine clause can still be incomplete or inapplicable to a particular situation. The [B3 evaluation](evaluation/b3/README.md#source-conditions-and-clarifications) records answer, clarification, and abstention outcomes separately from retrieval.

## December 5 accuracy update

Questions that name a section or subdivision now keep answer evidence within that citation. The reply can withhold an answer when the named text does not resolve the question. Reviewed summaries account for off-leash location exclusions, the conditions that limit overnight heat, and the notice required for a private-driveway tow. Window-guard answers withhold conclusions about explicitly one- or two-unit buildings when the retrieved law concerns multiple dwellings. [Accuracy checks and replay instructions](evaluation/b3/README.md#accuracy-and-continuation-check)

One reviewed follow-up carries a cited condition into the next local search. For the electronics collection fee rule, the app can apply a clear reply to the exact verified clause. If the reader's reply leaves the agreement or eligibility uncertain, the app preserves those conditions or withholds a conclusion. The general model path still needs broader coverage and independent legal review.

## December 6 answer update

The app now has source-backed summaries for cash bill denominations, public drinking at permitted events, and the replacement deadline for a defective carbon monoxide detector. Answers can cite the precise paragraph when their highlight is within a single paragraph of a combined passage. The weekend-repair follow-up applies a verified distance to the law’s threshold and withholds a conclusion when the distance is uncertain. [Fresh browser results and replay](evaluation/b3/README.md#december-6-fresh-holdout)

A broader browser evaluation covers everyday questions involving housing notices, parking exceptions, noise, sanitation, and consumer and workplace rules. For reviewed scenarios the app can ask for one controlling fact and attach the exact clause before the reader responds. It checks the supplied detail against the verified rule and withholds conclusions that it cannot verify. [Everyday-question evaluation](evaluation/b3/README.md#everyday-questions-and-exceptions)

## Architecture and privacy

- A local Node ingestion script checks source checksums and uses the publisher-derived subdivision structure to split legal text. Each passage retains its book, citation, source identifier, publisher link, and snapshot date. The build preserves available cross-references, provenance, and upstream license notices. These notices are available through **Sources & coverage** on the site and accompany the generated files in `public/data`.
- The search worker matches exact citations and ranks text with MiniSearch and MiniLM. It combines the keyword and semantic results with reciprocal rank fusion. It can include additional text from a matched subdivision and direct cross-references that are present in the full-text index. The build and browser use the same pinned MiniLM model, mean pooling, and normalized embeddings. The browser falls back to keyword search if embeddings cannot load.
- The reply uses a source-backed rule summary, a citation lookup, or a request for a missing fact where appropriate. **Qwen2.5-1.5B-Instruct** runs in a separate WebLLM worker with 4-bit weights and a 4,096-token context. It selects short passages and can write a plain-English explanation for narrowly supported rules. General replies use the selected source wording with limited wording substitutions. The interface verifies every displayed citation against retrieved text. A skipped or failed check can withhold a reply even when search found the correct law.
- **Search laws** starts the model automatically when a matching question and source support local generation. The first model load downloads about 900 MB and needs HTTPS or localhost, WebGPU, and 16-bit shader support. You can select **Sources only** to read the text. **New question** clears the previous reply and returns focus to the input. A loaded model can serve the next question with fresh context.
- Search, rule summaries, and model inference run on the device. Hosting and model repositories serve public files. The browser caches those assets for reuse. The app has no accounts, analytics, question logs, hosted inference, or database. Questions are held in browser memory. Clicking a publisher link opens that external page.

## Setup and build

Requires Node.js 20.19 or newer and npm.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

The checked-in corpus is ready to use. The production build writes to `dist/`. To inspect an answer without downloading the large model, try the snow or window-guard example, or select **Sources only** before searching.

## Rebuild the corpus

```sh
npm run ingest
npm run evaluate -- --write
npm run build
```

Ingestion fetches pinned legal data and model assets, verifies the source files, computes embeddings locally, and writes the versioned passage text, vectors, citation catalog, and manifest. Source and embedding assets are cached in `.cache/`. Set `ASKNOWNYC_UPSTREAM_CACHE` and `ASKNOWNYC_MODEL_CACHE` to reuse downloaded inputs. Set `ASKNOWNYC_DATA_DIR` to build into a separate output directory. The manifest records asset checksums and is activated after the asset files are complete. See the [rebuild and rollback steps](docs/b2-corpus.md#rebuild-and-roll-back). Refresh the benchmark report after changing the corpus or ranking implementation.

## Evaluation

```sh
npm test
npm run evaluate
npm run evaluate:new
npm run evaluate:pilot -- --split=all
```

The [100-question engineering pilot](evaluation/pilot/README.md) compares exact citation lookup, keyword-only search, vector-only search, full hybrid, and lexical-shortlist reranking. The runner uses cached MiniLM files with network access disabled. The pilot keeps evidence retrieval and answer quality as separate measurements.

The [public retrieval comparison](https://asknownyc.web.app/search-performance/) uses the original annotated questions and the same indexed legal text across search methods. The December 1 run found all 14 in-scope targets in the top five with hybrid search. The report gives the ranked citations, denominators, and coverage gaps.

The [30 new prompts](evaluation/new-questions.json) were frozen for a separate run. They include new topics and paraphrases and are outside the homepage examples. Of 24 prompts scored for passage retrieval, keyword search found 17 in the top five and 19 in the top ten. Hybrid found 20 in the top five and 24 in the top ten. Both catalog-only citations resolved, and all four out-of-scope prompts stopped at sources. The evaluator prints the fixture hash, per-question ranks, and answer path. This was a small developer-authored set.

Earlier local inference runs retrieved the right law for off-leash hours and overnight heat but sometimes withheld the answer. Both questions now use source-backed summaries that lead with the rule and link to the controlling text. The evaluator preserves the original question set and accepts those summaries when they cite the annotated authority. Regression tests check both off-leash time windows and the owner-control requirement, the heat-season dates, and the difference between indoor and outdoor temperatures. Broader legal correctness and completeness require independent review.

## Deploy

`firebase.json` serves `dist/` through Firebase Hosting with static asset caching and SPA routing. The Search Performance page also has a static HTML entry. Use the Firebase CLI with an account that already has access to the project.

```sh
firebase login
npm run build
firebase deploy --only hosting --project asknownyc
```

## Remaining work

- Expand full text in focused, measurable releases. Add definitions and exceptions from linked sections and label the coverage of each release.
- Verify effective dates and amendments before refreshing the corpus. Record the source version supporting each answer, including cases involving amended and future-effective provisions.
- Grow the evaluation with independently reviewed legal scenarios. Score citation support, required exceptions, appropriate abstention, and answer completeness. Compare local models on the same evidence and measure time and memory on real phones.
- Test the complete search, citation, and new-question workflows with screen readers and residents. The current interface includes keyboard navigation, loading announcements, and focus restoration.
