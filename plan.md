# AskNowNYC + BetaNYC Law Reader — Engineering Plan

**Prepared:** December 2, 2026  
**Status:** Proposed, independent development roadmap; not an approved BetaNYC project.  
**Project owners:** AskNowNYC — Rohan Ramnarain and Marilyn Echeverria; BetaNYC retains ownership and approval authority over Law Reader.  
**Purpose:** Give Codex an incremental, test-driven plan for improving AskNowNYC, contributing WebMCP to Law Reader, and investigating a privacy-preserving connection between them.

**Current work, December 12, 2026.** Part 1 remains active. The Law Reader WebMCP contribution shipped through #105 and G1 is complete. AskNowNYC’s Firebase release includes the parking, sanitation, and worker-rights fixes and the shared About content on the homepage and Search Performance page. The 36-case law suite passed on the production build locally, and four representative cases passed on the live site. B3 remains open for independent review and coverage on unseen questions. B4’s broader device and accessibility audit is pending. [Latest release](#current-release) · [B3 remaining work](#b3--on-device-evidence-and-answer-reliability)

**December 2 baseline.** P0 and A1–A3 were completed locally. The Law Reader branch passed the full browser suite and both tools ran through Chrome DevTools. [Engineering progress](docs/engineering-progress.md)

**December 3 update.** B1 is complete as an internal engineering pilot. The [100-case benchmark](evaluation/pilot/README.md) separates retrieval from answer quality and preserves the public report. B2 is next in Part 1. Independent legal review remains required before making public answer-accuracy claims.

**G1 update, December 3, 2026.** Submitted [draft PR #101](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/101) from the owner's fork against BetaNYC's `main`, linked to [issue #70](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70).

**G1 complete, December 10, 2026.** BetaNYC merged the two original WebMCP commits with their authorship preserved through [PR #105](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/105), completed [issue #70](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70), and closed the superseded draft. The maintainer added the requested docs and repaired a browser-test timing issue. BetaNYC also completed the separate Chrome origin trial through [PR #109](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/109). The maintainer recorded March 29, 2027 as the token expiry. [Origin-trial closeout](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/103#issuecomment-7602666459)

**B2 update, December 3, 2026.** Local retrieval work is complete. Full hybrid stays the default. Exact lookups now prioritize subdivisions and surface ambiguous catalog matches. Data Saver can use keyword search and rule summaries without model downloads. The [B2 benchmark](evaluation/pilot/README.md#b2-search-comparison) and [coverage audit](docs/b2-corpus.md) record the results and next corpus candidate. B3 is next in Part 1.

**B3 update, December 4, 2026.** Added direct cited rule summaries, inline clarification, and explicit abstention. The final on-device Chrome replay gave 4/15 complete answers, asked 2/5 expected follow-ups, and withheld legal claims on 6/6 abstention cases. Four replies still surfaced noncontrolling clauses. B3 stays open for applicability and clarification. [B3 evaluation](evaluation/b3/README.md)

**B3 follow-up.** The final build replayed 53 prior questions and ran a separate nine-question blind check entirely on device. On the original 26 cases, complete answers rose from 4/15 to 8/15 and useful follow-ups from 2/5 to 5/5. The 27-question comparison fell from five wrong-clause replies to one, with complete answers falling from 3/14 to 2/14. On the nine-question blind set, complete answers rose from 0/4 to 1/4 and wrong-clause replies fell from three to zero. Neither fresh comparison produced a useful follow-up. B3 remains open for broader answer and clarification coverage. [Measured comparisons](evaluation/b3/README.md#second-improvement-pass)

**B3 source-backed follow-ups, December 5, 2026.** The local worker now verifies candidate missing facts against the retrieved law and cites the condition next to the follow-up. The 17-question replay improved from 3/8 to 6/8 complete answers and from 0/5 to 1/5 useful follow-ups. The nine-question transfer set improved from 3/4 to 4/4 complete answers and kept one complete conditional reply but produced no useful follow-ups. A post-test jurisdiction fix changed the sole noncontrolling reply on the transfer set to an abstention. B3 remains open for broader follow-ups and resolution after the reader supplies a detail. [Browser comparisons](evaluation/b3/README.md#source-conditions-and-clarifications)

**B3 accuracy pass, December 5, 2026.** Added wrong-jurisdiction and wrong-section checks, more complete exceptions in reviewed summaries, and a local continuation tied to the verified clause. The nine-question fresh comparison matched the archive at 2/5 complete answers, 0/2 useful follow-ups, 2/2 appropriate abstentions, and one wrong-clause reply. The repaired replay gave 3/5 complete answers, one valid conditional reply, 2/2 appropriate abstentions, and zero wrong-clause replies. Both electronics-fee continuations now give cited answers. [Accuracy comparison and replay](evaluation/b3/README.md#accuracy-and-continuation-check)

**B3 fresh holdout, December 6, 2026.** On five independently authored questions, the prior build returned 0/3 complete answers, asked 1/1 useful follow-up without applying the supplied fact, and correctly abstained on 1/1 out-of-scope question. The repaired local Chrome replay gave 3/3 complete answers with the controlling citations, retained the follow-up, and applied the exact distance threshold. It withheld rulings for the out-of-scope question and the additional ambiguous-distance probe. All four in-scope authorities ranked first in both runs. The 17-case regression and its electronics-fee continuation reproduced the previous build’s behavior. [Fresh results and replay](evaluation/b3/README.md#december-6-fresh-holdout)

**B3 everyday questions, December 6, 2026.** Froze 24 independently authored cases. The previous build gave 0/9 complete answers, 0/12 useful clarifications, and three noncontrolling replies. On the same questions the repaired local Chrome build gave 9/9 complete answers, asked 12/12 cited follow-ups, and applied all 12 supplied details. Both withheld conclusions on 3/3 out-of-scope cases. The replay gave zero noncontrolling replies. A separate five-question transfer check exposed further misses, then verified repairs for threshold boundaries, a fact already supplied, and a missing unit count. The final build reproduced 22 earlier cases and made zero external or non-asset requests. [Everyday evaluation](evaluation/b3/README.md#everyday-questions-and-exceptions)

**B3 general answer path, December 6, 2026.** Added a bounded second check for conditions in retrieved subdivisions, a separate applicability check, and a shared way to apply an explicit yes/no reply or matching measurement to the cited condition. On eight frozen questions the release withheld all eight. This removed two noncontrolling replies and one incomplete conditional excerpt from the baseline, with no gain in complete answers or useful follow-ups. Four of five earlier cases retained their results. The weekend-repair question lost its follow-up in the release run. Keep B3 open for completeness and follow-up recall. Deployed Hosting and verified that the live pages and workers match the tested build. [General-path results](evaluation/b3/README.md#general-answer-path)

**B3 general evidence repair.** Restored the weekend-repair clarification by removing a nested distance fragment from the condition options. Chrome verified the opened citation and the answer after the reader supplied exactly 300 feet. Six of seven in-scope cases already had all required passages. Later failures included conditions dropped during extraction, duties assessed without their cross-referenced exception, and controlling text that lost a slot in the model shortlist. The bounded fallback supplied the controlling legal text for all three direct cases with no wrong citations. All four missing-fact cases still withheld. The live-record control correctly abstained. Five earlier cases passed, with both the weekend question and its cited continuation verified. [Repair replay](evaluation/b3/README.md#evidence-repair-replay)

**B3 follow-ups from source structure, December 10, 2026.** Added shared checks for timing requirements, document alternatives, defined categories, and duties assigned by cross-reference. The search worker preserves the relevant source IDs for the continuation and the reply rechecks the exact clauses before applying the supplied fact. In local Chrome WebGPU, the four previously missed cases produced 4/4 useful cited follow-ups and 4/4 direct answers with governing citations. The weekend-repair follow-up and four earlier outcomes carried over. The ambiguous Open Street detail withheld a conclusion. All browser runs recorded zero external or non-asset requests. The 251 tests and production build passed. Next, test unfamiliar laws and question phrasings, separating wrong citations, incomplete answers, and appropriate withholding. [Cited follow-up replay](evaluation/b3/README.md#cited-follow-up-replay)

**B3 fresh-law transfer, December 10, 2026.** The unchanged build retrieved the governing sections in the first five results for 12/12 in-scope questions and supplied every expected clause in ranked or related passages. The first blind run gave 0/6 complete direct answers and 0/6 useful follow-ups. It showed two governing excerpts and one incomplete conditional excerpt, with 3/3 displayed citations opening the correct text. No continuation was offered. It abstained on both controls. Chrome hardware WebGPU used cached assets over loopback with zero external or non-asset requests. The 251 tests and the production build passed. B3 remains open. Trace clause selection and missing-fact decisions before adjusting retrieval or adding more examples. [Fresh-law benchmark](evaluation/b3/README.md#december-10-fresh-law-transfer)

**Same-page neighborhood preview, December 10, 2026.** Added public record lookup to the AskNowNYC composer. The local preview imports 4,780 listings from six community districts in BetaNYC’s SLAM snapshot, uses an approximate 1,000-foot radius for mapped addresses, and labels street events as district-wide. The map plots the displayed mapped records without external tiles. Desktop Chrome and iPhone 14 emulation verified the local map, filters, publisher destinations, a second lookup while offline, and the return to a cited legal answer on the same page. Each browser requested one fixed snapshot file and made zero external requests during the loopback test. The build and 255 tests passed. The 40-second demo is ready for private feedback. [Setup and coverage](README.md#around-your-block-preview) · [Demo](<AskNowNYC - Around the block demo.mp4>)

**Neighborhood street map and standalone SLAM demo, December 10, 2026.** The map now shows names and geometry from the City’s Street Centerline, marks the searched address, and opens the corresponding source card from each pin. Desktop Chrome and iPhone 14 emulation verified the map labels and the pin-to-record interaction. The lookup and map assets loaded over loopback with zero external requests. All 260 tests and the production build passed. The separate demo covers the SLAM search, public-record pin, dining filter, and district-wide events. [Street provenance](public/neighborhood/SLAM-STREETS-PROVENANCE.json) · [Standalone demo](<AskNowNYC - SLAM neighborhood demo.mp4>)

**SLAM quality pass, December 10, 2026.** Fixed overlapping mobile pin targets, focus on the opened record choices, and matching spelled-out numbered streets. Tightened routing for legal questions and explicitly out-of-city addresses. Chrome verified 18 address views and 18 district lists across all six districts at desktop, 390px, and 320px widths. Verified keyboard Escape and focus restoration, warm offline lookup, retry after a failed record download, and record cards after a failed map download. SLAM requested no model assets. A separate legal query invoked Qwen on hardware WebGPU and opened its cited passage. The scope of this check was the local build. All 261 tests and the production build passed. The recut standalone demo opens on a tighter street view and shows liquor, outdoor dining, cannabis, and district-wide events. [Polished demo](<AskNowNYC - SLAM neighborhood demo.mp4>)

**District maps preview, December 10, 2026.** Added automatic district-question routing and a District maps mode to the existing composer, inspired by BetaNYC’s Boundaries Map. The local worker uses a reproducible Department of City Planning 26c snapshot with 225 regions across borough, community district, City Council, police precinct, and school district layers. Maps highlight a named district or compare overlaps for an indexed location. District and coordinate searches are citywide. Address lookup reuses the six-district activity index. The worker withholds a layer’s assignment near a simplified edge. Desktop and phone-width Chrome verified layer switching, the borough overview, the native region picker, and local asset requests. All 267 tests and the production build passed. The 32.5-second standalone demo is ready for feedback. [Setup and coverage](README.md#district-maps-preview) · [Demo](<AskNowNYC - NYC district maps demo.mp4>)

**On-device address autocomplete, December 11, 2026.** Suggestions open for an address fragment inside the question and replace only that fragment when selected. Exact addresses can resolve at submission. Ambiguous matches show each borough and ZIP. District maps use the confirmed point citywide. SLAM verifies coverage against community district polygons and identifies valid addresses outside its six districts. The July 2026 official NYC OTI AddressPoint index has 967,870 points across five boroughs in one fixed 7.3 MB gzip asset. The full PAD-derived candidate was 18.8 MB and included ranges and aliases. The OTI asset is smaller and may omit alternate or newer addresses. Offline ingestion reproduced it byte for byte. [Implementation and coverage](README.md#address-autocomplete)

Chrome at desktop, 390 px, and 320 px verified keyboard and touch selection, preservation of surrounding text, both map flows, exact-address ambiguity, and warm offline suggestions. It made one fixed address asset request per fresh context and zero external or model requests. On loopback, the first suggestion appeared in about 0.8 seconds and warmed suggestions appeared in 183–192 milliseconds, including the 140-millisecond input delay. A separate spot check using five public addresses and GeoSearch found the same street address and borough, with points 14–26 meters apart. The publishers disagreed on the Queens Borough Hall ZIP. Both found the Brooklyn and Manhattan matches for 209 Centre Street. All 280 tests and the production build passed. [Input provenance and checksum](public/addresses/manifest.json)

**Address-to-map quality pass, December 11, 2026.** SLAM and District maps now pass the same resolved point both ways in the existing composer. A confirmed address outside SLAM coverage can still open a district map. If the address index fails to load, the reader can retry from the suggestion panel and keep the draft and caret. Explicit out-of-city qualifiers block matching NYC street names. A street direction stays part of the address, and edits that change the selected address clear its saved point. Pressing Search with a partial address inside a sentence retains that fragment and opens the matching choices. The production build and all 289 tests passed. Chrome 158 at 1440, 390, and 320 px verified both transitions around covered and uncovered addresses without another geocode, external or model requests, or a route change. The browser also verified recovery from forced download failures, separate North and South Conduit Avenue locations, rejection of an NJ address, and the mid-sentence flow by mouse and touch. The updated experience is in local preview. [Address autocomplete and coverage](README.md#address-autocomplete)

**Production address and map rollout, December 11, 2026.** Deployed to [AskNowNYC on Firebase Hosting](https://asknownyc.web.app/). An extra production test found that a partial street name could consume the words “next weekend” when a reader picked a suggestion. The replacement now stops at the current token for unfinished streets without a recognized suffix or qualifier. Rebuilt and redeployed after all 294 tests passed. The live homepage, app and map workers, address index, map snapshots, and Search Performance page matched the corrected build byte for byte.

Chrome 158 at 1440 × 960, 390 × 844, and 320 × 680 verified mid-sentence address selection and the round trip from nearby SLAM records to the district pin and back. The three worker lookups used identical coordinates. Page requests were fixed same-origin asset GETs with no question, address, or coordinates, and no model requests. In a separate 390 × 844 run, the loaded page resolved a different public NYC address, preserved “next weekend,” and switched both maps after the browser went offline with zero HTTP requests.

**Product direction update, December 11, 2026.** The current release candidate uses deterministic civic operations. The Qwen-era B3 runs below remain historical. Reviewed rules, verified continuations, exact citation lookup, and MiniSearch with optional MiniLM are retained. Questions without a verified conclusion can still show related legal text. The initial registry connects the existing four law and map operations to suggestions and typed requests. Confirmed place context can be reused across maps and cleared from the composer. A “last year” request shows dates available in the SLAM snapshot and distinguishes missing historical coverage from a filtered zero. The existing Firebase release remains live while this candidate is reviewed. [Implementation and extension guide](README.md#add-a-supported-operation)

All 294 baseline tests passed before edits. The candidate passed 311 tests, the production build, and a full benchmark regeneration after removing WebLLM from the lockfile. All original ranked results were reproduced. Chrome 158 exercised Data Saver at 1440 px, MiniLM failure at 390 px, and cached MiniLM hybrid retrieval at 1440 px, all without `navigator.gpu`. It checked cited heat and off-leash summaries, the electronics-fee continuation, citation highlighting, ranked and related sources, address ambiguity, map handoffs, “same address,” and “last year.” The browser loaded only fixed loopback assets for these checks and created no generative worker. The bus-lane sign and air-conditioned store penalty questions from the December 10 transfer set now show their governing passages and related subdivisions without a direct answer. [Browser checks](scripts/check-deterministic-browser.mjs) · [Retrieval results](evaluation/RESULTS.md)

**BoardStat pilot scope.** Verify the data export, stable district identifiers, metric definitions, and period coverage. Add one registry adapter for a versioned district metric with a source link and a missing-data state. Keep independent BetaNYC integration work open.

**BoardStat export verified, December 11, 2026.** The published manifest was built at `2026-12-11T10:40:38Z`. BoardStat assigns geolocated 311 requests to NYC Planning’s 26c community district lines. Its 59 standard district IDs matched the local 26c map exactly. The snapshot excludes 12 Joint Interest Areas and requests without a district assignment. The export starts in January 2020 and the newest request in the source was created December 9, so the pilot covers the 83 completed calendar months through November 2026. Brooklyn Community District 4 (`304`) had 5,143 requests created in October 2026 in the monthly aggregate and in the independent detail-file count. [Publisher methodology](https://www.beta.nyc/boardstat/glossary.html) · [BoardStat comparison](https://www.beta.nyc/boardstat/district.html?geo=cd&id=304&start=2026-10-01&end=2026-10-31)

**BoardStat pilot implemented locally, December 11, 2026.** The existing chat and examples now support `boardstat.monthly_requests`. The reply asks for the district or month when missing, can reuse a verified mapped community district when asked for the same district, and links the result to the filtered BoardStat page. The 29,164-byte snapshot `61c4f619b03f360a` contains only district-month counts, with no missing cells in the 59 × 83 grid. All generated files reproduced byte for byte from the cached inputs, including the upstream data license. The production build and 358 tests passed. Chrome at desktop, 390 px and 320 px verified one fixed same-origin data download, offline reuse, missing-date and missing-district prompts, retry, zero versus missing fixtures, and rejection of delayed results after clearing or opening a map. [Setup and coverage](README.md#district-311-counts) · [Versioned provenance](public/boardstat/PROVENANCE.json)

**BoardStat live on Firebase, December 11, 2026.** Released with `firebase deploy --only hosting --project asknownyc` after the production build and all 358 tests passed. The public homepage, app bundle `home-CWZw0QLY.js`, BoardStat snapshot `61c4f619b03f360a`, provenance, license, and Search Performance page matched the build byte for byte. Chrome 158 returned 5,143 for the typed Brooklyn Community District 4 question for October 2026 at desktop 1440 × 900 and mobile touch emulation 390 × 844. Before the citation click, each run made ten static same-origin GETs, including one fixed BoardStat snapshot request. No question text appeared in the request URLs, bodies, or headers. The clicked citation opened BoardStat’s Brooklyn CD 4 page with the October dates and without an AskNowNYC referrer. After the published assets loaded, a separate mobile run returned 4,326 for November with the network turned off and no HTTP requests. [Live AskNowNYC](https://asknownyc.web.app/) · [Verified citation](https://www.beta.nyc/boardstat/district.html?geo=cd&id=304&start=2026-10-01&end=2026-10-31)

**Community board budget export verified, December 11, 2026.** BetaNYC’s published CSV matched its pinned repository revision `87270b49aca5edc440fefd61aa17fb019cb9443a`. It covers 59 community boards and FY2017 through FY2027. The City’s June 30, 2026 Expense Budget rows and FY2027 adopted budget book both match Brooklyn Community Board 4’s $349,003 adopted total and three published units. The budget agency number is 474 and the DCP district ID is 304. The local pilot uses adopted expense figures. [BetaNYC’s board page](https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474) · [City budget book, page E-115](https://www.nyc.gov/assets/omb/downloads/pdf/adopt26/adopt26-expreso.pdf#page=118)

**Community board budgets implemented locally, December 11, 2026.** The existing chat and example carousel now support `budget.community_board_adopted`. The reply shows the adopted total and appropriation units with links to the board in BetaNYC’s explorer and the exact City release. It asks for a missing board or fiscal year. A request for the same board can reuse the current BoardStat or budget reply, or a saved district map. The versioned snapshot `4dae4d8a6bed080b` has 649 board-year budgets in one 140,925-byte JSON file. Both fresh and offline ingestion reproduced it byte for byte. The production build and 390 tests passed. Chrome desktop and 390 px and 320 px touch emulation verified the total and breakdown, keyboard focus, and offline reuse of the fixed same-origin asset. Both source links opened the checked Brooklyn Community Board 4 figures. [Setup and coverage](README.md#community-board-adopted-budgets) · [Versioned provenance](public/community-budget/PROVENANCE.json)

The integrated browser check passed the BoardStat-to-budget follow-up without sending query text. Holding the budget snapshot response until after **New question** or a switch to District maps did not restore a stale budget reply. A warmed budget lookup worked offline with zero further requests.

**Community board budgets live on Firebase, December 11, 2026.** Released the `0644f91` build to Firebase Hosting after all 390 tests passed. The live homepage, app bundle `home-BLQgfwB3.js`, budget snapshot `4dae4d8a6bed080b`, provenance, license, BoardStat snapshot, and Search Performance page matched the built files byte for byte. Chrome 158 at desktop 1440 × 900 and mobile touch emulation 390 × 844 returned $349,003 for Brooklyn Community Board 4’s FY2027 adopted budget, with all three expense categories. Each layout made ten fixed same-origin GETs before the first citation click, including one budget snapshot request. No question text appeared in request URLs, bodies, or headers. Both citations opened with HTTP 200 and no AskNowNYC referrer. BetaNYC’s page showed the correct board and FY2027 row. NYC Open Data returned the three amounts from the June 30, 2026 release for budget agency 474. After loading the snapshot, a separate mobile run returned $286,946 for FY2017 offline with zero additional requests. [Live AskNowNYC](https://asknownyc.web.app/) · [BetaNYC’s board page](https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474) · [Release provenance](public/community-budget/PROVENANCE.json)

**Urban Heat data verified, December 11, 2026.** All 195 area names and scores agree between the NYC Urban Heat Portal’s public export and pinned production CSV. The 2025 release uses 2010 Neighborhood Tabulation Areas and the publisher’s unweighted NYC average is 3.0 out of 5. The Portal offers the data for download and analysis. The chat downloads the CSV directly from the publisher’s pinned repository URL, with no reader inputs and with byte verification and local caching. The app bundles a separate, Apache-2.0-licensed map derived from City Planning’s 24c geography through NYC Health, with all 195 area codes matched. Both fresh and offline map ingestion produced the same SHA-256 `1ac89094da0e5c20a39facd4f23152581d8d1010bc3f19a1f41550ecc6c82d8a`. [Publisher download page](https://urbanheat.nyc/#/download) · [Data provenance](public/urban-heat/PROVENANCE.json)

**Urban Heat implemented locally, December 11, 2026.** The existing chat answers with a historical neighborhood score and NYC comparison, followed by the cited source and a map with the matched area and address pin. Chrome 158 checked five public addresses at desktop 1440 × 960 and mobile touch emulation 390 × 844. The borough fixtures returned 3.4 in Manhattan, 3.8 in the Bronx, 3.0 in Brooklyn, 4.4 in Queens, and 2.0 on Staten Island. The browser verified address suggestions inside a question, keyboard and tap selection, missing-address clarification, and withholding a score near a mapped edge. The publisher citation opened with HTTP 200. Each cold session made one fixed publisher GET without a body, referrer, or credentials. No question or address appeared in network requests. A warm same-address lookup worked offline with zero requests. The production build and all 407 tests passed. A Firebase release is a separate step. [Feature and setup](README.md#outdoor-heat) · [Browser regression](scripts/check-deterministic-browser.mjs)

The address worker now accepts both Firebase’s downloadable gzip file and Vite preview’s HTTP-compressed TSV. The featured Manhattan question returned 3.4 with a visible map and no horizontal overflow in the unmodified Vite preview at 360 px.

**Urban Heat live on Firebase, December 11, 2026.** Released the build with `home-BqTnXAHC.js` to Hosting after all 407 tests passed. The public homepage, app bundle, neighborhood geometry, provenance, license, and address index matched the built files byte for byte. Desktop Chrome 158 at 1440 × 960 verified address autocomplete inside the question and all five maps and scores. Manhattan returned 3.4, the Bronx 3.8, Brooklyn 3.0, Queens 4.4, and Staten Island 2.0. A near-edge address withheld a score. The source opened in a new tab with HTTP 200 and no referrer. Before the click, Chrome made 13 static same-origin GETs and one fixed publisher CSV GET. It sent no question or address. The warmed lookup worked offline with zero further requests. Urban Heat, SLAM, and District maps share the browser-local City AddressPoint lookup. BoardStat and budgets use district IDs. [Live AskNowNYC](https://asknownyc.web.app/) · [Address source](public/addresses/manifest.json)

**Queens mailing address format fixed locally, December 12, 2026.** The shared address matcher now accepts compact Queens house numbers and keeps the indexed hyphen in its suggestions. The question parser retains recognized postal localities and ZIP codes when matching, and selecting a suggestion replaces the entire address span. Added 41 matching locality names from the GeoNames CC BY 4.0 postal export, filtered to NYC ZIPs in the pinned City index. Desktop Chrome reproduced the reported Richmond Hill lookup with the corrected build. It returned Queens Community District 9, showed that only six other districts have SLAM records, and opened the district map. The test made 17 fixed same-origin GETs and sent no address or question. The production build and all 411 tests passed. [Autocomplete setup](README.md#address-autocomplete)

**Queens autocomplete fix live on Firebase, December 12, 2026.** Released `home-qjcloL-3.js` to Hosting after all 411 tests passed. The homepage, application bundle, lookup workers, and address manifest matched the tested build byte for byte. In desktop Chrome 158 at 1440 × 960, the original Richmond Hill question offered one normalized Queens address. Selecting it replaced the full mailing address. The reply identified Queens Community District 9 and explained the six-district coverage limit. **See district map** opened the district view with the address pin. The test allowed only known static assets. The browser made 17 same-origin GETs and attempted zero other requests. The address and question stayed out of request URLs, bodies, and headers. [Live AskNowNYC](https://asknownyc.web.app/)

**City license fallback implemented locally, December 12, 2026.** Around your block can use an official NYC Open Data snapshot for a confirmed address outside the six SLAM districts. It shows 15,342 active DCWP premises records from November 27 and 2,591 issued DOT dining records from December 12. The fixed asset reproduced offline with SHA-256 `6c1d5a63f768f70d56a04254fdb04b31cdf8f4d0c6cba43635351781af65b293`. Desktop Chrome retested the original Richmond Hill question. It found three license records within about 1,000 feet in Queens Community District 9, showed zero DOT dining matches, and opened the district map. All three card links and one DOT example returned the expected NYC Open Data row with HTTP 200. The test saw 18 fixed same-origin asset requests and zero external requests before opening a source. A repeat lookup worked offline with zero new requests. It also verified recovery after a forced City snapshot failure and the unchanged coverage response to a liquor-only query. The production build and all 419 tests passed. [City license setup](README.md#citywide-license-records) · [Snapshot provenance](public/neighborhood/CITY-LICENSES-PROVENANCE.json)

The shared Chrome regression passed at desktop and 390 px touch widths. A separate public Queens address returned City license cards and reopened them from the district map while offline. Covered SLAM addresses continued to open their street maps. [Browser regression](scripts/check-deterministic-browser.mjs)

**Combined citywide address lookup verified locally, December 12, 2026.** Any address resolved by the local NYC AddressPoint index can use DCWP business and DOT dining snapshots. Address searches in the six SLAM districts also display the available liquor, cannabis, and district event records. The current DOT feed supplies dining once in a combined result. Desktop Chrome verified a public address in each borough, combined records and an interactive street map in a SLAM district, and all three original Richmond Hill licenses and the district map. The first run made 19 fixed same-origin requests, downloaded the City snapshot once, and made zero external or warm offline requests. Separate browser runs forced a failure in the City, SLAM, and boundary snapshots. The app returned available records and recovered on retry. The production build, all 427 tests, and the desktop and 390 px browser regressions passed. [Coverage and setup](README.md#citywide-license-records)

**Citywide licensing live on Firebase, December 12, 2026.** Released the `home-D9moCj63.js` build after all 427 tests passed. The live homepage, app and lookup workers, City license snapshot, provenance, SLAM snapshot, and district polygons matched the production build byte for byte. Chrome 158 at 1440 × 960 verified one public address in each borough, with 85, 18, 14, 43, and 10 records at the Manhattan, Bronx, Brooklyn, Queens, and Staten Island sample points respectively. The original Richmond Hill question returned three licenses in Queens Community District 9, and the Oakland Gardens question returned two distinct retail licenses at one business in Queens Community District 11. A covered Manhattan address showed both City and SLAM cards, with six distinct dining cards from DOT and no duplicate displayed records. The Oakland Gardens district map opened and its warmed lookup worked offline. The browser made 19 fixed same-origin GETs, downloaded the City snapshot once, and attempted zero external requests. No address or question appeared in request URLs, bodies, or headers. [Live AskNowNYC](https://asknownyc.web.app/)

**Outdoor Heat routing and place lookup, December 12, 2026.** The Outdoor heat tab keeps its heat action while a question is being typed. Natural heat questions route there from the default composer, while explicit indoor heating-law questions still go to legal search. “How hot does it get in Oakland Gardens, NY” returns the published neighborhood’s historical outdoor heat exposure score of 2.2 out of 5 against 3.0 citywide, with a highlighted area map and source link. A street address uses the shared autocomplete and adds an address pin after resolution. A forecast question explains the dataset’s historical scope without downloading it. Chrome 158 verified the named lookup and keyboard or touch address suggestions in all five boroughs on desktop and mobile emulation. Each session made one fixed publisher download with no question, address, credentials, or referrer. A repeat address lookup worked offline. The production build and all 430 tests passed locally. [Setup and coverage](README.md#outdoor-heat) · [Browser regression](scripts/check-deterministic-browser.mjs)

**Outdoor Heat fix live on Firebase, December 12, 2026.** Hosting now serves `home-DetD78Nb.js`. The live HTML and bundle matched the production build byte for byte. Starting from NYC laws, desktop Chrome at 1440 × 960 and mobile touch emulation at 390 × 844 both recognized “How hot does it get at” while selecting the supplied 67th Avenue address and kept the action on Check outdoor heat. The named and address lookups both returned Oakland Gardens’ 2.2 out of 5 against 3.0 citywide, with an address pin on the street-level lookup. The source opened with HTTP 200 and no referrer from both results on each viewport. Each session made 14 fixed GETs, including one publisher CSV download. No question or address appeared in the URLs, headers, or bodies. After warming the datasets, the full pasted address resolved offline with zero requests. [Live AskNowNYC](https://asknownyc.web.app/)

**Historical summer air temperatures, December 12, 2026.** The NYC Open Data street-monitor sample covers 26 historical neighborhood codes and omits Oakland Gardens. The NYC Urban Heat Portal separately publishes modeled 3 p.m. neighborhood air temperatures in °F. Its production export matched the pinned 162 KB source byte for byte. Joining on the publisher’s IDs verified 17 June–August dates from 2013 to 2023, with one missing reading across 195 areas. The local heat reply now leads with the highest sampled estimate, date, and range for temperature questions, alongside the existing exposure score and map. Oakland Gardens returns about 89°F on July 6, 2020, with estimates from about 75°F to 89°F. The localized result is calculated in the browser from fixed CSV downloads. Desktop Chrome and 390 px mobile touch emulation verified the Oakland Gardens address, HTTP 200 citation, and offline reuse with zero requests. The production build and 433 tests passed. [Data provenance](public/urban-heat/PROVENANCE.json) · [City monitoring dataset](https://data.cityofnewyork.us/d/qdq3-9eqn)

**Historical summer air temperatures live on Firebase, December 12, 2026.** Released `home-LoQLfbDv.js` after the production build and all 433 tests passed. The live HTML, bundle, and data provenance matched the build byte for byte. Desktop Chrome at 1440 × 960 and mobile touch emulation at 390 × 844 both returned 89°F on July 6, 2020, above the separate heat exposure score, for Oakland Gardens by name and via the supplied 67th Avenue address. Autocomplete kept the heat action selected and the address map showed a pin. The exact temperature citation opened with HTTP 200 and no referrer from both results on each viewport. Each lookup session made 15 fixed GETs including two publisher CSV downloads, with neither address nor question in any URL, header, or body. The pasted address resolved offline after warming with zero further requests. [Live AskNowNYC](https://asknownyc.web.app/)

**NYC law benchmark answer check, December 12, 2026.** The live retrieval report displayed all 17 original questions with matching published ranks. Desktop Chrome and mobile emulation gave cited answers or law locations for 7 of the 14 questions with full-text support. The local release candidate adds source-checked summaries for the seven missing answers and recognizes the homepage snow-clearing wording. It now gives eight cited rule summaries and six cited law locations across all 14 benchmark cards. Chrome verified each card, highlighted exact supporting text and official source links on desktop and mobile with hybrid search, and repeated all 14 on desktop with Data Saver keyword search. The sports control still withheld an answer. The chapter and version prompts remain outside the section benchmark, and Charter § 292 remains outside the full-text selection. All 463 tests and the production build passed. The rerun preserved every ranked result. Hybrid and AskNowNYC keyword found 14/14 in scope at both cutoffs, and the pinned BetaNYC keyword baseline found 13/14. The answer changes await Hosting release. [Retrieval results](evaluation/RESULTS.md) · [Answer regression](src/search/law-benchmark.test.ts)

**NYC law benchmark answer fixes live on Firebase, December 12, 2026.** Released `home-Bc_P1q7q.js` after all 463 tests passed. The hosted homepage and app bundle matched the build byte for byte, and the 17-row Search Performance page and downloadable result matched the rebuilt benchmark. Desktop Chrome at 1440 × 960 and mobile touch emulation at 390 × 844 each returned eight cited summaries and six cited law locations with hybrid search. All 25 citation buttons opened the exact highlighted passage in each layout. All 14 distinct publisher links opened the intended legal URL without a referrer. The publisher presented a Cloudflare challenge on every automated navigation. Publisher listings independently matched all 14 URL and citation pairs. Each run recorded 23 search-related GETs, including eight MiniLM asset requests and redirects. No question appeared in URLs, headers, or bodies. Repeat heating and smoking searches worked offline with zero requests. [Live AskNowNYC](https://asknownyc.web.app/) · [Search Performance](https://asknownyc.web.app/search-performance/)

**Everyday NYC law answer expansion, December 12, 2026.** The initial check returned source cards for both phrasings of each of 19 topics. The local candidate covers 20 topics, including residential hot water, landlord entry, annual bedbug reports, retail cash and pricing, freelance contracts, sick time, sidewalk biking, park permits, recycling, composting, and noise. Reviews check that the indexed text supports each clause, including exceptions from separate sections when necessary. The browser worker brings those clauses into the evidence set without changing displayed search ranks. The homepage now offers more of these topics, and the existing window-guard card finds its controlling subdivision on Data Saver. All 40 tested phrasings and 20 homepage law examples passed the local answer tests. Out-of-scope, absent-clause, and wrong-authority controls passed. The original retrieval benchmark remained at 14/14 in the top five and top ten. The production build and all 534 tests passed. [Everyday questions](evaluation/everyday-law-questions.json) · [Answer tests](src/search/everyday-law.test.ts)

Chrome 158 verified all 40 everyday phrasings in each of three pre-release sessions. Desktop passed with Data Saver and with locally cached MiniLM. The 390 px touch session passed with keyword fallback after MiniLM was blocked. Each result showed the expected facts and opened the cited highlight. The application kept law questions in the browser and made no requests carrying question text. Vite flags the 500.7 kB uncompressed home bundle, which is 162.3 kB gzip. [Browser checks](scripts/check-deterministic-browser.mjs)

**Expanded everyday NYC law answers live on Firebase, December 12, 2026.** Released `home-CVcuM17o.js` after all 534 tests and the production build passed. The hosted HTML, app bundle, corpus manifest, and downloadable benchmark report matched the build byte for byte. Live Chrome 158 at 1440 × 960 and at 390 × 844 with touch emulation answered all 40 phrasings with hybrid search. Each session checked all 66 in-app citations against the highlighted snapshot text, opened 25 distinct publisher destinations with no referrer, and matched all 25 URLs to publisher listings. The publisher showed a Cloudflare challenge on every automated navigation. Each session observed 22 fixed asset GETs, including eight MiniLM requests and redirects. No question appeared in request URLs, headers, or bodies. The warmed hot-water, construction-hours, sidewalk-bicycle, and cash-payment questions worked offline with zero network requests on both layouts. [Live AskNowNYC](https://asknownyc.web.app/) · [Search Performance](https://asknownyc.web.app/search-performance/)

**B3 tenant rights blind run, December 12, 2026.** Froze 22 self-authored questions and their scoring criteria before any answer changes. The 14-case development baseline passed 2/14 in both keyword and hybrid modes. Both passes were controls where the app correctly withheld an answer. Ten answerable questions and two questions requiring a follow-up returned source cards alone. The eight held-out questions are scored separately on the first candidate. [Evaluation questions](evaluation/tenant-rights-blind-2026-12-12.json) · [Local runner](scripts/evaluate-tenant-rights.ts)

The first candidate passed 14/14 development cases and 7/8 held-out cases in both modes, up from 2/8 on the held-out baseline. The remaining miss was the annual lead-paint notice deadline. After adding the January delivery window and the exception for January rent bills, the full set passed 22/22 in both modes. This includes 16 direct answers, two cited follow-ups that resolved when the missing fact was supplied, and four cases that correctly withheld an answer. Reviewed coverage now includes pest reinspection, elevator mirrors, door hardware, the self-closing door inspection program, lead-paint notices and reports, common-area repainting, alarm replacement and charges, emergency entry, freelance payment and park grilling. The original retrieval benchmark remained at 14/14 in scope for hybrid in both the top five and top ten. The holdout score before the second repair is the transfer result. The 22/22 rerun is regression evidence on the fixed set. `npm run evaluate:tenant-rights` replays both modes with a local MiniLM cache and remote models disabled. [Reviewed rules](src/ai/reviewed-tenant-rights.ts) · [Continuation and missing-evidence tests](src/search/tenant-rights.test.ts)

The production build and all 547 tests passed. Chrome 158.0.8127.109 verified the final production bundle on desktop at 1440 × 960 and in mobile touch emulation at 390 × 844. Desktop Data Saver, mobile keyword fallback, and hybrid on both layouts each passed all 22 cases and opened 24 cited highlights plus the offline repeat. Each citation linked to the publisher with `noreferrer`. Browser checks opened the in-app text and inspected publisher destinations without navigating off loopback. The four sessions made 66 fixed loopback asset GETs including page loads. Questions and follow-up details stayed in the browser. The warmed repeat made zero requests in every session. Replay with `node scripts/check-deterministic-browser.mjs dist --tenant-rights` and the local Chrome, Playwright, and MiniLM cache settings. Vite flags the 514 kB home bundle, or 166.5 kB gzip. The build is local and B3 remains open for a larger independently authored set. [Browser replay](scripts/check-deterministic-browser.mjs)

**Tenant rights fixes live on Firebase, December 12, 2026.** Released `home-Dvzehmar.js` and `search.worker-BMZaO4Md.js` with `firebase deploy --only hosting --project asknownyc` after all 547 tests and the production build passed. The hosted homepage, app bundle, search worker, corpus manifest, full passage snapshot, and downloadable Search Performance report matched the build byte for byte. [Live AskNowNYC](https://asknownyc.web.app/)

Chrome 158.0.8127.109 passed all 22 questions with hybrid search at 1440 × 960 desktop and 390 × 844 mobile touch emulation. Each layout produced 16 direct answers, resolved the elevator-mirror and alarm-charge follow-ups after the detail was supplied, and withheld a conclusion for all four controls. All 24 in-app citations opened and highlighted the exact snapshot text on each layout. All ten distinct publisher destinations opened at the expected URL without a referrer. The publisher showed a Cloudflare challenge on each automated navigation. Separate checks against the publisher’s listings confirmed all ten section titles and URLs.

Each browser session made 23 fixed asset GETs during AskNowNYC use, including eight MiniLM downloads and redirects. No question or follow-up detail appeared in request URLs, headers, or bodies. With the network turned off, both follow-ups and the annual lead-paint notice question still returned the expected answers and citations on both layouts with zero requests. [Evaluation questions](evaluation/tenant-rights-blind-2026-12-12.json)

**B3 parking, sanitation, and worker rights blind run, December 12, 2026.** Froze 36 self-authored scenarios before the baseline on corpus `2fcdf6ca58660e54`. Each topic has eight development cases and four held-out cases. The baseline passed 6/36 in keyword and hybrid modes, all of them correct withholds. It missed the six expected follow-ups and gave a noncontrolling sick-time use citation for the retaliation question. The baseline also gave useful catch-basin guidance with a parent citation that was less precise than the governing paragraph. [Evaluation questions](evaluation/city-rules-blind-2026-12-12.json)

The first candidate passed 24/24 development cases and 12/12 held-out cases in both modes. The final replay passed 36/36 in each mode, with 24 direct answers, six cited clarifications that resolved after the reader supplied the missing fact, and six correct withholds. The new follow-ups ask about same-side loading space, driveway registration, a takeout customer’s request, the benefit used to pay for groceries, consecutive work days, and employer net income. Citation labels now identify the operative paragraph in a grouped passage, including the taxi-stand rule, catch-basin exception, and case where a pending lawsuit bars a City freelance complaint. Contradictory follow-up facts and missing controlling text withhold a conclusion. `npm run evaluate:city-rules` and `npm run evaluate:tenant-rights` use the cached MiniLM files with remote model access disabled. The prior tenant suite remained at 22/22 in both modes. The original in-scope retrieval benchmark remained at 14/14 in the top five and ten in both modes. The production build and all 552 tests passed. The candidate is local. [Regression tests](src/search/city-rules.test.ts) · [Evaluation runner](scripts/evaluate-tenant-rights.ts)

Chrome 158.0.8127.109 passed all 36 cases in each of four sessions on the local production build. Desktop at 1440 × 960 passed with Data Saver and with cached MiniLM. Mobile touch emulation at 390 × 844 passed with keyword fallback and with cached MiniLM. Each session opened 37 in-app citations at the expected subdivisions and verified the publisher-link targets in the source cards. The four sessions made 66 fixed loopback asset GETs, including startup. Questions and follow-up details stayed in the browser. All six warmed follow-up flows worked offline in each session with zero requests. Replay with `node scripts/check-deterministic-browser.mjs dist --city-rules` and the local Chrome, Playwright, and MiniLM cache settings. [Browser replay](scripts/check-deterministic-browser.mjs)

## Current release

**Parking, sanitation, and worker rights fixes live on Firebase, December 12, 2026.** Released `home-CUiPAvVo.js` and `search.worker-gOZvomu1.js` with `firebase deploy --only hosting --project asknownyc` after the production build and all 552 tests passed. The live homepage, app bundle, search worker, corpus manifest, passage snapshot, and downloadable Search Performance report matched the build byte for byte. [Live AskNowNYC](https://asknownyc.web.app/)

Chrome 158 verified four representative cases with live hybrid search on desktop at 1440 × 960 and in mobile touch emulation at 390 × 844. Each layout resolved the loading-zone, takeout-condiment, and sick-time documentation follow-ups, cited the retaliation rule for a shift cut, and opened all eight in-app citation highlights. Each session made 23 fixed asset GETs including eight MiniLM downloads and redirects. Questions and follow-up details stayed out of request URLs, headers, and bodies. All four cases worked offline once warmed, with zero requests. [Evaluation questions](evaluation/city-rules-blind-2026-12-12.json)

**About and Search Performance live on Firebase, December 12, 2026.** Released `home-DYm3LUvu.js` after the production build and all 552 tests passed. Search Performance and the homepage dialog share the About text covering on-device law search and follow-ups, the three answer test suites, corpus and data-use details, and the six civic and address lookups. Live Chrome verified both views at desktop 1440 × 960 and mobile touch emulation 390 × 844. The homepage, application bundle, report HTML, and downloadable benchmark JSON matched the built files byte for byte. All 17 retrieval rows and the About section rendered with JavaScript disabled. The eight hosted data and provenance links returned HTTP 200. [Live Search Performance](https://asknownyc.web.app/search-performance/#about) · [Shared About content](src/AboutDetails.tsx)

**Outdoor Heat address audit, December 12, 2026.** On the live Firebase build, seven address questions across all five boroughs passed in desktop Chrome at 1440 × 960 and mobile touch emulation at 390 × 844. Three in-question autocomplete selections kept the surrounding words, and four full pasted addresses resolved without selection. Each result’s map pin, neighborhood, exposure score, sampled temperature range, and peak date matched the address-point and publisher snapshots. Sampled highs were 89°F in Midtown, 90°F in West Concourse, 88°F near Brooklyn Borough Hall, 91°F in Jamaica, 91°F in Richmond Hill, 89°F in Oakland Gardens, and 87°F near St. George. Both layouts withheld results for a live-weather question and an address near a mapped boundary. The source portal opened without a referrer. Each layout made 15 fixed asset GETs, including two publisher CSVs that matched their recorded hashes. Searches sent no address or question text. Three warmed replays per layout worked offline with zero requests. All 65 focused tests passed. [Live Outdoor Heat](https://asknownyc.web.app/) · [Heat provenance and limitations](public/urban-heat/PROVENANCE.json)

**Outdoor Heat demo, December 12, 2026.** The 24.5-second video uses the live release at the public 350 Fifth Avenue address. It shows address autocomplete, the 89°F warmest sampled afternoon, the 3.4/5 exposure score, the neighborhood map and address pin, and the click through to the source portal. The MP4 decoded without errors, and frames from all eight scenes were reviewed. [Outdoor Heat demo](<AskNowNYC - Outdoor Heat demo.mp4>)

## 0. Instructions for Codex

Use this document as the master roadmap, not as permission to rewrite either project or implement every phase at once.

- Work on **one numbered milestone at a time**. Start with P0. Before changing code, inspect the actual checkout, its README, `AGENTS.md` if present, contribution rules, package scripts, current issues and existing tests. This plan describes public repositories as reviewed on December 2, 2026; the actual checked-out revision is authoritative.
- Keep AskNowNYC and the Law Reader fork in separate Git repositories. Never mix their histories, overwrite uncommitted user work, or silently change upstream remotes.
- Use small reviewable diffs. Preserve current user-facing behavior, visual design and privacy guarantees unless a change is explicitly part of the milestone. Avoid speculative refactoring, new infrastructure and new dependencies. For BetaNYC Issue #70 specifically, **no new dependency and no new server**.
- Run the baseline tests before edits and the relevant tests afterward. Record commands, results, versions, changed files, known failures and manual verification requirements. Distinguish implemented, simulated, tested in a real browser, and not tested.
- Do not use production legal questions as test telemetry; use synthetic/public benchmark questions. Do not introduce accounts, analytics, remote inference, or question logging. Never place secrets in code or browser bundles.
- Do not merge, publish, deploy, open upstream PRs/issues, message maintainers, or change live permissions without the project owner's explicit authorization. Prepare local branches and draft PR descriptions instead. Stop at the approval gates below.
- Do not claim that a browser API works based on a mock or specification alone. For experimental WebMCP, pin the documentation/spec revision and record browser build, flags, origin trial state, and actual observed behavior. Do not use obsolete API examples blindly.
- Maintain a local `docs/engineering-progress.md` (or an existing equivalent) with the milestone, status, evidence, decisions, blockers and next step. Keep the master plan up to date if new evidence invalidates an assumption; do not silently skip a gate.
- At the end of each milestone, provide a short handoff: **what changed, tests and results, remaining risks, exact next milestone, and whether human approval is needed.** If blocked, document the blocker and complete only safe independent work.

## 1. The product vision

BetaNYC makes NYC law available through reusable data, a regular MCP server and a static Law Reader. AskNowNYC helps residents search a portion of that data and explore overlapping civic datasets in one browser-local interface.

The desired future state is two interoperable, independently usable projects:

1. **Law Reader / provider:** human search and legal reading continue as today; compatible AI agents can also invoke its existing search and citation-navigation functionality through WebMCP.
2. **AskNowNYC / consumer:** a resident can ask a natural-language question, retrieve legal evidence, read a reviewed explanation, or supply a missing fact when the cited rule supports a follow-up. A separate experiment may use Law Reader tools for retrieval if the integration proves useful and permissioned.

The projects must work independently even if the integration is never approved. A combined website or upstream adoption of AskNowNYC's interface is a possible later collaboration, not a prerequisite or a promised outcome.

### What is not the goal

- No replacement of BetaNYC's existing regular MCP server.
- No assumption that WebMCP improves legal retrieval, model accuracy or generalization by itself.
- No requirement that visitors install an assistant or configure an MCP server to use AskNowNYC.
- No blanket guarantee that every question has a correct answer; municipal law is not the entirety of applicable law.
- No official NYC-government branding or representation that either prototype is legal advice.

## 2. Current state and verified constraints

Sources are linked in Section 12. Recheck before implementation.

### AskNowNYC

- Repository: `https://github.com/rohanramnarain/AskNowNYC`; live site: `https://asknownyc.web.app/`.
- The public README and manifest describe a React/TypeScript/Vite application hosted statically on Firebase, with Node 20.19+ for development. The checked-in data is derived from a pinned BetaNYC snapshot, restricted to selected provisions. Public artifacts live in `public/data`.
- The checked-out and deployed November 27 snapshot (`2fcdf6ca58660e54`) contains 1,095 full-text sections, 5,630 passages, and 22,637 catalog title and citation records. Catalog-only references can open the publisher. A browser worker runs exact citation matching and MiniSearch. Optional MiniLM semantic ranking uses reciprocal rank fusion with keyword results. Data Saver and a failed MiniLM load use the keyword path.
- The answer pipeline verifies source text and citations for reviewed summaries and follow-ups. It can identify a law’s location, show related laws, or withhold a conclusion. Current releases use no generative model. The same browser interface supports neighborhood activity, district maps, outdoor heat and historical air temperatures, district 311 counts, adopted community board budgets, and local address suggestions.
- The public evaluation compares retrieval. It has 14 covered retrieval questions out of 17 total cases and includes development-known questions. There is also a separate 30-question developer set, including two cases now used in tuning. B1 still needs independent legal review and a fresh held-out set.
- The README describes no accounts, analytics, cloud inference or query logging; hosting/model services receive public asset requests. Verify actual network and storage behavior, especially for any new integration.
- Existing commands include `npm ci`, `npm run dev`, `npm test`, `npm run evaluate`, `npm run build`, `npm run preview`, `npm run ingest`. `npm run evaluate -- --write` regenerates the public report and rankings; use only when intentionally updating them. `ASKNOWNYC_DATA_DIR` allows a comparison corpus build without overwriting served artifacts.

### BetaNYC Law Reader

- Upstream: `https://github.com/BetaNYC/nyc-charter-laws-rules`; site: `https://law.beta.nyc/`.
- Repository provides regular MCP access, a committed JSON data index and a static generated law website. The site uses a generated citation lookup and Pagefind search; the regular MCP server has its own search implementation. Do not confuse these three interfaces or benchmark one as another.
- The upstream repository documents a website build and local serving workflow (`npm run build-index`, `npm run build-site`, `npm run serve-site`, `npm run test:site`). Inspect package scripts and CI before running. Use committed data for baseline; avoid unnecessary upstream fetches.
- On December 2, #70 was **open and unassigned**, with no linked implementation branch or PR. It asks for existing citation navigation and search to be exposed to on-page AI agents, with no new server or dependency, tests, documentation, and normal operation when WebMCP is unavailable. The prerequisite #62 site build and #64 publication issues were closed. The website epic #68 is open. Recheck #70 before starting A1.
- #70 is not a request for Qwen, RAG, embeddings, a new web app, cross-site embedding or cross-origin permissions. Keep the upstream contribution tightly scoped.
- The source code is MIT-licensed; source legal text has separate provenance/terms notices. Keep existing attribution and review those terms before redistributing new artifacts. Do not assume code licensing covers the publisher's data.

### WebMCP status

The Web Machine Learning Community Group's draft dated December 2, 2026 is not a finalized W3C standard. Chrome documentation describes local experimental access via `chrome://flags/#enable-webmcp-testing` and an origin trial starting at Chrome 149. Exact feature availability can vary with browser build; independently verify all needed methods and option support. Do not promise broad browser support.

P0 verified native registration, discovery and execution in Chrome `158.0.8127.89` with `--enable-features=WebMCP` on loopback test pages. The API was absent in the default test profile. Exact-origin delegation enabled the local iframe fixture, and denied permissions prevented registration. See [browser evidence](docs/engineering-progress.md#webmcp-baseline) for the pinned draft, flags and limitations.

The currently documented imperative API uses `document.modelContext.registerTool()` for providers. In-page consumers may use `getTools()` and `executeTool()` when supported. Cross-origin frame discovery requires a related document tree, the browser's `tools` permissions policy, and explicit provider/consumer origin opt-in (`exposedTo` and `fromOrigins`). It is **not** a general cross-tab or network RPC API; arbitrary unrelated websites cannot automatically call each other's tools. Older examples using `navigator.modelContext` or `unregisterTool()` may be stale. Use the verified current API and lifecycle mechanisms.

**Critical distinction:** an iframe with `allow="tools"` alone is not sufficient. The provider must authorize the consumer origin, the consumer must request the provider origin, and the provider must be embeddable under its actual security policy. Whether the necessary combination works in a deployed configuration is a research question, not a confirmed capability of either live website.

## 3. Architecture and interfaces

```mermaid
flowchart TD
    H[Resident] --> UI[AskNowNYC interface]
    UI --> R[Retrieval orchestrator]
    R --> L[Existing local retrieval: exact / keyword / vector / hybrid]
    L --> D[Versioned local legal snapshot]
    R -. optional experiment .-> W[WebMCP consumer adapter]
    W -. authorized frame only .-> T[Law Reader WebMCP tools]
    B[Compatible browser AI agent] --> T
    T --> S[Existing citation resolver + Pagefind]
    S --> F[Law Reader legal data and generated site]
    R --> E[Validated evidence + provenance]
    E --> M[On-device rule and follow-up checks]
    M --> UI
    H2[Law Reader visitor] --> S
    X[External MCP client] --> Y[Existing BetaNYC MCP server]
    Y --> F
```

### Separation of responsibilities

| Layer | Responsibility | Owner / workstream |
|---|---|---|
| Data | Provenance, legal text, section IDs, versions and source links | BetaNYC upstream + AskNowNYC snapshot tooling |
| Law Reader WebMCP provider | Native tool exposure for existing website functions | A: BetaNYC fork |
| Retrieval and evidence quality | Find correct and complete evidence, handle scope and ambiguity | B: AskNowNYC |
| Local answer checks | Explain reviewed rules, apply verified conditions, and withhold unsupported conclusions | B: AskNowNYC |
| Consumer integration | Discover approved tools, normalize results, enforce fallback | C: separate experiment |
| UI | Resident experience, accessible source cards and citations | B: preserve AskNowNYC; any upstream redesign is optional |

### Proposed internal evidence contract (AskNowNYC only)

Adapt to existing types rather than introducing duplicate schemas. This is an internal boundary, **not** a demand to change upstream #70's tool response shape.

```ts
type Evidence = {
  sectionId: string;       // stable, book-qualified identifier
  passageId?: string;      // stable when available
  book: 'charter' | 'administrative-code' | 'rules';
  citation: string;
  heading?: string;
  subdivision?: string;
  text: string;            // actual legal source text, not a generated summary
  publisherUrl: string;
  readerUrl?: string;
  sourceVersion: string;
  provider: 'local' | 'law-reader';
  rank?: number;
};
```

A retrieval outcome should distinguish `ok`, `no_match`, `out_of_scope`, `ambiguous`, `unavailable` and `error` (adapt names to current conventions). Include coverage/version metadata where known. Never manufacture a missing section ID, version, publisher URL or excerpt. A Pagefind snippet can help locate a source but is not automatically sufficient evidence for an answer. If an evidence item cannot be independently traced to full source text, mark it unusable for generation or show it only as a search result.

## 4. Milestones and dependency graph

| ID | Work | Repository | Depends on | Status |
|---|---|---|---|---|
| P0 | Audit current code, pin versions, run baselines | Both | None | Complete Dec 2, 2026 |
| A1 | Specify #70 provider contracts and browser feasibility | Law Reader fork | P0 | Complete Dec 2, 2026 |
| A2 | Implement citation and search tools | Law Reader fork | A1 | Complete Dec 2, 2026 |
| A3 | Browser regression tests, docs and upstream-ready PR draft | Law Reader fork | A2 | Complete locally Dec 2, 2026 |
| B1 | Build independent benchmark and evidence rubric | AskNowNYC | P0 | Engineering pilot complete Dec 3, 2026 |
| B2 | Optimize retrieval and corpus coverage | AskNowNYC | B1 | Complete locally Dec 3, 2026 |
| B3 | Improve cited answers, follow-ups, and abstention | AskNowNYC | B2 | Latest fixes live Dec 12, 2026. Independent review and broader applicability remain open. |
| B4 | Device performance, accessibility, privacy and release candidate | AskNowNYC | B3 | [ ] |
| B5 | BikeStat questions and an inline summons map | AskNowNYC | Existing address and district map capabilities | B5.1–B5.3 complete. BikeStat released on Firebase Hosting Dec 12, 2026. |
| B6 | Find food near you in the existing chat | AskNowNYC | Existing address and map capabilities | Released and verified on Firebase Hosting Dec 12, 2026. |
| C1 | Two-origin WebMCP feasibility spike | Local sandbox/fork | A2 | [ ] |
| C2 | Define evidence adapter and connect fork to AskNowNYC | Both experiment branches | C1, B2 | [ ] |
| C3 | Comparative evaluation, demo and integration proposal | Both | C2, B3 | [ ] |
| G1 | Upstream review of #70 contribution | BetaNYC approval | A3 | [x] Shipped in [PR #105](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/105) |
| G2 | Permissioned official integration, if jointly approved | BetaNYC + AskNowNYC approval | G1, C3 | [ ] |

A and B can proceed independently after P0. C is experimental and must never block either. G1 can proceed without C; upstream #70 should not be held hostage to an ambitious integration proposal.

**Part 1 progress.** The Law Reader contribution through A3 shipped in [PR #105](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/105), completing G1. AskNowNYC completed the B1 pilot and B2 retrieval and coverage work. B3 has a tested local candidate and open applicability failures. B4 covers accessibility, privacy, and performance checks on physical devices.

## 5. P0 — Establish a reproducible baseline

### Tasks

- [x] Locate AskNowNYC and make a separate Law Reader baseline clone. Record remotes, revisions, working-tree state and tool versions. The AskNowNYC baseline includes existing local changes.
- [x] Read both READMEs, package manifests, relevant source and tests. Record the actual search functions, citation resolver, worker communication, answer validator, corpus manifest, evaluation scripts, application entry points and Law Reader generated-site assets.
- [x] Inspect issues #70, #62, #64 and epic #68. Recorded the open issue, closed prerequisites and absence of a competing implementation on December 2.
- [x] Pin WebMCP draft and Chrome guidance and check `registerTool`, `getTools`, `executeTool`, and frame permissions in a native test browser. Record the tested input and return shapes.
- [x] AskNowNYC baseline: clean install, 64 tests, both evaluations, production build and local Chrome checks. Preserve the prior evaluation. Record cold and warm model behavior, exact citations, unsupported WebGPU and the automated sources-only and cancellation checks.
- [x] Law Reader baseline on the committed indexes. Clean install and site build passed. Main tests passed 752/752, site-data tests passed 49/49, and browser site tests passed 118/118. The separate built-site smoke verified unique and ambiguous citations, Pagefind search and no-result handling.
- [x] Record the upstream MIT code license and original data notices. AskNowNYC lacks a project-wide software license. Publisher terms remain a separate question before redistribution.

**Done when:** reproducible baseline notes and test results exist; existing regressions are separated from new work; both projects can be tested independently or precise environment blockers are documented. No production deployment or source changes are required.

## 6. Workstream A — Implement BetaNYC Issue #70

### A1 — Define the smallest viable provider

- [x] Map the citation tool to `loadCitations`, `lookup` and `jumpTarget`. Identify the shared Pagefind work in `search.js` and keep the human form, filters and history handlers separate.
- [x] Define `go_to_citation` and `search` with bounded JSON Schema inputs, runtime validation, and structured outcomes for success, choices, misses and errors.

| Tool | Proposed input | Required behavior |
|---|---|---|
| `go_to_citation` | `{ citation: string }` | Navigate when the existing resolver approves a direct jump. Otherwise return bounded choices or a clear no-match outcome. |
| `search` | `{ query: string }` | Use the existing static Pagefind index to return the first ten results across books and the total. Keep the visible search page and URL independent of tool calls. |

- [x] Choose read-only Pagefind results for `search` and explicit tab navigation for `go_to_citation`. Verify native navigation and cancellation on loopback in Chrome 158 and document result delivery limits.
- [x] Confirm both tools can use the static site assets, browser API and existing tests. Record the contract and evidence in the [A1 design note](docs/a1-webmcp.md).

**Done when:** a small design note maps each tool to actual source functions and documents the browser/API version and expected behavior. No assumptions about the AskNowNYC consumer.

### A2 — Implement as a progressive enhancement

- [x] Register both tools through the browser's native API after the normal Law Reader controls are ready. Load the search and citation indexes on the first relevant call and use a registration signal for cleanup if registration fails.
- [x] Validate bounded input and return structured references. Check the execution signal before navigation and around asynchronous search work. Use generated same-origin destinations.
- [x] Reuse the citation resolver and Pagefind ranking and pagination. Handle invalid input, missing assets, choices, no results and cancellation.
- [x] Verify that human search and citation navigation work with the API disabled or denied. The provider is scoped to Law Reader pages with the browser API available. It requires no cross-origin configuration.

**Done when:** both registered tools operate against the existing functions; no dependency/server change, no modification of the legal corpus or unrelated MCP server; human search and navigation still work.

### A3 — Tests and upstream-ready contribution

- [x] Verify tool inputs and outputs, including choices and misses, failed index loading, cancellation, registration rollback and invalid destinations.
- [x] Run the full upstream browser regression suite and check the reader with native WebMCP disabled or denied. The suite includes accessibility, keyboard and JavaScript-off reading checks.
- [x] Discover and invoke both tools through Chrome DevTools' WebMCP pane. Verify the ranked search output and the citation's rendered subdivision. Record the browser version and manual invocation evidence.
- [x] Verify the full site build and core MCP and site-data suites. The unsupported-browser test confirms ordinary search and citation navigation without the provider asset.
- [x] Document WebMCP and regular MCP, the pinned draft, experimental browser support and manual and automated reproduction in the Law Reader README.
- [x] Write the [local draft PR](docs/law-reader-pr-70.md) for #70 and preserve the regression results. G1 governs external submission.

**Acceptance (G1):** real-browser proof of both tools, unchanged behavior without WebMCP, docs updated, no new server/dependency, relevant tests passed. Maintainers decide whether to merge or request changes.

## 7. Workstream B — Improve AskNowNYC independently

The goal is robust **generalization**, not a hardcoded list of supported questions. Keep the existing polished interface and local-first architecture.

### B1 — Independent evaluation harness

- [x] Freeze the corpus and retrieval results in the [versioned pilot baseline](evaluation/pilot/baseline-2026-12-03.json). Preserve both prior evaluations. Mark previously evaluated development cases.
- [x] Author a 100-question pilot with 60 development and 40 confirmation cases. Separate legal issues and book-qualified authorities by split. Record substantive coverage, citation lookups, missing facts and out-of-scope prompts.
- [x] Include multiple prompts for the same issue within a split, alongside typos, multiple provisions, exceptions, thresholds and effective-date cases.
- [x] Store required facts, exceptions, expected disposition and verbatim supporting spans against the pinned corpus. Separately spot-check labels against the legal text and record the engineering answer reviews. The labels remain provisional.
- [x] Score retrieval, citation traceability, answer coverage, fact and exception completeness, unsupported claims, abstention and clarification separately. Provide denominators for both splits and for the manually reviewed replies.
- [x] Record warm search timing and local WebGPU results for the one case that reached generation. Compare models on identical retrieved evidence and a fixed source passage. Phone speed, internet download time and broad model quality remain open.
- [x] Add repeatable commands and metric tests. Treat the December 3 confirmation results as the exposed baseline and keep those cases out of tuning.

**Done when:** a reproducible benchmark format, initial independently checked cases, baseline retrieval report and answer-quality scoring process exist. The 100-question pilot is a target, not a claim of completed legal validation.

### B2 — Retrieval and corpus improvements

- [x] Compared exact lookup, keyword-only, vector-only, full hybrid/RRF, and lexical-shortlist hybrid on the same corpus and evaluation questions. Kept the regular MCP ranker in the separate existing comparison. Pagefind remains a later comparator.
- [x] Recorded corpus, ranking, and excerpt misses. Retained full hybrid and the existing aliases based on development results, then verified the final configuration on confirmation. Full hybrid found a correct section in the first five for 36/36 covered confirmation questions versus 33/36 with keyword search. [Benchmark](evaluation/pilot/README.md#b2-search-comparison)
- [x] Shared citation parsing across search and catalog. Exact results preserve book and title qualifiers, prioritize requested subdivisions, and show alternate catalog matches. Related evidence includes the first chunk of matched definitions and spreads direct references across linked sections within the existing passage budget. [Engineering progress](docs/engineering-progress.md#b2--december-3-2026)
- [x] Audited the 1,095-section snapshot and upstream provenance. Designed a 51-section candidate across all three books. The current indexed text and vectors remain on the verified November 27 snapshot. [Coverage audit](docs/b2-corpus.md)
- [x] Profiled index assets, ingestion, client transfers, and renderer memory. Compared book and topic shards, lazy loading, and lexical-first reranking. Chose the global lazy index and verified a Data Saver keyword path. [Device profile](evaluation/pilot/retrieval-device-profile.md)
- [x] Added per-book coverage counts and asset hashes to the manifest, a dated coverage breakdown to the site, and instructions for rebuilding and restoring the matching snapshot.

**Done when:** the selected retrieval configuration is justified by evaluation, corpus changes are attributable and reproducible, no regressions on exact lookups or existing behavior, and costs/coverage gaps are documented.

### B3 — On-device evidence and answer reliability

- [x] Measured the historical Qwen2.5 and WebLLM pipeline in installed Chrome on Apple M4 hardware WebGPU with loopback-only assets. Replaced generative inference in the current release with verified civic operations, reviewed legal rules, and optional MiniLM for retrieval.
- [x] Verified that displayed citations refer to retrieved passage IDs, quotes, and source URLs. Added typed measurement and clock checks for generated points and kept full recognized conditions in the direct daytime heat reply.
- [x] Added explicit answer, partial-evidence, clarification, and insufficient-evidence states. The app leaves technical failures separate. Missing facts can be added inline, and an out-of-corpus citation can still return a publisher link.
- [x] Tested injection attempts in questions, source text and model output, invented citations and subdivisions, missing conditions, false premises and mismatched measurement units. The worker accepts bounded excerpt IDs and offers no tools for model output to call.
- [x] Compared actual displayed answers, clarifications and abstentions on two frozen suites plus an independently authored blind check. Preserved exploratory runs, outcomes with traceable but noncontrolling citations, and separate counts. [B3 evaluation](evaluation/b3/README.md)
- [x] Restricted answer evidence to explicitly requested sections and covered two additional Rules title spellings. Checked nearby out-of-city locations and grouped subdivisions. Reviewed focused summaries for park exclusions, overnight heat applicability, one- and two-unit window-guard questions, and private-driveway towing.
- [x] Carried verified conditions into the next reply for electronics collection fees and the weekend repair distance exception. Browser replays resolve supplied facts against the original highlighted clause.
- [x] Added cited follow-ups and source-checked answers for reviewed housing, curb, sanitation, noise, consumer, and workplace rules. Verified both the initial question and the reply after submitting the missing fact.
- [x] Verified the shared source follow-up path on four previously missed cases. The app asked for each missing fact and returned a direct, cited answer after receiving it. An ambiguous reply withheld a conclusion.
- [x] Freeze and run a new holdout covering untuned provision families and phrasings. Verified all displayed citations and scored answer completeness, missing facts, and abstention separately. [December 10 results](evaluation/b3/README.md#december-10-fresh-law-transfer)
- [x] Verify the December 12 releases. The 40 everyday phrasings and 22 tenant-rights cases passed on the live site on desktop and in mobile touch emulation. The 36-case parking, sanitation, and worker-rights suite passed locally in both search modes, with four representative cases verified live on both layouts. [Latest release](#current-release)
- [ ] Improve general applicability on unseen provision families and phrasings. Freeze another independently authored set before tuning. Score direct answers, follow-ups and their continuations, citation applicability, and evidence-based abstentions separately. Trace failures to coverage, retrieval, or the rule check. Seek independent legal review before public reliability claims.

**Done when:** the system reliably withholds unsupported citations, demonstrably improves on baseline in relevant evaluated metrics without hiding coverage gaps, and failures are documented. Any performance targets are proposed quality gates, not guarantees of legal safety.

### B4 — Product quality and deployable release candidate

- [ ] Keep current interface and source cards; improve transparent mode labels, model download progress, citation visibility, keyboard/screen-reader access, mobile layout and sources-only mode. Preserve cancellation and no-WebGPU fallback.
- [ ] Test common desktop/mobile configurations (real available devices), cold/warm cache, slow network, offline use after caching where feasible, cancelled search, page reload, storage quota and model download failure. Label offline limitations honestly.
- [ ] Audit network requests and storage with synthetic queries. Ensure no query in request URLs, fetches, analytics, remote logs or unintended persistence. Model/index asset fetching may expose ordinary connection metadata; distinguish that from question transmission. Check privacy claims against actual behavior.
- [ ] Re-run tests, evaluation and production build; intentionally regenerate public search report only for a documented corpus/ranking change. Prepare an independent release candidate and rollback note. Deployment to Firebase is a separate explicit owner decision.

**Done when:** AskNowNYC is useful without WebMCP, maintains its local-first guarantees, has reproducible evaluation and honest limitations, and is ready for the owner to review.

### B5 — BikeStat in chat

**Plan recorded December 12, 2026.** BikeStat maps where NYPD issued reported moving-violation summonses for selected vehicle categories. Locations describe the issuing block or corner. Counts measure enforcement activity, and the data cannot establish where a rider was stopped, how frequently people ride there, or whether a street is dangerous. The live metadata checked today covers January 2018 through September 2026 and lists 240,561 records, of which 240,458 are mapped. The published data uses NYC Planning’s 26c boundaries. The repository audit inspected pipeline revision `6f72505f60fa63f4e65909cc9fead5829ba6396e`. These are upstream facts checked during planning. AskNowNYC’s eventual coverage will follow the pinned import. [BikeStat methodology](https://github.com/BetaNYC/bikestat#what-betanyc-changed) · [Published metadata](https://bikestat.beta.nyc/data/meta.json)

**First release.** Start with reported summons counts by community district, month or year, and vehicle type. A question such as “How many e-bike summonses were reported in Brooklyn Community District 4 in 2025?” opens a reply in the existing chat, with the count first and the district map directly below. Show the covered dates, a vehicle filter, block-level markers sized by count, a street and bike-route backdrop, and a readable list of the same displayed locations. The source links identify the BikeStat view and the original City datasets. Use the existing address suggestions. An address question can open the surrounding community district with an address pin when the reader requests the district or accepts that option. For a request phrased as “near” an address, ask before switching to a district total. A radius query is a later capability. When the reader leaves out the time range or provides an ambiguous district, ask a short follow-up in the thread.

- [x] **B5.1 Data and coverage audit.** All nine annual Parquet exports opened and shared the same schema. Each row carries a unique `evnt_key`, a date, a vehicle category, available coordinates, a source dataset, and district assignments. The City and BikeStat records cover January 1, 2018 through September 30, 2026. BikeStat’s 240,561 rows reconcile to the published metadata across all 105 months. October through December 2026 are outside this snapshot. E-bike records first appear in 2022, e-scooters have one 2019 record before regular reporting starts in 2022, and moped and `DBIKE` records first appear in 2025. The pipeline keeps the year-to-date row when a key exists in both releases. [BikeStat metadata](https://bikestat.beta.nyc/data/meta.json) · [Pinned pipeline](https://github.com/BetaNYC/bikestat/blob/6f72505f60fa63f4e65909cc9fead5829ba6396e/pipeline/build.py)

  **Brooklyn Community District 4, 2025.** BikeStat’s filtered map displayed **53 e-bike summonses** in Chrome. Its export and the independent City calculation matched all 53 `evnt_key` values and monthly counts. Filtered the two City releases to `veh_category = 'EBIKE'` and January 1, 2025 through December 31, 2025. The historic release returned 7,503 rows citywide and the year-to-date release returned zero for that period. Applied the full NYC Planning polygons to the original longitude and latitude, with interior matches taking precedence. All 71 official polygons matched BikeStat’s pinned 26c reference geometries. BikeStat’s plotted coordinates group the 53 records into 27 display points. Monthly counts from January through December were 3, 2, 24, 0, 14, 2, 2, 2, 0, 3, 1, and 0. [BikeStat filtered view](https://bikestat.beta.nyc/#/?start=2025-01&end=2025-12&geo=community_board&id=304&veh=EBIKE) · [2025 BikeStat export](https://bikestat.beta.nyc/data/summons/2025.parquet) · [NYPD historic release](https://data.cityofnewyork.us/d/bme5-7ty4) · [NYPD year-to-date release](https://data.cityofnewyork.us/d/57p3-pdcj) · [NYC Planning districts](https://data.cityofnewyork.us/d/5crt-au7u)

  **Carry into B5.2.** In the full BikeStat export, 103 records have no usable map coordinates, and 99 additional records have coordinates without a community district assignment. The 12 Joint Interest Areas account for 3,037 records. The 59 regular district IDs match AskNowNYC’s existing boundaries. Keep the unassigned and Joint Interest Area figures separate when reconciling district totals. Publish aggregates with source dates, hashes, and credits. Follow NYC Open Data terms for the City records and geometries. BetaNYC licenses its software under MIT and its authored BikeStat content under CC BY-SA 4.0. [BikeStat licenses](https://github.com/BetaNYC/bikestat#licenses) · [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/) · [NYC DOT Bike Routes](https://data.cityofnewyork.us/d/mzxg-pwib)

- [x] **B5.2 Snapshot and chat map.** Added `bikestat.summonses` to the existing chat. The reply shows a count, a selectable vehicle type, a district map with streets and bike routes, a list of issuing locations, and links to BikeStat and both NYPD releases. It requests a missing district or date and offers the full community district when the question asks what happened near an address. The existing address index and saved-place context stay on device. Questions about ticket rules or fines still go through legal search. The pilot covers one district and one calendar month or year.

  **Snapshot `d2b4dcae9402b196`.** `npm run ingest:bikestat` reconstructed byte-identical files offline from hash-verified inputs. The two compressed files total 1,090,817 bytes and include 237,322 mapped records across all 59 community districts. Provenance records the 103 rows without coordinates, 99 unassigned mapped rows, and 3,037 Joint Interest Area rows excluded from district totals. Counts and map lines are keyed internally, so every lookup can use the same fixed same-origin assets and shared boundaries. Records ship as aggregates, and the source URLs omit query details. [Snapshot provenance](public/bikestat/PROVENANCE.json) · [Rebuild instructions](README.md#bikestat-summonses)

  **Local verification, Dec 12, 2026.** All 572 tests passed and the production build completed. Chrome at 1440 px and 390 px displayed 53 e-bike summonses and 27 markers for Brooklyn CD 4 in 2025. Both passed vehicle filtering, two missing-fact follow-ups, a true zero in April 2025, the January–September partial 2026 result, the unavailable October 2026 result, and local address autocomplete, confirmation, and reuse at 350 5 Ave. A warmed March 2025 lookup returned 24 with the browser offline. The recorded requests in both runs used fixed same-origin paths with no submitted question or address. Firebase deployment and the demo remain part of B5.3.
- [x] **B5.3 Browser and release checks.** Verified the five-borough counts and maps on the local build and the live Firebase release. Checked vehicle filters, a true zero, unavailable and partial periods, district ambiguity, saved-address reuse, keyboard and touch navigation, request cancellation, and a second lookup in the warmed tab while offline. The shipped data reconciles excluded rows with the provenance. Captured a separate 30-second demo of a typed question, count, map, location list, and original source.

  **Preflight, Dec 12, 2026.** Local Chrome passed the five-borough release suite at 1440 px and 390 px. Independently joined the City’s 7,503 e-bike summonses from 2025 to the full 26c community polygons and matched the BikeStat IDs. The checked totals and marker counts were Manhattan CD 5 (363 / 45), Bronx CD 2 (35 / 17), Brooklyn CD 4 (53 / 27), Queens CD 9 (91 / 33), and Staten Island CD 1 (45 / 29). [Browser check](scripts/check-bikestat-browser.mjs)

  **Firebase release, Dec 12, 2026.** Published snapshot `d2b4dcae9402b196` in build `home-EqZfkVcy.js` to `asknownyc.web.app` and reran the same suite. All five districts passed again on desktop Chrome and in mobile touch emulation. During lookup both sessions requested only fixed same-origin assets. Changing vehicle filters did not make another request. The public snapshot files matched the checked local bytes, and both NYPD datasets returned HTTP 200. The demo opened the historic source with an empty referrer. The first live map took 1.00 s on desktop and 0.23 s in the emulated mobile run on the same workstation and connection. Both transferred about 1.17 MB for the first BikeStat lookup, including the shared district asset. Physical-phone performance remains unmeasured. All 572 tests passed and the production build completed. [Live site](https://asknownyc.web.app/) · [BikeStat demo](AskNowNYC%20-%20BikeStat%20demo.mp4)

**Later extensions.** Use the measured payload and data coverage to decide when to add a radius search, filter by violation code, or show additional district layers. Compare rates only with a defensible denominator and documented coverage. Keep crash and memorial data under a separate clearly labeled view if a later release needs it.

### B6 — Find food near you

- [x] **B6.1 Data and reuse audit.** Opened BetaNYC Foodscape release `data-2026-12-08`, including the `D - CFC_FoodHelp_Sites` table, and matched its 534 records by public site ID to the HRA Food Help layer. The public layer checked December 12 has 533 records across all five boroughs, with 532 shared IDs, one City-only ID and two Foodscape-only IDs. Use the official layer to reconcile the roster and disagreements. The dashboard refresh is December 6, the BetaNYC harvest is December 8, and the HRA layer reports a December 5 edit date. These are dataset dates. Individual service hours have their own unknown verification dates.

  The HRA item names NYC.gov Terms of Use and gives no separate data license. BetaNYC applies MIT to its code and CC BY-SA 4.0 to its authored docs and source register. The local prototype uses factual site names, public service addresses and phone numbers, categories, locations, and structured availability. It credits both publishers and omits the dashboard, upstream database, editor metadata, and free-text service notes. [BetaNYC Foodscape](https://github.com/BetaNYC/nyc-foodscape-mcp) · [HRA layer item](https://www.arcgis.com/home/item.html?id=8184828a802d45dc950a57a481272819) · [Food Help NYC](https://finder.nyc.gov/foodhelp/?mView=map)

- [x] **B6.2 Local chat pilot.** The existing composer recognizes pantry and community kitchen questions and offers a Find food button. Search within one straight-line mile of an address or inside a community district. The reply leads with the published hours, then shows a numbered street map and the same sites with contact details. It shows unknown hours separately and flags listings with conditional or recurrent hours. The first site in the 360 Adams St example lists the second, third, and fourth Saturday. Use the fixed Food Help NYC link to confirm current hours.

  Snapshot `2d30a80bd46d0422` has 533 sites and 575 service schedules. Three service schedules have no usable time window and 144 require confirmation of conditions or exceptions. The fixed citywide directory is 152,378 bytes, approximately 31 KB compressed for transfer, plus the shared map and address assets when needed. An offline rebuild produced byte-identical files. [Snapshot provenance](public/foodscape/PROVENANCE.json) · [Rebuild instructions](README.md#find-food-near-you)

- [x] **B6.3 Verify before release.** Independent replay of the HRA source rows against full NYC Planning community geometry found 4 Saturday pantry listings in Bronx CD 9, 10 in Brooklyn CD 17, 3 in Manhattan CD 10, 3 in Queens CD 3, and 4 in Staten Island CD 1. Desktop Chrome at 1440 px and mobile touch emulation at 390 px matched all five counts and listed three sites near 360 Adams St. Both verified keyboard or touch address selection, declined an ambiguous address, showed one unknown Saturday schedule in Brooklyn CD 16, and repeated a warmed lookup offline with zero requests. The delayed directory test confirmed switching tools clears the reply. In each run the requests used fixed same-origin paths with no submitted question, place or time. Both source URLs responded with HTTP 200, and tapping Food Help NYC opened its fixed URL with an empty referrer. All 583 tests and the production build passed. [Browser checks](scripts/check-foodscape-browser.mjs)

  **Firebase release, Dec 12, 2026.** Published homepage build `home-BGS2IL3o.js` with directory `2d30a80bd46d0422`. The live homepage, bundle, directory, and provenance matched the production build byte for byte. The release also includes the BikeStat composer button. On desktop Chrome and mobile touch emulation, autocomplete filled `360 Adams St, Brooklyn 11201` mid-question and preserved the Saturday clause. Both returned three sites and displayed the street map with three numbered markers and the searched-address pin. Next Step Community Church was the closest published match, with hours on the second, third, and fourth Saturdays from 9 to 10:30 a.m. Each clean browser session made 17 fixed same-origin GETs through the result. Request URLs, bodies, and headers carried no submitted address, coordinates, or question text. Both layouts opened the four source links with HTTP 200 and an empty referrer. The five-borough and warmed-offline checks also passed on the live release. [Live site](https://asknownyc.web.app/)

  **Find food demo.** The 30-second recording shows the live 360 Adams St autocomplete, published Saturday hours, all three map markers, and the click through to the City’s directory. [Find food demo video](AskNowNYC%20-%20Find%20food%20demo.mp4)

## 8. Workstream C — Optional connection between the projects

This workstream explores whether AskNowNYC can **consume** Law Reader’s tools through a browser adapter. The adapter would invoke the tools and pass eligible evidence to the existing on-device checks. The experiment remains separate from the shipped #70 provider.

### C1 — Two-origin feasibility spike (fork/local only)

- [ ] Use two controlled trustworthy origins: AskNowNYC test consumer and an independent Law Reader fork/test provider. Start with two minimal static test pages and synthetic public data. Use HTTPS or localhost origins that the tested browser treats as trustworthy; record exact origins including ports.
- [ ] Verify support for the current `document.modelContext` API on the browser actually available. First test same-origin registration/discovery/execution. Then test an explicitly delegated cross-origin iframe, configured with `allow="tools"` and any required permissions policy/header settings in that environment. Check framing policy (`Content-Security-Policy: frame-ancestors`, `X-Frame-Options`), HTTPS, sandbox and browser origin trial/flag behavior. Do not bypass security controls or weaken the official site's policy.
- [ ] On the provider test branch, register a small read-only tool with `exposedTo` limited to the consumer's exact test origin. On the consumer, request the provider origin through `getTools({ fromOrigins: [...] })`; inspect discovered Tool objects and invoke via the supported `executeTool` signature. Validate response shape, errors and cancellation. Confirm this works without browser extensions if claiming native in-page integration.
- [ ] Prove negative cases: provider not exposed, consumer omits origin request, iframe lacks delegation, wrong origin, iframe removed/navigation, unsupported API, permission denied, malformed output, and timeout. Unauthorized discovery/invocation must fail. Ensure app remains usable.
- [ ] Test whether the real #70 `search` tool returns meaningful machine-readable results; navigation tools may unload/navigate the iframe or only update UI. If #70 is insufficient for full evidence retrieval, document the gap rather than broadening the upstream issue by stealth.

**Minimal example of the intended handshake — schematic, confirm actual draft/browser signature before implementing:**

```js
// On a controlled provider origin (NOT the official site):
// Register the provider tool with exposedTo: [consumerOrigin].
// On the consumer page: embed the controlled provider iframe with allow="tools".
const context = document.modelContext;
if (context?.getTools && context?.executeTool) {
  const tools = await context.getTools({ fromOrigins: [providerOrigin] });
  // Validate the tool's origin, name, expected contract and availability.
  // Execute only the selected allowlisted Tool object with validated input.
  // Parse and validate the returned JSON-serializable result, or fall back.
}
```

**Go/no-go:** actual two-origin invocation demonstrated in a supported browser with permission checks; otherwise mark WebMCP integration blocked/experimental and keep local retrieval. A simulation, polyfill or mock can test application logic but does not establish native browser interoperability.

### C2 — Implement a fork-based consumer adapter

- [ ] Add a small retrieval-provider interface to AskNowNYC if one does not already exist. Wrap existing local retrieval as the default provider. Introduce a feature-flagged Law Reader adapter in a separate experiment branch; no change to the default production path.
- [ ] Discover only allowlisted provider origins and tools. Validate tool metadata/input schema and result schema; use bounded inputs, result count, payload size, timeouts and cancellation. Handle registration readiness and frame lifecycle. Never allow the LLM or returned tool data to choose arbitrary origins, tools or navigation destinations.
- [ ] Use the consumer adapter for search/candidate selection. Convert results to stable internal citation/evidence references. Resolve full legal passages and needed context only through documented, authorized sources. If search snippets or navigational results lack complete text or provenance, return sources-only or fall back to local retrieval; do not generate an answer from incomplete snippets by default.
- [ ] Determine if a separate read-only `get_section`/`get_version` tool or approved static data interface would be useful to supply full source text/version. Such tools are **follow-up proposals**, not obligations under #70. Reuse existing regular MCP/data interfaces where appropriate, but a Node MCP server is not magically browser-callable. Do not introduce a backend just to force WebMCP.
- [ ] Compare upstream and local snapshot version metadata; label mixed-source results and never silently combine incompatible versions. Deduplicate by book-qualified section and passage IDs, preserve publisher links, and display where evidence came from. Treat the provider as a source of candidates/text, not as an authority validating the AI answer.
- [ ] Route validated evidence through the current on-device source and rule checks. Use direct app orchestration for tool calls, evidence validation, and the resident reply.
- [ ] Implement immediate fallback on unavailable provider, denied permission, invalid results, timeout, unsupported browser or incomplete evidence. Keep exact citation/source-only routes available without experimental tools. No repeated silent retries.
- [ ] Add clear opt-in experiment labeling and privacy disclosure: a search query sent to a provider frame crosses a trust boundary even if inference stays on-device. Verify whether provider execution causes network requests or logs; default to local mode and avoid sending sensitive/personal questions to external contexts. Limit shared content to needed search terms; never send entire chat history or private user data. Do not claim cross-origin mode is fully private unless measured and supported.

**Done when:** on the controlled fork, a synthetic question can produce a traceable legal search result and, where full evidence is available, a local answer. Without the feature flag/permissions the app works unchanged. Unauthorized and unsupported cases pass negative tests.

### C3 — Evaluate whether integration is worth maintaining

- [ ] Compare local keyword, local hybrid, Law Reader Pagefind via WebMCP, and an optional combined candidate strategy on matched questions. Control for corpus coverage and version: report matched-corpus results separately from expanded-coverage benefits. Compare native provider tool outputs against the existing human site results.
- [ ] Measure retrieval/answer accuracy, required-section recall, latency, data/model downloads, peak memory (where measurable), fallback frequency, browser coverage, privacy/network behavior and maintenance burden. Measure actual evidence availability, not just successful tool invocation.
- [ ] Build a clear demo with synthetic questions: (1) standalone AskNowNYC, (2) AI agent using Law Reader tools, (3) optional combined workflow through the controlled fork, (4) graceful fallback. Label everything experimental, unofficial and tested only on recorded browser configurations.
- [ ] Produce an architecture decision record comparing these options:
  - Keep independent applications with shared versioned upstream data (simplest and most portable).
  - Add optional native WebMCP integration through authorized frames (requires support and coordination).
  - Use a documented static data/index interface or same-origin shared module instead if it meets the goal more simply; evaluate CORS, hosting and versioning only with maintainers' approval.
  - Offer an optional AskNowNYC-style local AI interface within Law Reader itself, sharing direct search functions, if BetaNYC wants it. This avoids cross-origin integration but is a separate UI/product decision.
- [ ] Do not choose WebMCP merely for novelty. If it adds complexity without meaningful coverage, freshness, interoperability or maintenance benefits, recommend independent/shared-data architecture. Preserve useful #70 work regardless.

**Done when:** a reproducible proof or documented blocker, comparative results and a reasoned proposal exist. No official production integration is assumed.

## 9. BetaNYC collaboration and human approval gates

### G1 — Upstream #70 contribution

Independent work includes inspecting public code, forking, developing, testing, and preparing a draft patch. Check for duplicate work and obtain the project owner's authorization before submitting from a fork. BetaNYC maintainers control issue assignment, scope, review, merge, and official deployment.

- [x] Check #70 and related development. On December 3 the issue was open and unassigned, with no competing implementation found. Upstream `main` matched the local patch base.
- [x] Ask the maintainers if they would welcome the patch. [GitHub check-in](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70#issuecomment-7400258313)
- [x] Recheck the base and submit the draft from a fork. The project owner authorized submission before a maintainer reply. [Draft PR #101](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/101) was submitted against `main` with `Closes #70`.
- [x] Close out maintainer review. The maintainer supplied the requested changelog, About and README edits and shipped both original commits in [PR #105](https://github.com/BetaNYC/nyc-charter-laws-rules/pull/105). The superseded draft closed and #70 is complete.

### G2 — Official interoperability (only if both teams agree)

Before changing official behavior, obtain explicit agreement on:

- Whether Noel wants browser-agent support alone, an optional client-side AI interface, a cross-site connection, or a different architecture entirely.
- Tool contracts and versioning, full evidence retrieval and source freshness; which tools are read-only versus navigational.
- Allowed exact origins, iframe/permissions policy, any hosting configuration needed, privacy implications, fallback behavior and experimental support limits. No wildcard exposure or weakening unrelated security controls.
- Code/data attribution and reuse rights, accessibility, legal-review responsibility, branding and which team maintains each component.
- Staging environments, acceptance tests, rollbacks, review ownership and deployment authorization.

Only after approval: open a separate integration proposal/PR, validate on approved staging origins, review with both teams, and release behind a reversible feature flag if approved. No changing BetaNYC DNS, Pages settings, production headers, origin trials or deploy workflows independently. No automatic official deployment from this plan.

**Possible future discussion:** The citation and search tools shipped through #105. If BetaNYC is interested in using them from AskNowNYC, start with the local feasibility test in C1 and review the results together before proposing a Law Reader change.

## 10. Release criteria and risk register

These are proposed engineering gates, not claims of current performance or legal advice. Establish numerical latency and quality targets after the baseline and report the actual sample sizes. Require review for public reliability claims.

| Risk | Mitigation / gate |
|---|---|
| Experimental browser APIs change or are unavailable | Pin versions; feature detect; real-browser and unsupported-browser tests; default local fallback |
| Cross-origin frames blocked or permissions denied | Controlled fork spike first; no security bypass; official approval required |
| Provider search returns only snippets or navigates | Treat as candidate locator; require actual validated full evidence or abstain/fallback |
| Corpus gaps and stale law | Versioned source metadata, coverage display, reproducible ingestion, freshness/rollback policy |
| Small LLM makes incorrect legal interpretation | Separate retrieval/answer evaluation; citations and excerpts; exception checks; independent review; abstention |
| Benchmark overfitting | Held-out section-family split, no per-question hacks, report tuned examples and new test sets |
| Large model/index download, low-end devices | Sources-only, lazy loading, profiling, optional AI, no silent remote fallback |
| Query or sensitive info leaks across origins | Opt-in, minimize transmitted terms, allowlists, network/storage audit, local default |
| Prompt injection in legal/tool data | Treat as untrusted evidence, constrain tool execution and validate outputs |
| Upstream scope creep and deployment breakage | Isolate #70, preserve existing CI and site build, no new dependency/server, independent PRs |
| License or branding ambiguity | Verify code and data terms separately, attribute, obtain permission where necessary |

A release candidate should have: green relevant regression tests (or documented baseline failures), reproducible data/model versions and evaluation results, no fabricated citations in deterministic validation fixtures, clear handling of insufficient evidence, tested browser fallback, accessibility checks, and a documented privacy audit. Passing a benchmark never proves universal correctness. Any unresolved severe legal accuracy or privacy issue blocks expansion of the affected feature.

## 11. How to run Codex progressively

Place this file in the AskNowNYC project root as `plan.md`; keep a local copy available in the Law Reader fork without committing it to upstream by default. Keep the repositories independent. If Codex can only access one repository at a time, work on P0/A/B in separate sessions and use the progress notes as the handoff; the integration spike can use a shared local workspace later.

**First prompt:**

> Read plan.md in full. Execute P0 only. Inspect both repositories if accessible; otherwise audit the current checkout and document the missing checkout. Record exact revisions, existing architecture, current upstream issue status, browser/API support, baseline commands and test results. Preserve all uncommitted work. Do not change production code, deploy, or submit anything upstream. Create or update the local engineering progress notes. Stop and summarize the next steps.

**After P0:**

> Read plan.md and the engineering progress notes. Execute milestone [ID] only. Use existing code and tests, keep changes scoped, run verification, record results and update the milestone status. Do not continue into the next milestone or cross an approval gate. If blocked, report the precise reason and a safe alternative.

Suggested order if one person is driving both projects: `P0 -> A1 -> A2 -> A3 -> B1 -> B2 -> B3 -> B4 -> C1 -> C2 -> C3`, with G1 whenever A3 is ready and the owner approves outreach. C1 can be run immediately after A2 in parallel with B work, since feasibility may inform whether C2 is worthwhile. Never wait for upstream approval to improve the standalone application.

### Progress note template

```markdown
## Milestone [ID] — [date]
- Status: not started / in progress / tested / blocked / approved
- Repositories, revisions and branch names:
- Scope and decisions:
- Changed files:
- Commands and actual results:
- Browser/device/version/flags:
- Benchmark deltas and limitations:
- Manual verification or external approval still required:
- Rollback notes:
- Next milestone:
```

## 12. Reference sources (reviewed December 2, 2026)

Use these as primary references and re-open before implementing experimental APIs or upstream changes. Repository documentation establishes the described baseline; it is not an executed code audit. The exact source-tree internals and real browser behavior must be checked in P0/A/C.

1. [AskNowNYC repository and README](https://github.com/rohanramnarain/AskNowNYC) — baseline retrieval, ingestion, on-device model, verification, privacy, test and hosting commands.
2. [AskNowNYC package manifest](https://github.com/rohanramnarain/AskNowNYC/blob/main/package.json) — scripts and dependency versions.
3. [AskNowNYC public retrieval report](https://asknownyc.web.app/search-performance/) — retrieval evaluation, not a legal answer validation study.
4. [BetaNYC legal corpus and Law Reader repository](https://github.com/BetaNYC/nyc-charter-laws-rules) — regular MCP, legal index, site generation, licenses and upstream workflow.
5. [Issue #70: WebMCP tools](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70) — exact upstream task and acceptance criteria.
6. [Issue #62: local site build](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/62); [Issue #64: publish site](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/64); [Epic #68](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/68) — dependencies and project context.
7. [BetaNYC AI Tools for NYC's Democracy](https://www.beta.nyc/featured-tools/ai-tools-for-nyc-democracy/) — open civic AI infrastructure and the regular MCP ecosystem.
8. [WebMCP community-group draft](https://webmachinelearning.github.io/webmcp/) — draft dated December 2, 2026 when reviewed; API, lifecycle, in-page discovery, security and permissions.
9. [Chrome WebMCP overview](https://developer.chrome.com/docs/ai/webmcp) — local testing, experimental rollout and permissions policy.
10. [Chrome agentic JavaScript tools guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/agentic-javascript-tools) — provider/consumer distinction, cross-origin exposure, lifecycle, testing and current APIs.
11. [Chrome imperative API guide](https://developer.chrome.com/docs/ai/webmcp/imperative-api) — registration and cross-origin iframe permissions.
12. [Official NYC code publisher](https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview) — verify current legal text, definitions and exceptions independently of cached copies.

---

**Definition of success:** a stronger independent AskNowNYC, a small tested Law Reader contribution that addresses #70, and a credible experimental integration demo or documented reason not to pursue it. The official collaboration is a decision for both teams, not a technical assumption.
