# B34 routing baseline

## Frozen pilot

The [150-question fixture](pilot-150.tsv) was written and labeled before the baseline ran. These are assistant-authored research prompts that approximate everyday wording. They include phrasing, spelling, and location variation and cover every registered tool. No resident supplied questions or labels for this pilot. Recruit consenting residents for the independent follow-on and freeze a separate holdout split by author and scenario before tuning.

Every row records the expected capability and, where the registry groups tasks together, the subtool after `/`. The marker `|` in a draft marks the earliest point at which the intended task or need to choose is reasonably clear. It can precede the address, date, direction, or other detail required to answer. Open fragments and unsupported questions have no marker. Remove it before replay. Stable case IDs follow row order. The fourth column contains natural wording in English and a small Spanish stress slice. Draw no language-wide conclusions from that slice.

| Expected response | Meaning |
|---|---|
| `route` | Route to the named task. The lookup and evidence still have to support the answer. |
| `needs-fact` | Route to the named task and ask for the missing information. |
| `clarify` | Recognize the task and clarify the unresolved subject or choice inside its data. |
| `coverage` | Recognize the topic and explain the lookup's limit. |
| `choice` | Ask the user to choose between the labeled tools before running either one. |
| `pending` | Leave the route open because the draft has no clear task yet. |
| `out-of-scope` | Leave a specific category unselected and acknowledge that the service cannot do this task. |

## Replay

Run `npm run build` and then `node scripts/check-b34-routing-baseline.mjs` with Playwright available. Set `ASKNOWNYC_PLAYWRIGHT` and `ASKNOWNYC_CHROME` to explicit paths if needed. An optional output path overrides `.cache/b34/report.json`.

The runner imports the current production resolver, selected subtool parsers, and the dispatch function into a clean Chromium context with the network disabled. It probes each word boundary, each cue, and each final question in the fresh homepage context. Dispatch callbacks capture the chosen tool locally. A second pass drives the production composer in desktop and mobile headless Chrome. It reads the actual submit button and form label after each draft event. The submit label is the visible route cue for this baseline. A selected shortcut can still display as active independently of that label. Neither probe needs instrumentation in the shipped app.

Routing is scored separately from answer quality. The capability score checks what was selected, including distinctions grouped by the registry. The visible score uses the granularity the existing submit button exposes. Both legal tasks have one visible **Search laws** label, for example. An early label can be premature even if it eventually turns out to match. The runner checks a small sample of actual submissions and tests network paths and browser storage using a synthetic marker. A route match alone does not establish that a downstream parser asked the right follow-up, that an address matched, or that the answer and source were correct. No scene uses real personal information or production logs.

## December 23 baseline

Production source commit `34cd5c5b3d900a5d418ffe3c6ed3d1be916c528c`. Home bundle `home-DBG3SUOZ.js`. Legal corpus `0403bf96bf2347d0`. The 111-file build had asset-list SHA-256 `91dacda3b8ae530c7496938897852cbe4569aaffe7e20a1dba09d09e727d7db2`. The frozen fixture SHA-256 is `cb2a7e059cf18271d88c3de218a82fb3af97269b6aff6e159364942aa700abb5`. [Per-question outcomes](baseline-2026-12-23.tsv)

Both layouts used headless Chrome 159.0.8154.113 at 1440 × 960 and 390 × 844 with touch emulation. The browser clock was fixed to 8 p.m. New York time on December 23 and Data Saver was on. Each layout replayed the same 150 drafts and 1,941 checkpoints, including the empty starts. Their displayed sequences were identical. Each made six fixed same-origin requests during typing. With 12 actual submissions and one privacy-marker check, desktop and mobile made 131 and 129 fixed same-origin GETs respectively. No disallowed request or marker in the checked browser storage was observed. The build and all 1,020 tests passed before the edit to the composer.

| Measure | Baseline per layout |
|---|---:|
| Exact route or subtool on completed task-bearing questions | 112/129 (86.8%) |
| Exact route on the direct-route subset | 73/82 (89.0%) |
| Correct tool for questions with a missing fact | 31/37 (83.8%) |
| Correct visible label at the annotated cue | 106/129 (82.2%) |
| Correct visible label on completed task-bearing questions | 115/129 (89.1%) |
| Displayed labels that were both timely and correct | 653/1,791 (36.5%) |
| Drafts with at least one change between nonempty checkpoints | 120/150 |
| Marked non-law cases that showed **Search laws** early | 125/126 |
| Multi-tool cases that offered the expected choice | 0/6 |
| Completed no-intent drafts that stayed neutral | 0/5 |
| Out-of-scope cases recognized by the resolver | 0/10 |

The displayed-label timing metric gives credit only at or after the case's annotated cue. All 884 nonempty checks before such a cue showed a specific tool. The 129 task-bearing prompts include direct routes, missing facts, clarifications within one tool, and requests outside the named tool’s dataset coverage. The resolver returned **Search laws** on all ten out-of-scope questions. The answer layer may still decline some of those requests. The route score does not claim to measure that behavior.

Eight of 12 actual submit spot checks met their specific assertion on each layout. The four misses were district 311 routing, alternate-side parking, a combined district and license question, and a train timetable question. The 375 Pearl St contract, missing-lease clarification, and refusal to link the data center funding all passed in the browser.

| Case | Expected | Observed on the completed draft |
|---|---|---|
| q009 · Address first, then “what council district are we in?” | District maps | Search nearby |
| q040 · “check stormwater flooding in oakland gardens” | Stormwater and a street-address prompt | Search laws |
| q068 · Queens versus citywide poverty rate | Poverty rates | Neighborhood data recognized the category but did not resolve the rates lookup |
| q084 · “number of service requests logged with 311” | District 311 count | District map for Brooklyn Community District 4 |
| q092 · “alt side parking on christmas day” | Alternate-side parking | Search laws |
| q124 · “choques con ciclistas heridos” | Traffic crashes | Search laws in this Spanish stress case |
| q129 · Council district plus nearby licenses | A choice between tools | Neighborhood activity |
| q133 · “375 Pearl St, Manhattan” | Neutral until the task is clear | Search nearby |

Prioritize the neutral state, common overlap pairs, and missing-fact prompts in B34.2. Five key gaps are address-first routing, alternate-side parking phrased as street cleaning, district data versus district maps, combined requests, and unsupported prompts falling through to law. The pilot is suitable for regression and tuning. Reserve fresh independently authored questions for the release comparison.

## B34.2 typing and edit replay

Replayed the frozen fixture against the local candidate in headless Chrome 159.0.8154.113 at 1440 × 960 and 390 × 844 with touch emulation. Each layout ran the 1,941 original checkpoints and 750 edit checkpoints. For every draft the runner deletes the final character, backs up before its cue, restores the draft, inserts text in the middle, and removes that insertion. All edits kept the value, caret, and focus, and each restored draft returned to its original route. A separate browser check replaces the intent clause after `375 Pearl St` and verifies that the proposal changes from the contract timeline to the permit history. The [per-question trace](replay-2026-12-23.tsv) records the completed route, button labels, and the five edit outcomes. Both layouts produced identical traces.

| Measure per layout | Frozen baseline | B34.2 |
|---|---:|---:|
| Exact completed route or subtool | 112/129 | 117/129 |
| Correct visible label at the annotated cue | 106/129 | 107/129 |
| Correct visible label on completed task-bearing questions | 115/129 | 119/129 |
| Displayed labels that were both timely and correct | 653/1,791 | 673/847 |
| Specific labels at pre-cue checkpoints | 884/884 | 152/884 |
| Drafts with at least one change between nonempty checkpoints | 120/150 | 127/150 |
| Marked non-law drafts that showed **Search laws** early | 125/126 | 0/126 |
| Multi-tool prompts that offered the expected choices | 0/6 | 6/6 |
| Completed no-intent drafts that stayed neutral | 0/5 | 5/5 |
| Out-of-scope cases recognized by the resolver | 0/10 | 10/10 |
| Actual submit spot checks meeting their assertion | 8/12 | 12/12 |

Each of the six tool-choice questions showed both options from a fresh box and after a previous lookup. The extra route changes include drafts moving from neutral to a specific tool as the question becomes clear. The replay observed only fixed same-origin asset requests and found no private marker in the page URL or the checked browser storage. Its resolver probe ran offline. The separate guidance and autocomplete checks cover touch, keyboard, composition input, and warm offline use.

The candidate's home bundle was `home-BhRZeHBs.js`, with legal corpus `0403bf96bf2347d0`. Rebuild and run `node scripts/check-b34-routing-baseline.mjs .cache/b34/b34.2-final.json` to record the full trace. This replay used the same frozen fixture digest as the baseline.

The 12 route misses include a construction variance request sent to the district map, a live elevator-status request routed to a district map, and unsupported wording for outdoor heat, street trees, seating, and housing heat. Two recognized poverty questions did not resolve their subtool. A Spanish pantry question and a Spanish cyclist-injury question stayed neutral. The case trace records the misses for the next iteration. This pilot measures routing decisions and a sample of browser replies. Independent questions and answer accuracy are evaluated separately.

## B34.3 evidence before labels

The local resolver now uses the subject of a question as evidence for a tool. Generic location, payment, broadband, food, and heat wording can stay neutral until the requested lookup is clear. New inferred labels wait for a 360 ms pause on single-character edits. Once visible, a label stays while its tool still matches the draft. Pasting a question or submitting uses the current wording immediately. On-screen choices let the reader decide which supported lookup to run when the question contains two intents.

The [per-case trace](replay-b34.3-2026-12-23.tsv) uses the same frozen questions and cue lengths. Both desktop and mobile headless Chrome produced the same results.

| Measure per layout | B34.2 | B34.3 |
|---|---:|---:|
| Exact completed route or subtool | 117/129 | 129/129 |
| Correct visible label at the annotated cue | 107/129 | 115/129 |
| Correct visible label on completed task-bearing questions | 119/129 | 129/129 |
| Displayed labels that were both timely and correct | 673/847 | 726/846 |
| Specific labels at pre-cue checkpoints | 152/884 | 116/884 |
| Pre-cue labels that differ from the expected category or choice | 53/884 | 21/884 |
| Marked non-law drafts that showed **Search laws** early | 0/126 | 0/126 |
| Multi-tool prompts that offered the expected choices | 6/6 | 6/6 |
| Completed no-intent drafts that stayed neutral | 5/5 | 5/5 |
| Out-of-scope cases recognized by the resolver | 10/10 | 10/10 |
| Actual submit checks meeting their assertion | 12/12 | 24/24 |

The actual submits include the 12 earlier misses. They check the city coverage reply for Newark, the Nov 28 permit record, the official MTA live-status handoff, five place prompts, the two poverty lookups, the street-tree inventory, and the cited apartment heating rule. The housing reply gives both time bands and the outdoor condition. It leaves the choice of which applies to the circumstances open. The five place checks cover stormwater, outdoor heat, the Spanish pantry request, public seating, and cyclist injuries. The MTA check verifies the link and does not claim to know the elevator’s current status.

The 150-question comparison measures the settled decision at each word-boundary checkpoint. A separate native-keyboard sequence measures the typing pause, stable active category, and cancellation after deletion. The high-risk overlap checks exercised all six tool choices before and after prior lookup. No lookup started before a choice. The independent holdout remains open, along with the 98% timed-label target. These are routing results for a tuning fixture, with specific downstream checks where the runner made actual submissions.

The build used `home-DRyQkZA9.js` and legal corpus `0403bf96bf2347d0`. Each layout made six fixed asset requests during typing and 299 over the full run, with zero disallowed requests. The resolver probe ran offline. Use `node scripts/check-b34-routing-baseline.mjs .cache/b34/b34.3-final.json` after building to regenerate the full trace.

## B34.4 release check

The [70-question holdout](holdout-2026-12-24.tsv) was written and labeled before the changes for this milestone. It contains new assistant-authored scenarios and phrasings across all 29 capabilities, with no exact duplicates of the pilot. Its SHA-256 is `84b546f44f292f5dedca267c451cb8bfe32eec3d1cc676fef1f51542b33025c3`. The router was tuned using the earlier 150 questions. The holdout provides a fresh transfer check. Independent resident-authored evidence is still open.

Run `npm run build` and `node scripts/check-b34-routing-baseline.mjs --holdout .cache/b34/b34.4-holdout.json` with headless Chrome and Playwright configured. The browser submits every held-out question. The scoring also checks the exact tool or subtool in the offline resolver, the visible label, and the offered options for a mixed request. A prepared copy of B34.3 was replayed for a like-for-like comparison. The date was fixed to the original pilot's test time so the two builds received the same date context. The expected routes, cue positions, and release thresholds were held fixed. Browser checks replay fixed outdoor-heat assets from the pinned local copies when needed.

### December 24 outcomes

**Release held.** Both layouts produced the same routing scores. The candidate passed the overall supported-route gate and the final-label gate. It missed the per-task, ambiguity and abstention, and timed-label gates. No Firebase deployment was made. [Per-question trace](holdout-results-2026-12-24.tsv) · [Per-task counts](holdout-by-task-2026-12-24.tsv)

| Holdout measure per layout | B34.3 | B34.4 | Release threshold |
|---|---:|---:|---:|
| Exact supported route with a matching browser submit | 43/45 | 43/45 (95.6%) | 95% |
| Supported tasks that met their individual threshold | 38/40 | 38/40 | All at 90% or higher |
| Correct handling of mixed or out-of-scope requests | 15/16 | 15/16 (93.8%) | 95% |
| Specific labels that were timely and correct | 326/400 | 325/383 (84.9%) | 98% |
| Correct final label on a supported request | 44/45 | 44/45 (97.8%) | 90% |
| Mixed requests with the expected choice and no lookup before selection | 6/6 | 6/6 | All |
| Wrong category shown before the annotated cue | 33/286 | 17/286 | Measured |
| Any specific category shown before the cue | 72/286 | 56/286 | Measured |

The candidate classed 67 of 70 prompts correctly by exact route and expected browser action, including 65 of 67 English prompts and two of three Spanish prompts. Nine of ten unsupported questions stayed neutral. Two supported tasks scored zero of one, so the overall average hides gaps. The Brooklyn and Staten Island poverty comparison opened the right category, but the parser read “2024 poverty rates, Brooklyn” as a street address. The Spanish pantry request did not connect “dime cómo solicitar” to the SNAP handoff. A question about filing a crash report opened the historical crash tool. These failures were recorded without changing the candidate or its scoring after viewing the holdout.

On the 150-question pilot, all 129 task-bearing requests still selected the expected route and all six choices still worked. Wrong pre-cue labels dropped from 21 to seven. Each remaining pilot mismatch was a first phrase that can stand as its own query, followed later by a second subject. When the connector appears, the composer now returns to neutral until the continuation can be understood. A keyboard replay confirmed the status prompt in Chrome’s accessibility tree and the option buttons after completing the second intent. This checks the accessibility markup and keyboard flow in headless Chrome. A screen reader listening session remains open.

Chrome 159.0.8154.113 replayed 834 word-boundary and 350 edit checkpoints and submitted all 70 holdout questions at both 1440 and 390 px using `home-Cakvlwes.js`. The privacy check allowed fixed build assets and fulfilled one pinned heat CSV request per layout from local data. It recorded zero disallowed requests and found no private test marker in the URL, headers, request bodies, or checked browser storage. The resolver probe ran with networking disabled. The 320 px guidance and autocomplete checks and the 77-question desktop and mobile place-input replay passed. The build and all 1,043 unit tests passed.

### Second December 24 holdout

The [second 70-question holdout](holdout-2026-12-24-round2.tsv) was frozen before repairing the three earlier failures. Its SHA-256 is `114d19bf083b977bd74c0b0ba7ce8d1cbb02b94f03d4ba72d40c7e563d1065a7`. It covers all 29 capabilities and has no exact duplicates of either earlier set. The original three failures are now separate browser regressions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round2 .cache/b34/b34.4-round2-after.json` with the production build, Playwright and Chrome. The same gate calculations apply. The questions here were assistant-authored and do not replace resident testing.

The exact previous misses passed at 1440 and 390 px. The Spanish pantry request showed the Spanish ACCESS NYC SNAP source. The 2024 poverty reply showed **25.4% in Brooklyn**, **19.4% in Staten Island**, and **24.3% citywide** from the local snapshot. Asking how to report a crash showed a static NYC311 source link and made zero requests on submit. Requests for a copy use the separate NYC311 guide. [Reporting a crash](https://portal.311.nyc.gov/article/?kanumber=KA-01220) · [Requesting a crash report](https://portal.311.nyc.gov/article/?kanumber=KA-03073)

| Holdout measure per layout | Previous candidate | Second candidate | Release threshold |
|---|---:|---:|---:|
| Exact supported route with a matching browser submit | 41/46 | 45/46 (97.8%) | 95% |
| Supported tasks that met their individual threshold | 36/40 | 39/40 | All at 90% or higher |
| Correct handling of mixed or out-of-scope requests | 14/15 | 15/15 | 95% |
| Specific labels that were timely and correct | 321/380 | 328/383 (85.6%) | 98% |
| Correct final label on a supported request | 43/46 | 45/46 | 90% |
| Mixed requests with the expected choice and no lookup before selection | 6/6 | 6/6 | All |
| Wrong category shown before the annotated cue | 10/294 | 10/294 | Measured |
| Any specific category shown before the cue | 49/294 | 54/294 | Measured |

The new wording rules fixed premature decisions on unfinished continuations and warm-temperature prefixes in targeted checks. Across the new set, wrong early labels stayed at ten and all early labels rose by five. Timely label precision improved from 84.5% to 85.6%, still below the gate. “How many curbside rain gardens are close to 134 7th Ave, Brooklyn?” stayed neutral, so Rain gardens missed its individual task threshold. The candidate passed 66/67 English prompts and 3/3 Spanish prompts under the joint route and browser check. No deployment was made. [Per-question trace](holdout-round2-results-2026-12-24.tsv) · [Per-task counts](holdout-round2-by-task-2026-12-24.tsv)

Headless Chrome 159.0.8154.113 replayed 840 typing checkpoints, 350 edits, and 70 actual submits on both desktop and mobile using `home-cjQqjwoD.js`. The 150-question pilot retained 129/129 exact tool routes and all six choices. The holdout observed 625 fixed asset requests on desktop and 623 on mobile, plus two pinned heat requests per layout served from local fixtures. Zero requests with test questions or addresses were observed, and the checked storage contained no private input. The resolver probe was offline. The build, 1,047 unit tests, and all 77 existing place-input checks at both widths passed.

### Third December 24 holdout

The [third 70-question holdout](holdout-2026-12-24-round3.tsv) was frozen before the rain-garden and preview changes. Its SHA-256 is `d87e11cde842f039920d3c48f4bdcf202187394a3ab3944e6ec298c638700e01`. It covers all 29 capabilities and has no exact duplicates of the earlier sets. These prompts are assistant-authored. Unit and browser fixtures explicitly preserve routing on submit while the inferred label waits for a missing part of the text. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round3 .cache/b34/b34.4-round3-final.json` after the production build to replay the fixture against the same release gates.

Both “close to” and “close by” routed to Rain gardens. The original 134 7th Ave example now opens the rain-garden reply and asks the reader to confirm the address because the local address index has no exact match for it. The same “close to” question at 360 Adams St returned one matching installation at P.S. 261, with its inline map and DEP asset link. [DEP asset 142227](https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=142227)

| Measure per layout | Previous candidate | Fresh holdout run | Revised regression run | Release threshold |
|---|---:|---:|---:|---:|
| Exact supported route with matching browser submit | 44/47 | 46/47 | 46/47 (97.9%) | 95% |
| Supported tasks meeting their individual threshold | 38/40 | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 311/365 | 253/304 | 323/373 (86.6%) | 98% |
| Correct final label on a supported request | 45/47 | 47/47 | 47/47 | 90% |
| Mixed requests with the expected choice and no lookup before selection | 6/6 | 6/6 | 6/6 | All |
| Wrong category shown before the annotated cue | 17/293 | 17/293 | 17/293 | Measured |
| Any specific category shown before the cue | 53/293 | 50/293 | 49/293 | Measured |

The initial guard suppressed otherwise useful labels while readers added location or date qualifiers. The revised guard keeps an established label during those edits and waits on incomplete citation, legal requirement, and crash wording. The final run used the same holdout as regression evidence. The exact-text request for Charter § 431 was still dispatched to the legal summary route, despite the correct visible **Search laws** label. Both the per-task and timed-label gates failed, so Firebase stayed on the existing release. The revised candidate passed 66/67 English prompts and 3/3 Spanish prompts under the joint route and browser check. [Per-question trace](holdout-round3-results-2026-12-24.tsv) · [Per-task counts](holdout-round3-by-task-2026-12-24.tsv)

Headless Chrome 159.0.8154.113 replayed 826 typing checkpoints, 350 edits, and 70 browser submits on each layout. The revised build used `home-BX8BamRF.js`, retained 129/129 exact routes on the 150-question pilot, and passed all 77 place-input cases at both widths. Address autocomplete, keyboard interactions, accessibility markup, and warm offline guidance were verified. The browser captured only fixed asset requests and served pinned heat files from local fixtures. There were zero disallowed requests and no test question or address data in checked requests or storage. The build and all 1,052 unit tests passed.

### Fourth December 24 holdout

The [fourth 70-question fixture](holdout-2026-12-24-round4.tsv) was frozen before the Charter and preview changes. Its SHA-256 is `9770f8619f1f4fa9ed6b051548acdf163a8380d85dadb8c0624e70b8a5ccfcb7`. The assistant-authored prompts cover all 29 capabilities with no exact duplicates of earlier sets. The frozen prompts and existing gates apply to the previous and revised builds. The original Charter § 431 request is a separate browser regression that checks the expanded local source, its publisher link, and the absence of a rule summary. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round4 .cache/b34/b34.4-round4-after.json` after building.

The previous miss now opens the exact Charter text in the chat, while the original question stays in the textbox. Both browser layouts verified the expanded passage and the publisher link. Asking a substantive question about a citation still uses the existing question flow. The fresh Charter and Administrative Code text requests both reached the **Citation lookup** reply, where the prior build showed **Legal sources**. [Charter § 431 at the publisher](https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCcharter/0-0-0-1617)

| Measure per layout | Previous candidate | Fourth candidate | Release threshold |
|---|---:|---:|---:|
| Exact supported route with matching browser submit | 47/47 | 47/47 | 95% |
| Supported tasks meeting their individual threshold | 40/40 | 40/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 15/15 | 15/15 | 95% |
| Specific labels that were timely and correct | 335/406 (82.5%) | 335/401 (83.5%) | 98% |
| Correct final label on a supported request | 47/47 | 47/47 | 90% |
| Mixed requests with the expected choice and no lookup before selection | 6/6 | 6/6 | All |
| Wrong category shown before the annotated cue | 17/300 | 17/300 | Measured |
| Any specific category shown before the cue | 70/300 | 65/300 | Measured |

The narrower rules suppressed five premature labels without removing any timely labels in this set. The wrong-category pre-cue count stayed at 17, mostly where a completed-looking first clause later turned into a request for two tools. The pilot retained 129/129 exact routes and reduced pre-cue labels from 98 to 92. The timed-label gate still failed. Firebase stayed on the existing release. [Per-question trace](holdout-round4-results-2026-12-24.tsv) · [Per-task counts](holdout-round4-by-task-2026-12-24.tsv)

Headless Chrome 159.0.8154.113 used `home-BycJdTs_.js` to replay 830 typing checkpoints, 350 edits, and 70 submits per layout, with 67/67 English and 3/3 Spanish prompts passing the joint routing and browser check. Browser requests were for fixed assets, plus one pinned heat asset served from a local fixture on each layout. No test questions or addresses were observed in requests or checked storage. The production build, all 1,056 unit tests, the 77 place-input cases per layout, and the deterministic browser suite passed. The legal retrieval benchmark was rerun and all published query ranks stayed the same.

### Fifth December 24 holdout

The [fifth 70-question holdout](holdout-2026-12-24-round5.tsv) was frozen before the label timing change. Its SHA-256 is `97762fc98c9919fb68f8bcc73e2963192cd56429e4913dc82dbb5285ca673786`. It covers all 29 capabilities and has no exact duplicates of earlier sets. These questions and cues were written by the assistant. They remain a rehearsal for resident-authored testing. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round5 .cache/b34/b34.4-round5-after.json` after building.

The fourth holdout counted 65 specific labels before their cues. Of these, 48 matched the eventual category and 17 pointed to a different category. One additional checkpoint showed a single category at the point a mixed request should have prompted for a choice. The strict replay replaces the entire draft at each checkpoint, so it measures what the composer shows for an isolated prefix. Native single-character typing uses a pause before a new category appears. A complete first clause can still look like a single request until a reader adds another one.

The candidate waits on unfinished qualifiers and partially written second requests. A withdrawn label must settle again before it can reappear during typing. Enter uses the current resolver result even during that wait. The 826 resolver checkpoints were identical across builds. Native browser tests verified a pause during an incomplete filter, a completed choice between two tools, immediate submission while the button still says **Check question**, and an established location lookup while the address is typed.

| Measure per layout | Previous build | Fifth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 48/48 | 48/48 | 95% |
| Tasks meeting their individual threshold | 40/40 | 40/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 270/355 (76.1%) | 261/332 (78.6%) | 98% |
| Correct final label on a supported request | 48/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the annotated cue | 20/366 | 16/366 | Measured |
| Any specific category before the annotated cue | 81/366 | 68/366 | Measured |

The candidate suppressed 13 early labels and one label on an unsupported draft. It also withheld nine labels at or after a marked cue while the reader was mid-qualifier. Both builds retained all 52 correct final labels, including four coverage cases. The unchanged miss was a request to pay a DOB permit fee that opened permit history. Both builds passed 66/67 English and 3/3 Spanish prompts under the joint route and browser check. On the fourth holdout, which had already been inspected for diagnosis, timing improved from 335/401 (83.5%) to 318/358 (88.8%), and all 47 supported submits and six mixed-tool choices still passed on both layouts. Timing and cautious handling failed the fresh release gates. Firebase stayed on the existing release. [Per-question outcomes](holdout-round5-results-2026-12-24.tsv) · [Per-task counts](holdout-round5-by-task-2026-12-24.tsv)

Headless Chrome 159.0.8154.113 replayed 826 draft checkpoints, 350 edit checkpoints and 70 submit checks per layout at 1440 and 390 px using `home-BCM8jV9B.js`. The resolver probe ran offline. The browser replay saw only fixed site asset requests, with no disallowed requests or test input in the checked URL or storage. The build, 1,057 unit tests and 77 place-input checks per layout passed. Guidance passed at 320 px as well as both primary widths. Address and civic autocomplete checks covered keyboard, touch and warm offline use.

#### Paced typing

Pass `--paced` alongside the holdout flag to replay the same questions with browser keyboard input. The runner types to the middle word boundary, reads the visible label, waits 425 ms and reads it again. Then it types the remaining text and checks the final label after another 425 ms. The mid-draft pause is chosen from the length of each question without consulting its annotation. This models two fixed pauses under automated typing and retains the strict draft-replacement release gate.

| Observation per layout | Previous build | Fifth candidate |
|---|---:|---:|
| Specific labels at the checkpoint before the first pause | 0/70 | 0/70 |
| Timely and correct labels at the mid-draft pause | 22/36 displayed | 19/30 displayed |
| Early labels at the mid-draft pause | 13 | 10 |
| Wrong early categories at the mid-draft pause | 3 | 2 |
| Correct final label across route, missing-fact and coverage cases | 52/52 | 52/52 |

The candidate showed fewer early labels and also held three labels that met the cue at the mid-draft pause. Both headless layouts produced the same counts. The request allowlist observed no disallowed traffic. This test uses automated typing and one fixed pause schedule. Collect resident-written examples with independently reviewed cue labels before interpreting these counts as what people see in everyday use.

### Sixth December 24 holdout

The [sixth 70-question holdout](holdout-2026-12-24-round6.tsv) was frozen before the DOB payment and preview changes. Its SHA-256 is `742349bb9349dc5dbd82ca2c85cc7bf17c0fecb896333661612fd36e555cf39e`. The questions cover all 29 capabilities, with a small Spanish slice and no exact duplicates of prior sets. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round6 --paced .cache/b34/b34.4-round6-after.json` after building.

Payment requests now show the City’s DOB NOW payment guide as a link. The exact fifth-round miss and an address-bearing payment request passed browser assertions for the guidance, the fixed source URL and the absence of a permit lookup. The fresh set added two payment phrasings, the only final resolver decisions that changed across builds. The composer also waits during incomplete relative clauses and generic permit mentions that have yet to distinguish nearby activity from construction history. [DOB NOW payment guide](https://www.nyc.gov/site/buildings/industry/payment-buildfaqs.page)

| Measure per layout | Previous build | Sixth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 45/48 | 45/48 | 95% |
| Tasks meeting their individual threshold | 37/40 | 37/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 12/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 251/332 (75.6%) | 247/318 (77.7%) | 98% |
| Correct final label on a supported request | 46/48 | 46/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 10/366 | 10/366 | Measured |
| Any specific category before the cue | 67/366 | 66/366 | Measured |

The candidate removed nine specific labels on unsupported drafts and one pre-cue label. It also withheld four labels that were correct at or after the marked cue. The paced replay had zero specific labels at the first checkpoint before the pause, 12 early labels and one wrong early category at the mid-draft pause, and 50/52 correct final labels including coverage cases, all unchanged. On the fifth holdout used as a regression, timing rose from 261/332 (78.6%) to 258/313 (82.4%), early labels fell from 68 to 55, and wrong early categories fell from 16 to 13. Supported routes remained 48/48 there, and mixed or out-of-scope handling rose to 14/14.

Three supported misses persisted in both builds on the fresh set. “Can I read the full text of Charter § 394” stayed neutral. The daytime heating request reached the general law search instead of the reviewed heat rule. “Permits for overnight construction” opened general permit history. The candidate passed 64/67 English and 3/3 Spanish question checks. Firebase stayed on the existing release because strict timing, supported routing and the individual task gates still fell short. [Per-question outcomes](holdout-round6-results-2026-12-24.tsv) · [Per-task counts](holdout-round6-by-task-2026-12-24.tsv)

Chrome 159.0.8154.113 ran 848 draft checkpoints, 350 edits, 70 submits and the paced replay on each layout with `home-Y1EowF-O.js`. The resolver ran offline. Requests were for fixed assets and two pinned heat downloads served from local fixtures per layout. The browser allowlist saw zero disallowed requests, with no test question or address in checked requests or storage. The production build, 1,062 unit tests, 129/129 pilot routes, 77 place-input checks per layout, permit-history browser suite, and guidance checks at 1440, 390 and 320 px passed.

### Seventh December 24 holdout

The [seventh 70-question holdout](holdout-2026-12-24-round7.tsv) was frozen before the Charter, heat, overnight construction and preview changes. Its SHA-256 is `f146d8a895621c123e39abf75b94508ecfaacf29e0bcfcf6238e7eee8dce638c`. It contains assistant-authored drafts across all 29 capabilities with no exact duplicates of prior fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round7 --paced .cache/b34/b34.4-round7-after.json` after building.

The original Charter wording now opens the locally indexed text and the publisher link. A daytime request with “52 outside” shows the cited 68°F minimum with the outdoor threshold and heat-season conditions. The original overnight-construction request opens the correct tool and asks for a street address because its address was unconfirmed. A confirmed address prompts for the date. The dated 350 5 Ave regression shows overnight permit windows including M2088210 and its source. The source text for Charter § 394 matches the pinned upstream section across four passages. [Charter § 394](https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCcharter/0-0-0-1603) · [HPD heat guidance](https://www.nyc.gov/site/hpd/services-and-information/heat-and-hot-water-information.page) · [DOB variance guidance](https://www.nyc.gov/site/buildings/dob/check-after-hour-variances.page)

| Measure per layout | Previous build | Seventh candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 38/48 | 42/48 | 95% |
| Tasks meeting their individual threshold | 32/40 | 34/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 206/277 (74.4%) | 225/282 (79.8%) | 98% |
| Correct final label on a supported request | 40/48 | 43/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 10/377 | 10/377 | Measured |
| Any specific category before the cue | 53/377 | 55/377 | Measured |

At the paced mid-draft pause, both versions showed seven early labels and one wrong early category per layout. Timely mid-draft labels rose from 15/23 to 16/23. Correct final labels including coverage cases rose from 44/52 to 47/52. The sixth holdout, used as a regression, improved from 45/48 to 48/48 supported routes and from 247/318 (77.7%) to 253/319 (79.3%) strict timing. The fresh holdout still fails the release gates for routing and labels. Its six remaining misses cover a Council district, a Spanish SNAP handoff, a playground accessibility question, a two-borough poverty comparison, alternate-side parking and restaurant grades. Firebase stayed on the existing release. [Per-question outcomes](holdout-round7-results-2026-12-24.tsv) · [Per-task counts](holdout-round7-by-task-2026-12-24.tsv)

Chrome 159.0.8154.113 ran 831 draft checkpoints, 350 edits, 70 submits, 13 focused checks and the paced replay per layout with `home-Dud3RVnN.js`. The offline resolver, intercepted network requests, and storage checks found no transmitted test questions or addresses. Corpus `6a280413e74f4225` contains 1,097 sections and 5,646 passages. Published retrieval ranks stayed the same. The production build, 1,070 unit tests, all 129 pilot routes, the deterministic legal browser suite, 77 place-input checks per layout and the five-borough after-hours browser suite passed.

### Eighth December 24 holdout

The [eighth 70-question holdout](holdout-2026-12-24-round8.tsv) was frozen before the six routing repairs and preview edits. Its SHA-256 is `6b43bc72628aa0fdef05f4d3df73f27bf6d7e3b7c63e1fc3640f86829f6c51ab`. The questions cover all 29 capabilities without exact duplicates of earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round8 --paced .cache/b34/b34.4-round8-after.json` after building.

The focused checks opened the Council district map for 160 Convent Ave, returned pantry matches and a Spanish ACCESS NYC SNAP handoff, applied both the wheelchair-accessible play and listed-restroom filters, compared the Brooklyn and Queens poverty rates for 2024, showed the DOT calendar result for Christmas Day, and displayed five A-grade restaurants near 120 Broadway with ABCEats citations. On the seventh holdout, used as a regression, the repairs lifted supported routing from 42/48 to 48/48 and label timing from 225/282 (79.8%) to 249/298 (83.6%). Pre-cue labels fell from 55 to 47 and wrong pre-cue categories from 10 to 7 per layout.

| Measure per layout | Previous build | Eighth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 39/48 | 46/48 | 95% |
| Tasks meeting their individual threshold | 32/40 | 38/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 224/314 (71.3%) | 252/340 (74.1%) | 98% |
| Correct final label on a supported request | 40/48 | 46/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 5/6 | All |
| Wrong specific category before the cue | 18/344 | 18/344 | Measured |
| Any specific category before the cue | 83/344 | 81/344 | Measured |

At the midpoint pause, both builds showed 10 early labels and one wrong early category. Timely labels rose from 18/29 to 20/31 at that pause, and correct final labels including coverage cases rose from 44/52 to 50/52. Both builds missed the completed “biking summonses” and monthly 311 complaint wording. Both went directly to BikeStat when a mixed request called for a choice between BikeStat and public hearings. Firebase stayed on the existing release because individual routing, mixed-choice and timing gates fell short. The candidate passed 64/67 English and 3/3 Spanish checks. [Per-question outcomes](holdout-round8-results-2026-12-24.tsv) · [Per-task counts](holdout-round8-by-task-2026-12-24.tsv)

Chrome 159.0.8154.113 replayed 824 draft checkpoints, 350 edit checkpoints, 70 submits, 19 focused checks and the paced replay per layout with `home-BD8LsaCt.js`. The offline resolver and the browser request and storage checks observed no transmitted test questions or addresses. The production build, 1,079 unit tests, all 129 pilot routes, 77 place-input checks per layout, and the composer guidance and question autocomplete suites passed.

### Ninth December 24 holdout

The [ninth 70-question holdout](holdout-2026-12-24-round9.tsv) was frozen December 24 before the parser and preview changes. Its SHA-256 is `e09eab2afe657a197117173e904e03345637d10da5118cdbb58773e0d117465b`. The questions cover all 29 capabilities and have no exact duplicates of earlier fixtures. The completed candidate browser replay ran December 25. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round9 --paced .cache/b34/b34.4-round9-after.json` after building.

The candidate returned 28 pedal-bicycle summonses for Queens Community District 2 in July 2025 and 5,340 311 service requests for Manhattan Community District 5 in September 2026, with their snapshot sources. The BikeStat and hearings alternatives showed both buttons before requesting lookup assets. Selecting BikeStat asked for a month of its own. Selecting Public hearings used the date in that clause, showed the December 9 City Record notice for 209 Joralemon Street, and loaded no summons data. The hearing map uses the shared street backdrop. A Fahrenheit reading without a question and outdoor context no longer triggers an Outdoor heat preview.

| Measure per layout | Previous build | Ninth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 45/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 37/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 12/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 231/318 (72.6%) | 247/324 (76.2%) | 98% |
| Correct final label on a supported request | 45/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 4/6 | 6/6 | All |
| Wrong specific category before the cue | 13/375 | 11/375 | Measured |
| Any specific category before the cue | 79/375 | 77/375 | Measured |

The paced mid-draft pause showed 14 early labels and zero wrong early categories on both builds. Timely labels at that pause rose from 14/28 to 15/29, and correct final labels including coverage cases rose from 49/52 to 51/52. On the eighth holdout used as a regression, all 48 supported routes and all six mixed choices passed. Strict timing rose from 252/340 (74.1%) to 268/345 (77.7%), and wrong early categories fell from 18 to 13. The only supported miss on the fresh set was “permits for night construction,” which both builds sent to Nearby records. The candidate passed 66/67 English and 3/3 Spanish checks. Firebase stayed on the existing release because the individual task and timing gates fell short. [Per-question outcomes](holdout-round9-results-2026-12-24.tsv) · [Per-task counts](holdout-round9-by-task-2026-12-24.tsv)

Chrome 159.0.8154.113 checked 823 draft checkpoints, 350 edits, 70 submits, 22 focused repairs and the paced replay on each layout using `home-B1OAIqyd.js`. The resolver probe ran offline. Browser network and storage checks found no test questions or addresses. The production build, 1,085 unit tests, 129 pilot routes, 77 place-input checks per layout, and composer guidance and question autocomplete suites passed.

### Tenth December 25 holdout

The [tenth 70-question holdout](holdout-2026-12-25-round10.tsv) was frozen before the night-construction and draft-label repairs. Its SHA-256 is `c4ca4fa48e89178780def866b8bf3c7f88c568a5c4b07edd30d2279855cbc713`. It covers all 29 capabilities, includes three Spanish prompts and has no exact duplicates from earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round10 --paced .cache/b34/b34.4-round10-after.json` after building.

The exact night-construction question asked the reader to choose between the Manhattan and Brooklyn matches for 350 5 Ave. Choosing Manhattan for December 8 showed the overnight window, permit M2088210 and its DOB source on both layouts. The focused checks also verified neutral labels while typing an incomplete temperature question or a second tool request without a subject. On the ninth holdout used as a regression, supported routing rose from 47/48 to 48/48. Mixed choices stayed at 6/6, strict timing rose from 247/324 (76.2%) to 252/325 (77.5%), and wrong early categories fell from 11 to 7.

| Measure per layout | Previous build | Tenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 48/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 40/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 241/308 (78.2%) | 250/306 (81.7%) | 98% |
| Correct final label on a supported request | 47/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 5/6 | All |
| Wrong specific category before the cue | 9/348 | 6/348 | Measured |
| Any specific category before the cue | 58/348 | 56/348 | Measured |

At the paced midpoint pause, early labels fell from five to four, wrong early categories fell from one to zero, and timely labels rose from 19/25 to 20/24. Correct final labels including coverage cases rose from 50/52 to 51/52. In the strict draft replay, 50 of 56 premature labels named the eventual category. Both builds missed the coverage explanation for a forecast phrased as “Will it be 85°F outside tomorrow near Grand Concourse?” Both also stayed neutral when asked to show restaurant inspection grades or locate public benches near 200 Eastern Pkwy. The candidate passed 65/67 English and 3/3 Spanish questions. Firebase stayed on the existing release because cautious handling, mixed-tool choice and strict timing fell short. [Per-question outcomes](holdout-round10-results-2026-12-25.tsv) · [Per-task counts](holdout-round10-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 checked 808 draft checkpoints, 350 edits, 70 submits, 23 focused repairs and the paced replay on each layout using `home-Bnjh7RKd.js`. The resolver probe ran offline. Request and storage checks found no test questions or addresses. The production build, 1,088 unit tests, 129 pilot routes, 77 place-input checks per layout and composer guidance passed.

### Eleventh December 25 holdout

The [eleventh 70-question holdout](holdout-2026-12-25-round11.tsv) was frozen before the forecast, mixed-tool and preview changes. Its SHA-256 is `87a7592feea713607e9f4cfc716f74bb039861da374f2e3dbd5df1889847bca5`. It covers all 29 capabilities, includes three Spanish prompts and has no exact duplicates from earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round11 --paced .cache/b34/b34.4-round11-after.json` after building.

The exact 85°F forecast question showed the historical heat guidance without starting a data lookup. The inspection-grades or public-benches question showed both choices before fetching records. Selecting each option opened its own map around 200 Eastern Pkwy. On the tenth holdout used as a regression, the candidate passed 48/48 supported routes, 6/6 mixed-tool choices and 14/14 mixed and out-of-scope checks. Strict timing rose from 250/306 (81.7%) to 252/295 (85.4%). Premature labels fell from 56 to 43, with six wrong early categories on both builds.

| Measure per layout | Previous build | Eleventh candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 253/307 (82.4%) | 256/308 (83.1%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 8/380 | 8/380 | Measured |
| Any specific category before the cue | 54/380 | 52/380 | Measured |

Both builds showed eight early labels at the paced midpoint pause and zero wrong early categories. Timely labels at that pause stayed at 18/26. Correct final labels including coverage cases rose from 50/52 to 51/52. The candidate passed the new forecast wording and 66/67 English and 3/3 Spanish questions overall. The only remaining miss was “What does the text of Charter § 431 say?” Both builds sent it to the neutral reply. Firebase stayed on the existing release because the individual law task and timing gates fell short. [Per-question outcomes](holdout-round11-results-2026-12-25.tsv) · [Per-task counts](holdout-round11-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 checked 837 draft checkpoints, 350 edits, 70 submits, 25 focused repairs and the paced replay per layout using `home-B3iCs0TO.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,093 unit tests, 77 place-input checks per layout and composer guidance passed.

### Twelfth December 25 holdout

The [twelfth 70-question holdout](holdout-2026-12-25-round12.tsv) was frozen before the citation and preview edits. Its SHA-256 is `39f124808ff53a442272e0db6e92870c8d918ebc6128db383c3b4b60a6d32bc7`. It covers all 29 capabilities and includes three Spanish prompts. No question exactly duplicates a previous fixture. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round12 --paced .cache/b34/b34.4-round12-after.json` after building.

The citation request parser keeps the cited authority and subdivision when a reader asks what the text says or asks for the wording. It checks that the question names a single provision before opening its exact text. The refreshed public search benchmark changed only its run timestamp and implementation fingerprint. The corpus version, ranks and scores stayed the same.

Both viewport sizes opened the exact text and publisher link for “What does the text of Charter § 431 say?” The focused replay also waited for “district” after “City Council” and for the day in a Spanish pantry question. On the eleventh holdout used as a regression, all 70 questions passed the route and submit checks, including all 48 supported routes and six mixed choices. Strict timing rose from 256/308 (83.1%) to 257/299 (86.0%). Premature labels fell from 52 to 42, with eight wrong early categories on both builds.

| Measure per layout | Previous build | Twelfth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 12/14 | 12/14 | 95% |
| Specific labels that were timely and correct | 242/299 (80.9%) | 243/300 (81.0%) | 98% |
| Correct final label on a supported request | 47/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection, release scorer | 5/6 | 5/6 | All |
| Wrong specific category before the cue | 8/350 | 8/350 | Measured |
| Any specific category before the cue | 55/350 | 55/350 | Measured |

All six mixed requests showed the intended buttons without loading data before selection on both builds. The release scorer counted the food pantries and public restrooms pair as a miss because the resolver returned `foodscape.nearby/pantry` and the fixture names the parent tool `foodscape.nearby`. The table retains the unchanged release score. At the paced midpoint pause, both builds had seven early labels and zero wrong categories. Correct final labels including coverage cases rose from 50/52 to 51/52. The release scorer passed 63/67 English and 3/3 Spanish prompts for the candidate.

Firebase stayed on the existing release. The poverty lookup missed the threshold phrased as “two parents and two kids,” a Denver snow forecast went to Outdoor heat, and the Oakland Gardens SLAM question missed the coverage explanation. [Per-question outcomes](holdout-round12-results-2026-12-25.tsv) · [Per-task counts](holdout-round12-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 ran 817 draft checkpoints, 350 edits, 70 submits, 26 focused repairs and the paced replay on each layout using `home-DP74lRx9.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,100 unit tests, 77 place-input checks per layout and composer guidance passed.

### Thirteenth December 25 holdout

The [thirteenth 70-question holdout](holdout-2026-12-25-round13.tsv) was frozen before the routing and preview changes. Its SHA-256 is `32bd4c089364d3736bc0c2096a335281c2a35bfdf41e0b2cddc0f998eeeb75b2`. It covers all 29 capabilities and includes three Spanish prompts. It contains no exact duplicates from previous fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round13 --paced .cache/b34/b34.4-round13-after.json` after building.

Both builds use the corrected mixed-choice scorer for the new holdout. An expected parent tool accepts a matching subtype. Fixtures that name a subtype still require it, and each observed choice can count only once. The browser checks still verify the choice buttons and that no records are fetched before selection. The original twelfth report retains the score it recorded at the time.

On both layouts, the focused replay showed the **$51,978** threshold for the 2024 four-person household and its Poverty Atlas link. The Denver snow forecast stayed outside the historical heat tool, and a local near-me forecast still received the coverage guidance. Oakland Gardens showed that Queens Community District 11 falls outside the six-district SLAM snapshot, with a link to the publisher’s coverage. Pantry and restroom choices appeared before lookup. The twelfth holdout passed all 70 route and submit checks on the candidate, including 48/48 supported routes and all six mixed choices. Its strict timing rose from 243/300 (81.0%) to 248/288 (86.1%).

| Measure per layout | Previous build | Thirteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 44/48 | 45/48 | 95% |
| Tasks meeting their individual threshold | 36/40 | 37/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 249/331 (75.2%) | 253/325 (77.8%) | 98% |
| Correct final label on a supported request | 46/48 | 46/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 12/366 | 12/366 | Measured |
| Any specific category before the cue | 71/366 | 62/366 | Measured |

At the paced midpoint, early labels fell from 14 to 13, with one wrong early category on both builds. Timely labels at that pause rose from 16/31 to 16/30. The final paced replay had 50/52 correct labels on both builds. The candidate passed 64/67 English and 3/3 Spanish prompts. Three supported prompts still missed. A reader asking which permits allowed overnight construction landed on a rule summary. An e-bike “summons numbers” question stayed neutral instead of asking for a month. A Manhattan-or-Queens poverty-rate comparison reached Neighborhood data without a supported comparison. Firebase stayed on the existing release because the routing, individual task and timing gates fell short. [Per-question outcomes](holdout-round13-results-2026-12-25.tsv) · [Per-task counts](holdout-round13-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 ran 832 draft checkpoints, 350 edits, 70 submits, 30 focused checks and the paced replay per layout with `home-BPfQWkQo.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,110 unit tests, 77 place-input checks per layout and composer guidance passed.

### Fourteenth December 25 holdout

The [fourteenth 70-question holdout](holdout-2026-12-25-round14.tsv) was frozen before the three routing changes and preview edits. Its SHA-256 is `3df7a1120cfe4fa1b5771cb4e9a0c9cdfc26b78e424118d9c21ff48d17895c3a`. It covers all 29 capabilities and includes three Spanish prompts, with no exact duplicates of earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round14 --paced .cache/b34/b34.4-round14-after.json` after building.

The focused checks opened the overnight DOB permit M2088210 and verified its citation. BikeStat asked for a period and returned two July 2025 e-bike summonses for Brooklyn Community District 4 when the reader answered. Poverty Atlas showed 17.2% for Manhattan and 23.7% for Queens in 2024, a gap of 6.5 percentage points, with the data link. The candidate passed all 70 route and submit checks on the thirteenth holdout used as a regression, including all 48 supported routes and six mixed choices. Strict timing there rose from 253/325 (77.8%) to 264/311 (84.9%), with premature labels down from 62 to 47 and 12 wrong early categories on both builds.

| Measure per layout | Previous build | Fourteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 253/313 (80.8%) | 250/304 (82.2%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 7/333 | 7/333 | Measured |
| Any specific category before the cue | 59/333 | 53/333 | Measured |

At the paced midpoint, early labels fell from 15 to 14 and both builds showed zero wrong categories. Timely labels at that pause rose from 19/34 to 19/33, and 51/52 final labels were correct on both builds including coverage cases. The candidate passed 66/67 English and 3/3 Spanish questions. “Look up NYC Parks capital work near 314 Pacific St” was the sole miss and stayed neutral. Firebase stayed on the existing release because the individual Park projects and timing gates fell short. [Per-question outcomes](holdout-round14-results-2026-12-25.tsv) · [Per-task counts](holdout-round14-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 checked 792 draft checkpoints, 350 edits, 70 submits, 33 focused repairs and the paced replay per layout using `home-Crq7KEom.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,116 unit tests, 77 place-input checks per layout and composer guidance passed.

### Fifteenth December 25 holdout

The [fifteenth 70-question holdout](holdout-2026-12-25-round15.tsv) was frozen before the Parks route and preview edits. Its SHA-256 is `c8facd8f654b5e70e7a7f780c0eb491af547cfd86c4dc91b55a4e9c05a1e393d`. It covers all 29 capabilities and includes three Spanish prompts, with no exact duplicates from earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round15 --paced .cache/b34/b34.4-round15-after.json` after building.

The exact Pacific Street question returned eight projects within half a mile, with Boerum Park Reconstruction closest and listed in design. Both layouts displayed the map and the NYC Open Data citation. The construction-only view showed zero current construction matches in this snapshot. The proposed, design and procurement filter showed two projects. On the fourteenth holdout used as a regression, all 70 route and submit checks passed. Strict timing rose from 250/304 (82.2%) to 254/288 (88.2%), and premature labels fell from 53 to 33. There were seven wrong early categories on both builds.

| Measure per layout | Previous build | Fifteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 46/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 38/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 244/316 (77.2%) | 244/309 (79.0%) | 98% |
| Correct final label on a supported request | 46/48 | 46/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 7/377 | 7/377 | Measured |
| Any specific category before the cue | 71/377 | 64/377 | Measured |

At the paced midpoint, early labels fell from ten to eight. Both builds showed zero wrong categories at that pause. Timely labels there rose from 19/29 to 19/27. Including coverage cases, 50/52 final labels were correct on both builds. The candidate passed 65/67 English and 3/3 Spanish questions. Both builds stayed neutral on a daytime apartment heating question that provided indoor and outdoor temperatures and on a retail workforce placements question asking for full-time and part-time results for people 25 and up. Firebase stayed on the existing release because the individual task and label-timing gates fell short. [Per-question outcomes](holdout-round15-results-2026-12-25.tsv) · [Per-task counts](holdout-round15-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 ran 830 draft checkpoints, 350 edits, 70 submits, 34 focused checks and the paced replay on each layout using `home-gRzkvjBU.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,122 unit tests, 77 place-input checks per layout and composer guidance passed.

### Sixteenth December 25 holdout

The [sixteenth 70-question holdout](holdout-2026-12-25-round16.tsv) was frozen before the heat, workforce and preview edits. Its SHA-256 is `a20b14f41747df0e6e09c9aa3bd9835473435e84b61a8b79b034cb6ff4222dbf`. It covers all 29 capabilities and includes three Spanish prompts, with no exact duplicates from earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round16 --paced .cache/b34/b34.4-round16-after.json` after building. The refreshed public search benchmark retained the same corpus, ranks and scores.

The focused replay opened § 27-2029 for the original question about a 68°F target and a 47°F outdoor reading. A second question supplied both measured readings, and the reply showed that 65°F indoors at 45°F outside was below the conditional daytime minimum. The retail question showed 63.6% full time and 36.4% part time for clients 25 and older, Q1 2017 through Q2 2025, with the Workforce Data Portal citation. The fifteenth holdout used as a regression passed all 70 route and submit checks on the candidate. Strict timing rose from 244/309 (79.0%) to 250/299 (83.6%), with premature labels down from 64 to 48 and seven wrong early categories on both builds.

| Measure per layout | Previous build | Sixteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 241/310 (77.7%) | 241/310 (77.7%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 11/385 | 11/385 | Measured |
| Any specific category before the cue | 69/385 | 69/385 | Measured |

Each build showed 11 early labels and two wrong early categories at the paced midpoint. Timely labels there were 17/28, and correct final labels including coverage cases were 51/52. Both builds passed 66/67 English and 3/3 Spanish prompts. The sole miss was “Locate city rain gardens by 200 Eastern Pkwy,” which stayed neutral. Firebase stayed on the existing release because the individual Rain gardens task and label timing gates fell short. [Per-question outcomes](holdout-round16-results-2026-12-25.tsv) · [Per-task counts](holdout-round16-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 ran 831 draft checkpoints, 350 edits, 70 submits, 37 focused checks and the paced replay on each layout using `home-BMmPBbM6.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,128 unit tests, 77 place-input checks per layout and composer guidance passed.

### Seventeenth December 25 holdout

The [seventeenth 70-question holdout](holdout-2026-12-25-round17.tsv) was frozen before the route and preview edits. Its SHA-256 is `dc4a3f775b30eefd65b5367c9384f5ecb59fdc07b0c6a66f2021a30f2a52fadd`. It covers all 29 capabilities and includes three Spanish prompts, with no exact duplicates from earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round17 --paced .cache/b34/b34.4-round17-after.json` after building.

#### Why the previous timing score stayed at 77.7%

The strict replay counts every specific label before the annotated cue as a timing error. Of the 69 such labels on the sixteenth holdout, 58 matched the eventual tool, eight matched one option in an eventual mixed request, and three named a different tool. There were no errors at or after the cue among displayed labels. Adjacent word boundaries can count the same draft mistake repeatedly. For example, a temperature statement showed the eventual law label at several word boundaries before the reader asked the question. A short request like “Map rain gardens” can be a complete lookup by itself or become the first half of a choice as the reader types “or show the stormwater flood depth.”

The strict replay replaces the draft at each checkpoint. Native typing separately waits for a pause when a category is about to change. At the paced midpoint on the sixteenth holdout, 17 of 28 visible labels were timely, nine identified the eventual tool early and two showed the wrong early category. The final label matched on 51 of 52 annotated single-tool cases. At 241 timely labels, the 98% precision gate allows at most four other specific labels. The runner now reports these error types separately while retaining the original score, test cues and release criteria.

#### Results

The Eastern Parkway question returned 22 constructed installations within half a mile. Both layouts rendered the map and linked to the nearest DEP record, asset 104769. The sixteenth holdout used as a regression now passes all 70 route and submit checks. Strict timing rose from 241/310 (77.7%) to 246/290 (84.8%), and premature labels fell from 69 to 44. Labels that correctly identified the eventual tool among single-tool questions fell from 58 early appearances to 34. The eight precue alternatives remained and the different-tool labels fell from three to two.

| Measure per layout | Previous build | Seventeenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 236/302 (78.1%) | 241/297 (81.1%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 11/378 | 11/378 | Measured |
| Any specific category before the cue | 66/378 | 56/378 | Measured |

The candidate showed the expected label at the cue on 51 of 52 applicable prompts, up from 50. Of the 56 early labels, 45 named the eventual tool, six named an option in a later choice and five named a different tool. The paced midpoint showed nine early labels and zero wrong early categories on both builds, with timely labels improving from 16/25 to 17/26. Both builds passed 66/67 English and 3/3 Spanish questions. The BoardStat prompt “Show the 311 service request count in Queens CD 2 for September 2026” was the sole miss and stayed neutral. Firebase stayed on the existing release because the individual BoardStat task and timing gates fell short. [Per-question outcomes](holdout-round17-results-2026-12-25.tsv) · [Per-task counts](holdout-round17-by-task-2026-12-25.tsv)

Chrome 159.0.8154.113 ran 830 draft checkpoints, 350 edits, 70 submits, 38 focused checks and the paced replay on each layout using `home-DRU0MU6H.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,133 unit tests, 77 place-input checks per layout and composer guidance passed.

### Eighteenth December 26 holdout

The [eighteenth 70-question holdout](holdout-2026-12-26-round18.tsv) was frozen before the BoardStat and preview edits. Its SHA-256 is `015f4d320e51f1c839d9967eddd06ed76bf4bf32665036a9215a16e8d2804674`. It covers all 29 capabilities and includes three Spanish questions, with no exact duplicates of earlier fixtures. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round18 --paced .cache/b34/b34.4-round18-after.json` after building.

The focused check returned **5,003** September 2026 service requests for Queens Community District 2, with the BoardStat link for that district and month. Only the part of a BoardStat question after the metric is scanned for an address, so a leading “311” can remain part of the metric. The browser also stayed neutral when the reader paused after “Which borough had a higher” and showed Neighborhood data when the comparison was complete.

On the seventeenth holdout used as a regression, both layouts passed all 70 route and submit checks. Strict timing rose from 241/297 (81.1%) to 248/292 (84.9%), premature labels fell from 56 to 44, and the expected label appeared at all 52 applicable cues. The number of early labels unrelated to the eventual tool or either offered choice fell from five to zero. Six labels still anticipated one option of a later choice.

#### Results

| Measure per layout | Previous build | Eighteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 257/314 (81.8%) | 265/314 (84.4%) | 98% |
| Correct final label on a supported request | 46/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 13/374 | 8/374 | Measured |
| Any specific category before the cue | 57/374 | 49/374 | Measured |

Of the 49 early labels, 41 named the eventual tool, seven named an option from a later choice and one named a different tool. At a real mid-draft typing pause, early labels fell from nine to eight with zero wrong early categories on both builds. The labeled supported questions had the correct category when typing finished. The candidate passed 66/67 English and 3/3 Spanish questions. The remaining apartment heat question at 1 p.m. in November executed a law search while its button still said “Check question.” The initial heading was captured while loading. A focused replay confirmed that the rule summary and citation arrived when the search completed. Firebase stayed on the existing release because the reviewed-law task and strict timing gates fell short. [Per-question outcomes](holdout-round18-results-2026-12-26.tsv) · [Per-task counts](holdout-round18-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 849 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-CbYd_Kbu.js`. The resolver probe ran offline, and browser request and storage checks found no test questions or addresses. The production build, 1,139 unit tests, 77 place-input checks per layout, composer guidance and 39 focused checks per layout passed.

### Nineteenth December 26 holdout

The [nineteenth 70-question holdout](holdout-2026-12-26-round19.tsv) was frozen before the heat preview and label changes. Its SHA-256 is `d6da68240a011bfc54d94aca7d2516d99f51a72bb5191a48758860fb9421c79f`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round19 --paced .cache/b34/b34.4-round19-after.json` after building.

The exact November replay stayed neutral while the heating question was unfinished, showed **Search laws** once the question was complete, and explained that **66°F indoors at 50°F outside** is below the **68°F** daytime minimum if central heat is required. Both layouts opened the highlighted text of § 27-2029(a) and exposed the exact publisher URL without sharing the question. The eighteenth holdout, used as a regression, passes all 70 questions on both layouts. Strict timing rose from 265/314 (84.4%) to 263/300 (87.7%) and premature labels fell from 49 to 37. Seven labels still anticipated one option from a later choice, and one label was unrelated to the eventual tool or choices.

#### Results

| Measure per layout | Previous build | Nineteenth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 283/324 (87.3%) | 279/317 (88.0%) | 98% |
| Correct final label on a supported request | 46/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 7/371 | 7/371 | Measured |
| Any specific category before the cue | 41/371 | 38/371 | Measured |

Of the 38 premature labels, 31 named the eventual tool, six named one of the later choices and one named an unrelated tool. The stricter preview also showed four fewer timely labels. Correct labels at the annotated cue fell from 47/52 to 46/52. At a paced mid-draft pause, early labels fell from six to four with zero wrong categories on both builds, and timely labels fell from 25 to 23. The candidate passed 66/67 English and 3/3 Spanish questions. The sole miss was “Which council member's district contains 314 Pacific St in Brooklyn?” Neither build inferred District maps. Firebase stayed on the existing release because the district-map task and strict timing gates fell short. [Per-question outcomes](holdout-round19-results-2026-12-26.tsv) · [Per-task counts](holdout-round19-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 870 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-De2_0Voc.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,147 unit tests, 77 place-input checks per layout, composer guidance and 40 focused checks per layout passed.

### Twentieth December 26 holdout

The [twentieth 70-question holdout](holdout-2026-12-26-round20.tsv) was frozen before the Council wording and timing edits. Its SHA-256 is `1831c5357b73eda93313783df5199c7aaa9dd9ff732206503642fabaaca5e845`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round20 --paced .cache/b34/b34.4-round20-after.json` after building.

Both headless Chrome layouts stayed neutral while “Which council member’s” was unfinished and showed **Show districts** after “district.” Submitting the original question for **314 Pacific St, Brooklyn 11201** showed **City Council District 33**, a location pin and the NYC Open Data link for the Council boundary layer. The browser checks found no private question or address data in requests or checked storage.

On the nineteenth holdout used as a regression, both layouts passed all 70 routing and submit checks. Strict timing improved from 279/317 (88.0%) to 286/316 (90.5%), with seven more timely labels and eight fewer premature labels. Of the 30 remaining early labels, 23 identified the eventual tool, six anticipated an option from a later choice and one named an unrelated tool.

#### Results

| Measure per layout | Previous build | Twentieth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 268/321 (83.5%) | 268/320 (83.8%) | 98% |
| Correct final label on a supported request | 48/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 9/381 | 9/381 | Measured |
| Any specific category before the cue | 52/381 | 51/381 | Measured |

Of the 51 premature labels on questions with a cue, 42 named the eventual tool, six anticipated a later choice and three named an unrelated tool. One out-of-scope question showed a label with no cue. At a paced mid-draft pause, premature labels fell from five to four. The timely count stayed at 23 and the wrong category count stayed at one. The candidate passed 65/67 English and 3/3 Spanish questions. The two misses occurred on both builds. “How did poverty rates compare in 2024 between Queens and the Bronx?” reached Neighborhood data without selecting the rates lookup. “Will the temperature fall below freezing in Sacramento tomorrow?” opened Outdoor heat. Firebase stayed on the existing release because timing, the rates task and cautious handling fell short. [Per-question outcomes](holdout-round20-results-2026-12-26.tsv) · [Per-task counts](holdout-round20-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 883 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-DdtY1V58.js`. The resolver probe ran offline. Browser request and storage checks found no test questions or addresses. The production build, 1,151 unit tests, 77 place-input checks per layout, composer guidance and 41 focused checks per layout passed.

### Twenty-first December 26 holdout

The [twenty-first 70-question holdout](holdout-2026-12-26-round21.tsv) was frozen before the poverty, forecast and timing edits. Its SHA-256 is `a4cdfe836a86cbb88928b8ae581e6215cb7b4a5b0346e81f75f1eedc4f8c01f1`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round21 --paced .cache/b34/b34.4-round21-after.json` after building.

Both headless Chrome layouts answered the year-first 2024 poverty question with **23.7% for Queens**, **33.4% for the Bronx** and **24.3% citywide**. The Bronx rate was **9.7 percentage points higher** than Queens. The Poverty Atlas link preserved both boroughs and the reporting year. The test confirmed that the question did not trigger an address index download. The Sacramento forecast got coverage guidance without loading an outdoor heat dataset. No question text appeared in the audited requests or storage.

Both layouts passed all 70 routing and submit checks when the twentieth holdout was used as a regression. Strict timing improved from 268/320 (83.8%) to 268/300 (89.3%). Premature labels fell from 51 to 32, with the same 268 timely labels. Of the remaining early labels, 25 showed the eventual tool, six named a later choice and one named an unrelated tool.

#### Results

| Measure per layout | Previous build | Twenty-first candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 48/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 40/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 12/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 245/309 (79.3%) | 245/306 (80.1%) | 98% |
| Correct final label on a supported request | 48/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 5/6 | All |
| Wrong specific category before the cue | 7/391 | 7/391 | Measured |
| Any specific category before the cue | 58/391 | 56/391 | Measured |

Of the 56 premature labels on questions with a cue, 49 showed the eventual tool, six anticipated a later choice and one named a different tool. Drafts without an annotated cue had five specific labels, down from six. Both layouts had seven early labels and zero wrong categories at the paced mid-draft pause. The candidate passed 65/67 English and 3/3 Spanish questions. The mixed request for restaurants with an inspection grade or street benches stayed neutral, and a NYC temperature question for next Tuesday stayed neutral instead of giving the expected coverage guidance. Both misses were already present in the baseline. The San Francisco forecast and the year-first Staten Island–Brooklyn comparison passed after the changes. Firebase stayed on the existing release because the timing, mixed-choice and cautious-handling gates fell short. [Per-question outcomes](holdout-round21-results-2026-12-26.tsv) · [Per-task counts](holdout-round21-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 862 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-CnjrNTR1.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,157 unit tests, 77 place-input checks per layout, composer guidance and 43 focused checks per layout passed.

### Twenty-second December 26 holdout

The [twenty-second 70-question holdout](holdout-2026-12-26-round22.tsv) was frozen before the choice, forecast and timing edits. Its SHA-256 is `fa4f88cd50a75394f2047a50d723af2eb35905aa34d04bae38529f13fcf90e37`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round22 --paced .cache/b34/b34.4-round22-after.json` after building.

Both layouts offered **Find a place to sit** and **Restaurant inspection grades** for the question around 360 Adams St. Each selection opened its own map at the same address. Neither lookup loaded before choosing, and picking one did not load the other data file. The Tuesday forecast around 120 Broadway showed the Outdoor heat coverage reply and downloaded no heat data. The focused network and storage checks found no test questions or addresses.

Both layouts passed all 70 routing and submit checks when the twenty-first holdout was used as a regression. Strict timing improved from 245/306 (80.1%) to 245/289 (84.8%). Premature labels on questions with a cue fell from 56 to 41, and specific labels on drafts without a cue fell from five to three. The count of timely labels stayed at 245.

#### Results

| Measure per layout | Previous build | Twenty-second candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 46/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 38/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 252/307 (82.1%) | 255/310 (82.3%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 6/6 | All |
| Wrong specific category before the cue | 7/392 | 7/392 | Measured |
| Any specific category before the cue | 54/392 | 54/392 | Measured |

At a paced mid-draft pause, both builds showed 13 early labels. The timely count rose from 18 to 19, and no wrong category appeared at that pause on either build. The candidate showed one label on a draft without a cue, and corrected the baseline's one wrong category at or after the cue. The candidate passed 65/67 English and 3/3 Spanish questions. The remaining misses occurred on both builds. “How did the poverty rates in 2024 compare between Manhattan and Brooklyn?” reached Neighborhood data without starting the rates lookup. “Find restaurants with an A inspection letter grade around 120 Broadway” stayed neutral. The NYC Friday forecast and the new restaurant-and-seating choice both passed. Firebase stayed on the existing release because strict timing and two individual task gates fell short. [Per-question outcomes](holdout-round22-results-2026-12-26.tsv) · [Per-task counts](holdout-round22-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 878 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-Bc9Eauo1.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,164 unit tests, 77 place-input checks per layout, composer guidance and 45 focused checks per layout passed.

### Twenty-third December 26 holdout

The [twenty-third 70-question holdout](holdout-2026-12-26-round23.tsv) was frozen before the poverty, grade and timing edits. Its SHA-256 is `793b92350ca0256d9799deb0ff4b086b9f1660333f3d04ab95d667873cbf5231`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round23 --paced .cache/b34/b34.4-round23-after.json` after building.

The focused browser tests stayed neutral through “How did the poverty rates in 2024” and showed **Check neighborhood data** when the comparison was complete. The reply showed **25.4% in Brooklyn**, **17.2% in Manhattan** and **24.3% citywide** in 2024, with the Poverty Atlas link set to both boroughs and the same year. The restaurant question returned five Grade A results near **120 Broadway**, an inline map and the official ABCEats record link. Both layouts kept the audited inputs in the browser, and the poverty question required no address index download.

Both layouts passed all 70 routing and submit checks on the twenty-second holdout used as a regression. Strict timing rose from 255/310 (82.3%) to 258/297 (86.9%), and premature labels on questions with a cue fell from 54 to 39. The single specific label on a draft without a cue was removed.

#### Results

| Measure per layout | Previous build | Twenty-third candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 13/14 | 95% |
| Specific labels that were timely and correct | 244/309 (79.0%) | 241/302 (79.8%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 5/6 | All |
| Wrong specific category before the cue | 8/402 | 8/402 | Measured |
| Any specific category before the cue | 58/402 | 56/402 | Measured |

The candidate showed zero specific labels on drafts without a cue, down from two, and kept the same five incorrect labels at or after the cue. At the paced mid-draft pause, early labels fell from 16 to 14 and timely labels fell from 15 to 13. Each build showed one wrong category at that pause. The candidate passed 65/67 English and 3/3 Spanish questions. The two remaining misses were present in both builds. “Are there active premises licenses within walking distance of 89-27 118 St, Queens?” stayed neutral. “Lookup e-bike tickets or find City Record public hearings near 360 Adams St” opened BikeStat without offering both tools. Firebase stayed on the existing release because timing, the neighborhood records task, cautious handling and mixed choices fell short. [Per-question outcomes](holdout-round23-results-2026-12-26.tsv) · [Per-task counts](holdout-round23-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 886 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-DJhs8jkl.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,171 unit tests, 77 place-input checks per layout, composer guidance and 47 focused checks per layout passed.

### Twenty-fourth December 26 holdout

The [twenty-fourth 70-question holdout](holdout-2026-12-26-round24.tsv) was frozen before the walking-distance, BikeStat and timing edits. Its SHA-256 is `d7e8b0ebc759364d2f7025e9f5969af6984ff7ffdedaf99ce3c368cf1854bf39`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round24 --paced .cache/b34/b34.4-round24-after.json` after building.

Both desktop and mobile headless Chrome showed **three active premises licenses** at **89-27 118 St, Queens**, within about **1,000 feet by straight-line distance**. The map showed the city license records and the listing linked to NYC Open Data. Both layouts stayed neutral while the second clause of the mixed question was unfinished, then offered **BikeStat summonses** and **Public hearings**. The selected tool asked for a calendar month or year for BikeStat, or a date for hearings. Neither opened a lookup before selection. The focused browser checks found no question or address data in audited requests or storage.

Both layouts passed all 70 routing and submit checks when the twenty-third holdout was used as a regression. Strict timing rose from 241/302 (79.8%) to 245/288 (85.1%). Premature labels fell from 56 to 43, and the candidate had zero incorrect categories at or after the cue. Of the 43 early labels, 37 identified the eventual tool and six anticipated one option of a later choice.

#### Results

| Measure per layout | Previous build | Twenty-fourth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 47/48 | 47/48 | 95% |
| Tasks meeting their individual threshold | 39/40 | 39/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 242/305 (79.3%) | 242/292 (82.9%) | 98% |
| Correct final label on a supported request | 47/48 | 47/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 6/6 | All |
| Wrong specific category before the cue | 9/418 | 7/418 | Measured |
| Any specific category before the cue | 58/418 | 49/418 | Measured |

The candidate removed all four incorrect labels at or after the cue. Of the 49 premature labels on questions with a cue, 42 named the eventual tool, six named a later choice and one named an unrelated tool. At the paced mid-draft pause, the count of timely labels stayed at 14, premature labels fell from nine to six, and wrong categories fell from two to one. The candidate passed 66/67 English and 3/3 Spanish questions. “Which hearings were published in the City Record near 360 Adams St for December 9, 2026?” stayed neutral on both builds. Firebase stayed on the existing release because strict timing and the Public hearings task gate fell short. [Per-question outcomes](holdout-round24-results-2026-12-26.tsv) · [Per-task counts](holdout-round24-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 895 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-CODeJWd4.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,174 unit tests, 77 place-input checks per layout, composer guidance and 49 focused checks per layout passed.

### Twenty-fifth December 26 holdout

The [twenty-fifth 70-question holdout](holdout-2026-12-26-round25.tsv) was frozen before the City Record and timing edits. Its SHA-256 is `98c51b0c2596ff76ffae3aad47c3efaeb3d330c634c36e5cb466eaec9f6bff14`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round25 --paced .cache/b34/b34.4-round25-after.json` after building.

Both desktop and mobile Chrome stayed neutral while “Which hearings were published in the City” was incomplete, then switched to **Find public hearings** after “Record.” The short question asked for a street address or borough. The dated question returned the **6 p.m. Eastern hearing at 209 Joralemon Street** on **December 9, 2026**, with an inline map and official City Record notice **20261124038**. Focused browser checks confirmed the question and address stayed in the browser.

On the twenty-fourth holdout used as a regression, both layouts passed all 70 routing and submit checks. Strict timing rose from 242/292 (82.9%) to 250/284 (88.0%), and premature labels fell from 49 to 34. The count of incorrect categories at or after the cue stayed at zero.

#### Results

| Measure per layout | Previous build | Twenty-fifth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 44/48 | 45/48 | 95% |
| Tasks meeting their individual threshold | 36/40 | 37/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 13/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 230/304 (75.7%) | 239/311 (76.8%) | 98% |
| Correct final label on a supported request | 44/48 | 45/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 5/6 | 6/6 | All |
| Wrong specific category before the cue | 11/432 | 11/432 | Measured |
| Any specific category before the cue | 69/432 | 68/432 | Measured |

Of the 68 premature labels, 57 named the eventual tool, eight named a later choice and three named a different tool. There were four incorrect labels at or after the cue, down from five. At the paced mid-draft pause, timely labels rose from ten to 11 and premature labels fell from 13 to 12. Three wrong categories appeared at that pause on both builds. The candidate passed 64/67 English and 3/3 Spanish questions. Both City Record cases passed after the change. Three misses remained on both builds. “I need the original text of Charter § 431. Can you show it?” stayed neutral, “Does it meet the daytime heating standard?” had a generic composer label after the apartment readings, and “Find the permits for overnight building work” chose Neighborhood activity. Firebase stayed on the existing release because supported routing, three individual tasks and timing fell short. [Per-question outcomes](holdout-round25-results-2026-12-26.tsv) · [Per-task counts](holdout-round25-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 916 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-DcgGp0n4.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,180 unit tests, 77 place-input checks per layout, composer guidance and 50 focused checks per layout passed.

### Twenty-sixth December 26 holdout

The [twenty-sixth 70-question holdout](holdout-2026-12-26-round26.tsv) was frozen before the citation, heat, permit and timing edits. Its SHA-256 is `7985f38255e546e31ce144435d0442af2fce4896ef8856088101eefc00491981`. It covers all 29 capabilities and includes three Spanish questions. Run `node scripts/check-b34-routing-baseline.mjs --holdout-round26 --paced .cache/b34/b34.4-round26-after.json` after building.

Both headless Chrome layouts opened the exact text of **Charter § 431** and its publisher link for the two-sentence request. The daytime reply compared **65°F indoors** with the **68°F minimum** at **52°F outside**, subject to the central-heat requirement, and opened the highlighted text of **§ 27-2029(a)**. The overnight question opened After-hours construction. After selecting the Manhattan suggestion for **350 5 Ave**, it showed the overnight map for **December 8, 2026** and the link for **DOB permit M2088210**. The focused request and storage checks found no question or address data. The separate public retrieval benchmark was rerun from the local cache for the citation parser change. Its results and ranks stayed the same on corpus `6a280413e74f4225`.

Both layouts passed all 70 routing and submit checks on the twenty-fifth holdout used as a regression. Strict timing improved from 239/311 (76.8%) to 253/305 (83.0%). There were 20 fewer premature labels and 14 more timely labels.

#### Results

| Measure per layout | Previous build | Twenty-sixth candidate | Release threshold |
|---|---:|---:|---:|
| Supported route with matching browser submit | 46/48 | 48/48 | 95% |
| Tasks meeting their individual threshold | 38/40 | 40/40 | All at 90% or higher |
| Appropriate handling of mixed and out-of-scope requests | 14/14 | 14/14 | 95% |
| Specific labels that were timely and correct | 240/296 (81.1%) | 251/304 (82.6%) | 98% |
| Correct final label on a supported request | 46/48 | 48/48 | 90% |
| Mixed requests with expected choices and no lookup before selection | 6/6 | 6/6 | All |
| Wrong specific category before the cue | 10/441 | 8/441 | Measured |
| Any specific category before the cue | 56/441 | 53/441 | Measured |

Of the 53 premature labels, 45 named the eventual tool, seven anticipated one option from a later choice and one named an unrelated tool. Both builds showed seven early labels, 13 timely labels and zero wrong categories at the paced mid-draft pause on each layout. The candidate passed all 67 English and all three Spanish queries, including both missed baseline cases. Firebase stayed on the existing release because strict timing fell short of 98%. [Per-question outcomes](holdout-round26-results-2026-12-26.tsv) · [Per-task counts](holdout-round26-by-task-2026-12-26.tsv)

Chrome 159.0.8154.113 ran 925 resolver checkpoints, 350 edits, 70 submits and the paced replay on each layout using `home-BIxmIoVU.js`. The resolver probe ran offline. Browser request and storage checks found no private questions or addresses. The production build, 1,185 unit tests, 77 place-input checks per layout, composer guidance and 53 focused checks per layout passed.

### Preview evidence holdouts on December 26

The twenty-sixth holdout recorded 53 early labels. Of those, 45 named the eventual tool, seven named an option from a later choice, and one named an unrelated tool. The resolver could already choose a tool from the topic while the person was still adding a condition, location, or second request. Inferred labels now require a completed request or separate evidence such as a recognized address, neighborhood, full reporting period, or exact citation. A typed citation entered on its own is enough. A citation inside a partial sentence waits for its code title or a finished question. People can still submit a draft with the neutral **Check question** button, and a tool they choose themselves appears immediately.

The holdouts are frozen before each change. Each has 70 questions and covers all 29 capability IDs. The test checks the button at each word and annotated cue, then submits the whole question and checks the resulting reply separately. The live typing replay also pauses mid-draft and after finishing. It uses desktop and mobile touch emulation in headless Chrome, with the resolver offline and app requests limited to fixed snapshot assets. Mixed requests must show both choices without fetching a result before a selection.

| Holdout per layout | Previous timely labels | Candidate timely labels | Candidate supported submits | Candidate supported final labels | Outcome |
|---|---:|---:|---:|---:|---|
| [Round 27](holdout-2026-12-26-round27.tsv) | 248/297 (83.5%) | 87/93 (93.5%) | 48/48 | 48/48 | Held for timing |
| [Round 28](holdout-2026-12-26-round28.tsv) | 232/284 (81.7%) | 80/81 (98.8%) | 47/48 | 44/48 | Held for one district route |
| [Round 29](holdout-2026-12-26-round29.tsv) | 236/288 (81.9%) | 85/87 (97.7%) | 46/48 | 43/48 | Held for timing, final labels, and two existing routing misses |
| [Round 30](holdout-2026-12-26-round30.tsv) | 240/294 (81.6%) | 84/86 (97.7%) | 48/48 | 48/48 | Held for an unsupported forecast and timing |
| [Round 31](holdout-2026-12-26-round31.tsv) | 223/287 (77.7%) | 73/75 (97.3%) | 45/48 | 43/48 | Held for timing, final labels, and three existing routing misses |
| [Round 32](holdout-2026-12-26-round32.tsv) | 240/303 (79.2%) | 86/88 (97.7%) | 48/48 | 48/48 | Held for an unsupported payment request and timing |
| [Round 33](holdout-2026-12-26-round33.tsv) | 225/283 (79.5%) | 89/92 (96.7%) | 47/48 | 47/48 | Held for timing and one existing BoardStat route |

Both rounds passed all six mixed requests and all 14 mixed and out-of-scope requests. Neither round changed any resolver decision relative to the frozen build. The twenty-eighth holdout still missed the same “Show me the City Council district for 120 Broadway, Manhattan” request as the baseline. The router now accepts the city prefix on explicit district display commands. The focused browser suite checks the district result and the official source link.

After the Seattle forecast correction, round 30 passed every gate on both layouts. Its timing rose to **84/85 (98.8%)**, cautious handling reached **14/14**, and supported routing and final labels both stayed at **48/48**.

Rounds 31 and 32 also passed every gate on their completed replays. They reached **81/82 (98.8%)** and **86/87 (98.9%)** timely labels respectively, with all 70 expected submit outcomes on each layout. The additional changes covered incomplete addresses, reporting years, direct citation and lookup wording, and provider guidance for requests to pay a bill.

No private question or address appeared in the checked requests or browser storage. The stricter preview can stay neutral on a short unpunctuated draft. A reader can submit it as written to get the result or a follow-up.

- Round 27 [per-question outcomes](holdout-round27-results-2026-12-26.tsv) and [per-task counts](holdout-round27-by-task-2026-12-26.tsv).
- Round 28 [per-question outcomes](holdout-round28-results-2026-12-26.tsv) and [per-task counts](holdout-round28-by-task-2026-12-26.tsv).
- Round 29 [per-question outcomes](holdout-round29-results-2026-12-26.tsv) and [per-task counts](holdout-round29-by-task-2026-12-26.tsv).
- Round 30 [per-question outcomes](holdout-round30-results-2026-12-26.tsv) and [per-task counts](holdout-round30-by-task-2026-12-26.tsv).
- Round 31 [per-question outcomes](holdout-round31-results-2026-12-26.tsv) and [per-task counts](holdout-round31-by-task-2026-12-26.tsv).
- Round 32 [per-question outcomes](holdout-round32-results-2026-12-26.tsv) and [per-task counts](holdout-round32-by-task-2026-12-26.tsv).
- Round 33 [per-question outcomes](holdout-round33-results-2026-12-26.tsv) and [per-task counts](holdout-round33-by-task-2026-12-26.tsv).

The final candidate `home-DX-d3m5X.js` retained every successful submit from the frozen reference and recovered the District maps and rent stabilization routes. The remaining miss was the 311 service request totals question for Queens CD 2. In round 33 the three early labels came from one draft that began with a complete pantry request, then added SNAP help. The real-typing replay showed zero specific labels at the sampled mid-draft pauses and **51/51** correct labels at the final samples where a specific label appeared. Headless Chrome `159.0.8154.113` ran **875** resolver checkpoints, **350** edits, **70** submits, and **60** focused checks per layout. The build and **1,194** unit tests passed. Both layouts made zero disallowed app requests. Firebase stayed on the existing release.

### Round 34 pantry-to-SNAP and BoardStat release check

The [fresh round 34 holdout](holdout-2026-12-26-round34.tsv) was frozen before the fixes. It includes a pantry question that adds an application request after a complete address, and a BoardStat question using “311 complaint totals logged.” The saved round 33 build served as the baseline. The build under test used `home-ikYkk1ZS.js`.

| Measure per layout | Baseline | Candidate |
|---|---:|---:|
| Timely and correct displayed labels | 91/92 (98.9%) | 95/95 (100%) |
| Expected submits across the full holdout | 69/70 | 70/70 |
| Supported submits | 47/48 | 48/48 |
| Supported final labels | 47/48 | 48/48 |
| Tasks meeting the per-task gate | 39/40 | 40/40 |
| Mixed questions with the expected choice | 6/6 | 6/6 |
| Cautious handling of mixed and outside-scope questions | 14/14 | 14/14 |

The candidate passed every gate in headless Chrome `159.0.8154.113` at 1440 px desktop and 390 px mobile touch emulation. Both layouts ran 902 resolver checkpoints, 350 browser edits, 70 full submits, 61 focused reply checks, and native typing pauses. No specific label appeared early at the sampled pauses, and all 52 specific final samples were correct. The resolver ran offline. The app downloaded only fixed assets, and checked requests and storage contained no private query or address data.

The round 33 replay also passed every gate with **91/91** timely labels, **48/48** supported routes, and all **70/70** expected submit outcomes per layout. The original pantry draft kept “Check question” after the address and at the pauses during “and help applying,” then changed to “Find food sites” after “SNAP.” The original BoardStat wording returned **5,003** 311 service requests for Queens CD 2 in September 2026 and showed the source link. The build and **1,200** tests passed. Guidance and question autocomplete also passed at 1440, 390, and 320 px. [Per-question results](holdout-round34-results-2026-12-26.tsv) · [Per-task counts](holdout-round34-by-task-2026-12-26.tsv)

Firebase Hosting released the tested build on December 26. The hosted HTML and homepage bundle matched the build byte for byte. The two original questions passed live in desktop and mobile touch emulation, with the expected SNAP and BoardStat source URLs and no private application requests. [Live AskNowNYC](https://asknownyc.web.app/)

To repeat the release check, save the two pinned CSVs in [Urban Heat provenance](../../public/urban-heat/PROVENANCE.json) under `.cache/urban-heat/`. Save the heat-index export as `heat-index.csv` and the air-temperature export as `air-temp-pinned.csv`. The browser suite serves these saved files locally. With Playwright available, run:

```sh
npm run build
node scripts/check-b34-routing-baseline.mjs --holdout-round34 --paced
```
