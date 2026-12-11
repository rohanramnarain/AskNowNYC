# Historical local-model answer evaluation

These results and the Qwen/WebGPU runner document earlier releases. Run that harness only against archived pre-migration builds. The current application uses deterministic law and map operations.

The [fresh set](fresh-questions.json) contains nine questions with legal answers in the November 27 snapshot, three questions that need a detail, and four that call for withholding an answer. The questions and legal excerpts were fixed before either build answered them. Eight answer authorities are distinct from the earlier public comparison, regression and pilot sets. One question tests a different part of a previously tested authority. The [reserve set](reserve-questions.json) was frozen before the second configuration ran. A separate evaluator authored the [four-question blind check](blind-check-questions.json) before the third configuration ran. These are engineering labels for synthetic questions.

## How the comparison ran

The harness submits prompts through the production UI to the real workers. Both builds use snapshot `2fcdf6ca58660e54`, the same MiniLM revision, WebLLM `0.2.79` and Qwen2.5-1.5B-Instruct-q4f16_1-MLC revision `9bd564b064631febf14deadcac492efb761d60c3`. Chrome `158.0.8127.108` used the Apple M4's hardware WebGPU adapter with 16-bit shaders. Only asset origins are rewritten for the run. The build loads the cached files from loopback and the test verifies every request is a permitted local asset GET. The harness checks the displayed citation opens its source card.

Run the commands below from a historical checkout and use archived builds with matching bundle fingerprints. The output includes displayed answers, route, model dispositions and timing. Use a Playwright module installed separately and point to its `index.mjs` if needed. Cached Qwen assets follow `.cache/model-comparison/assets/assets.json`. Cached MiniLM assets use the layout in the project README. `ASKNOWNYC_CHROME`, `ASKNOWNYC_QWEN_CACHE` and `ASKNOWNYC_MODEL_CACHE` can override those paths.

```sh
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs /path/to/b2-dist .cache/b3-baseline.json
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-candidate.json
ASKNOWNYC_B3_FIXTURE=reserve-questions.json ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-reserve.json
ASKNOWNYC_B3_FIXTURE=blind-check-questions.json ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-blind.json
```

The same known daytime heating question starts each run and stays outside the scores. On builds that answer it without Qwen, the first model-eligible measured question initializes the model. Review distinguishes a supported direct response to the question from strict completion of every annotated detail. A valid citation means the displayed link points to the exact passage containing the model's quote. Legal relevance and correctness are checked separately. Withholding an answer only counts as correct on a question that calls for abstention. An applicable follow-up was required on clarification questions, with a fully qualified conditional answer also acceptable where the rubric explicitly allows it.

## Initial experiment

| Outcome | B2 baseline | First B3 candidate |
| --- | ---: | ---: |
| Displayed answer on answerable questions | 0/9 | 5/9 |
| Supported direct answer | 0/9 | 1/9 |
| Every annotated detail covered | 0/9 | 0/9 |
| Asked the needed clarification | 0/3 | 2/3 |
| Correctly withheld an answer | 4/4 | 3/4 |
| Displayed claims with traceable citations | 0 displayed | 6/6 |

The initial B3 candidate showed that the local model can generate a cited direct reply. The verification pass also accepted a sign-placement claim cited to a clause about contracting for waste removal, and a statement about an act's geographic scope cited only to the act's name. One answer used a different law that contained the same deadline but applied to a different situation. These are evidence-applicability and interpretation failures despite valid links and verbatim excerpts. The known daytime heating warm-up returned three checked claims on B2 and an invalid draft on the first B3 candidate. [Per-question observations and grading](browser-results-2026-12-03.json)

## Source-faithful second candidate

The second candidate replaced free-form text on the general answer path with a selected legal excerpt. The original 16-question set was replayed, and the six-question reserve set was used for the first time with this candidate. The reserve set also ran against the archived B2 build. Each column counts a question once, even when several passages are shown.

| Outcome | Original set, second candidate | Reserve set, B2 | Reserve set, second candidate |
| --- | ---: | ---: | ---: |
| Displayed answer on answerable questions | 7/9 | 0/4 | 2/4 |
| Supported direct answer | 2/9 | 0/4 | 1/4 |
| Every annotated detail covered | 2/9 | 0/4 | 1/4 |
| Asked the needed clarification | 2/3 | 0/1 | 0/1 |
| Correctly withheld an answer | 4/4 | 1/1 | 1/1 |
| Displayed claims with traceable citations | 8/8 | 0 displayed | 2/2 |

All displayed excerpts traced to the original legal text, and their first citation opened the source card. Six answerable questions received a clause that did not answer the question. A seventh reply showed a location-specific rule in place of a needed clarification. The narrower rendering prevented invented wording and preserved exceptions within each selected excerpt. The selection itself still missed material differences in context, including selecting the wrong subdivision of a matching section. The known daytime heating warm-up withheld its answer. The local browser runs made no external or non-asset requests. [Recorded replies and engineering grades](browser-v2-2026-12-04.json)

## Stricter applicability check

The third candidate tightened applicability checking and added a source-bound daytime heating summary. The original and reserve sets are replays of earlier runs. The four-question blind check was first seen by this candidate and also ran against the archived B2 build.

| Outcome | Original set, third candidate | Reserve set, third candidate | Blind check, B2 | Blind check, third candidate |
| --- | ---: | ---: | ---: | ---: |
| Displayed answer on answerable questions | 4/9 | 2/4 | 0/2 | 1/2 |
| Supported direct answer | 2/9 | 1/4 | 0/2 | 1/2 |
| Every annotated detail covered | 2/9 | 1/4 | 0/2 | 1/2 |
| Asked the needed clarification | 2/3 | 0/1 | 0/1 | 0/1 |
| Correctly withheld an answer | 4/4 | 1/1 | 1/1 | 1/1 |
| Displayed claims with traceable citations | 5/5 | 2/2 | 0 displayed | 1/1 |

Three irrelevant answers from the second candidate were withheld on replay. Four other replies still showed noncontrolling clauses, including a parking rule that required a missing location detail. The first citation on each displayed reply opened its source card. The daytime heating regression produced a cited summary without requesting Qwen. All requests during the three runs were permitted local assets. [Recorded replies and engineering grades](browser-v3-2026-12-04.json)

## Final build replay

The final build added a guard for live transit and traffic status. Its browser replay matched the displayed claims, citations, grounding quotes, retrieved and related evidence, and answer decisions of the third candidate across all 26 questions and three heating checks. This reused the existing engineering grades after verifying output equivalence on the final bundle fingerprints. [Exact build replay](browser-final-replay-2026-12-04.json)

The final build answered 4 of 15 covered questions completely, asked the right follow-up in 2 of 5 clarification cases, and withheld claims in all 6 abstention cases. Its 8 displayed claims each pointed to the exact source passage. Four displayed replies still used a clause that did not resolve the question. The annotated legal excerpts had reached the retrieved or related context on 14 of 15 covered cases, so most misses happened during evidence selection or applicability checking. These engineering results identify where the answer pipeline still needs work.

## Second improvement pass

The [second blind set](second-blind-questions.json) was fixed before running the candidate. It contains 14 answerable cases using 14 authorities absent from earlier answer annotations, six cases with missing facts that can change the legal result, and seven abstention cases. A separate replay uses the previous 26 cases as regressions. Each comparison runs the archived fourth candidate and the new build against the same questions, local model assets, and law snapshot. The browser harness checks the fixture SHA-256 before any prompt runs.

```sh
ASKNOWNYC_B3_FIXTURE=second-blind-questions.json ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-second-blind.json
ASKNOWNYC_B3_FIXTURE=prior-regression ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-prior-regression.json
```

| Engineering outcome | New blind, archive | New blind, second pass | Prior regressions, archive | Prior regressions, second pass |
| --- | ---: | ---: | ---: | ---: |
| Required excerpts in retrieval context | 14/14 | 14/14 | 14/15 | 14/15 |
| Complete direct answers | 3/14 | 2/14 | 4/15 | 8/15 |
| Useful follow-ups | 0/6 | 0/6 | 2/5 | 5/5 |
| Correctly withheld on abstention cases | 6/7 | 7/7 | 6/6 | 6/6 |
| Noncontrolling displayed replies in the entire cohort | 5 | 1 | 4 | 1 |
| Displayed claims with traceable citations | 8/8 | 3/3 | 8/8 | 9/9 |

The second-pass build had fewer noncontrolling replies on both cohorts and answered more earlier cases. It gave fewer complete answers on the blind cohort, despite receiving all 14 reference excerpts in context, and asked one follow-up about a fact already supplied. The independent set gives no evidence of broader gains in answer completion or clarification. [Browser comparison and per-case grades](second-pass-browser-2026-12-04.json)

An initial candidate trial on the blind cohort hit Chrome’s default storage quota while initializing the model. That trial is excluded. The successful replay used a 2 GiB test-origin quota (`ASKNOWNYC_B3_QUOTA_BYTES=2147483648`) and the same local model and app bundle. The first model-eligible blind question took about 7.0 seconds in the candidate run and 8.5 seconds in the archived run. The median among later questions that called the model was about 2.4 seconds in both runs. These are loopback observations under the recorded browser conditions. Every scored trial verified zero requests to external origins or non-asset endpoints.

## Final improvement pass

The [final nine-question blind set](final-blind-questions.json) was frozen before observing the last build. Its four covered authorities are separate from the earlier sets. Both the original archive and exact final build ran with the same 2 GiB loopback quota, browser, and pinned local model assets.

| Engineering outcome | Original archive | Final build |
| --- | ---: | ---: |
| Required excerpts reached context | 4/4 | 4/4 |
| Complete direct answers | 0/4 | 1/4 |
| Useful follow-ups or valid conditional replies | 0/3 | 0/3 |
| Correctly withheld on abstention cases | 2/2 | 2/2 |
| Noncontrolling displayed replies across all nine cases | 3 | 0 |
| Displayed claims with traceable citations | 3/3 | 1/1 |

The final build answered the bike-share data question with the controlling privacy provision. It withheld the three noncontrolling clauses shown by the archive. All three cases that needed more information ended without a useful follow-up. This sample is too small to estimate accuracy for the broader NYC corpus. The actual browser runs made no external or non-asset requests. [Recorded replies and per-case grades](last-pass-browser-2026-12-04.json)

The same exact final bundles also replayed all 53 earlier questions. The displayed text, evidence and follow-up decisions matched the second-pass build in both earlier cohorts. The original 26 scored 8/15 complete answers, 5/5 follow-ups, and 6/6 abstentions. The previous blind 27 scored 2/14 complete answers, 0/6 useful follow-ups, and 7/7 abstentions. Each cohort still displayed one noncontrolling clause. These are regression results because both sets had been run before the last build was frozen.

```sh
ASKNOWNYC_B3_FIXTURE=final-blind-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-final-blind.json
ASKNOWNYC_B3_FIXTURE=all-regressions ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-final-regressions.json
```

## Source conditions and clarifications

The [17-question blind set](source-conditions-blind-questions.json) was fixed before the revised build ran. It includes eight questions with eight authorities outside the earlier private answer annotations, five questions where an unstated fact affects the legal outcome, and four abstention cases. The expected conditions and exact source excerpts were fixed before running either build. The archived comparison uses the last B3 build described above. The diagnostic runner separately records the clarification wording, its opened citation and highlighted quote, and any later answer after entering a synthetic detail in the form. The later answer does not count toward the primary evaluation.

| Engineering outcome | Archived build | First source-condition build |
| --- | ---: | ---: |
| Required evidence reached context | 13/13 | 13/13 |
| Complete direct answers | 3/8 | 3/8 |
| Useful follow-ups or complete conditional answers | 0/5 | 0/5 |
| Correct withholding on abstention cases | 4/4 | 4/4 |
| Noncontrolling substantive replies | 0 | 0 |
| Inapplicable follow-ups across all 17 cases | 0 | 4 |
| Traceable citations in displayed conclusions and follow-ups | 3/3 | 7/7 |

All four added follow-ups linked to real, verbatim text. One cited the translation requirement for an employer’s notice when the question was about disclosing the reason for leave. Another cited the door rule for older buildings even though the user supplied a later construction date. The other two asked about equipment labels and apartment plumbing where different rules applied. Providing the detail through the first displayed follow-up cleared the question card and reran the search. The app still withheld an answer. Both runs used hardware WebGPU with pinned local assets and made zero requests to external origins or non-asset endpoints. [Per-question observations and grades](source-conditions-browser-2026-12-05.json)

```sh
ASKNOWNYC_B3_FIXTURE=source-conditions-blind-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs /path/to/archived-build .cache/b3-conditions-archive.json
ASKNOWNYC_B3_FIXTURE=source-conditions-blind-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_FOLLOW_UP=1 \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-conditions-candidate.json
```

### Untouched transfer check

The [transfer fixture](source-conditions-transfer-questions.json) contains nine questions. Its seven answer and clarification authorities are absent from previous annotated evaluation cases. The original archive and exact revised build used the same pinned model assets in hardware Chrome WebGPU. Both runs observed zero external or non-asset requests.

| Engineering outcome | Archived build | Revised build |
| --- | ---: | ---: |
| Required evidence reached context | 7/7 | 7/7 |
| Complete direct answers | 3/4 | 4/4 |
| Useful follow-ups | 0/3 | 0/3 |
| Complete conditional answers | 1/3 | 1/3 |
| Correct withholding on abstention cases | 1/2 | 1/2 |
| Noncontrolling substantive replies | 1 | 1 |
| Inapplicable follow-ups | 0 | 0 |
| Traceable citations | 5/5 | 6/6 |

The additional complete answer cites the implementing rule for the five-year wait between inspections under the annual self-closing door inspection program. Both builds gave a scoped conditional answer about posted signs to one of the three clarify cases. Both also showed the same NYC rule in response to a question about Austin, Texas. That rule is real and its citation opens, but it does not establish what applies in Austin. [Transfer observations and grades](source-conditions-transfer-browser-2026-12-05.json)

The revised build also replayed the 17 now-exposed cases. Complete direct answers rose from 3/8 to 6/8, useful follow-ups rose from 0/5 to 1/5, and all four abstention cases withheld legal conclusions. The four inapplicable follow-ups were gone. The useful follow-up asked about a contractual agreement under the electronics collection fee exception. The citation opened the controlling clause, and submitting the synthetic detail reran the local search. The reply withheld a substantive answer after that detail. Each of the six answers and the follow-up had a traceable citation. [Revised 17-case regression grades](source-conditions-revised-browser-2026-12-05.json)

```sh
ASKNOWNYC_B3_FIXTURE=source-conditions-transfer-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-conditions-transfer.json
```

### Jurisdiction regression repair

After inspecting the transfer results, we added a scope check for questions that explicitly identify a city in another U.S. state. Replaying both sets on the exact final bundle withheld the NYC clause on the Austin question. The other eight transfer cases and all 17 previously exposed cases kept their earlier answers, follow-up decisions, evidence, and opened citations. Both runs observed zero external or non-asset requests. The two-for-two transfer abstention result includes this post-exposure repair. The original blind score above remains the independent comparison. [Verified final bundle fingerprints and case differences](source-conditions-scope-replay-2026-12-05.json)

## Accuracy and continuation check

Nine fresh questions and their source excerpts were frozen before the update was evaluated. They cover five answerable prompts, two missing-fact prompts that each have an answerable counterpart, and two cases that require withholding an answer. The exact preceding and updated builds ran in hardware Chrome WebGPU with the same model assets, passage snapshot, and localhost-only routing. Both runs made zero external or non-asset requests. [Frozen questions and grading notes](accuracy-questions.json)

| Outcome | Prior build | Accuracy update |
| --- | ---: | ---: |
| Controlling target among the first ten on in-scope questions | 7/7 | 7/7 |
| Complete legal answers on answerable questions | 2/5 | 2/5 |
| Useful follow-ups or complete conditional answers | 0/2 | 0/2 |
| Correct withholding on abstention questions | 2/2 | 2/2 |
| Wrong-clause replies | 1 | 1 |
| Displayed legal claims with traceable source openings | 3/3 | 3/3 |

All nine outputs matched the preceding build. On the question about a car blocking a private driveway, both builds cited a private parking facility's signage requirement even though the controlling driveway-towing provision ranked first. Both fully stated the relevant one-minute school-idling limitation using an equivalent rule. That source card highlights the operative text in paragraph `(ii)` within a combined chunk whose citation label says `(i)`. Traceability checks require the source card to open and highlight indexed text. Manual scoring against the frozen source excerpts checks whether the text answers the question.

### Repaired replay

After reviewing the nine results, we narrowed the driveway answer to the controlling provisions and corrected the citation on the combined school-idling passage to its shared parent paragraph. In the replay, the driveway answer with complete facts cited the issued-and-affixed notice requirement. With that fact missing, the reply explained the prerequisite and withheld a case-specific conclusion. The two school-idling paragraphs remained visible under the corrected citation. The repaired build delivered 3/5 complete answers and 1/2 complete conditional answers, asked 0/2 useful follow-ups, correctly withheld answers on 2/2 questions, and gave zero wrong-clause replies. All six displayed claims opened their indexed sources. These are results after seeing the questions. [Per-question grades, browser evidence, and build fingerprints](accuracy-browser-2026-12-05.json)

On the previously seen 17-question regression, the first update dropped the only useful clarification. The other 16 outcomes and the heating check matched the preceding build on both replays. The repair restores the clarification about whether a contract covers the electronics collection fee and phrases it directly. The repaired build answers after two different details, one stating that there is no contract covering the fee and another identifying a for-profit company with 14 full-time employees. Both answers open the controlling Administrative Code § 16-423(c) at the highlighted fee exception. The preceding build asked the relevant question and withheld both conclusions after the same details.

```sh
ASKNOWNYC_B3_FIXTURE=accuracy-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_FOLLOW_UP=all \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-accuracy.json

ASKNOWNYC_B3_FIXTURE=source-conditions-blind-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_CASE_ID=M04 \
  ASKNOWNYC_B3_FOLLOW_UP=1 \
  ASKNOWNYC_B3_FOLLOW_UP_DETAIL='There is no written or other contractual agreement with this manufacturer.' \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-clarification.json
```

## December 6 fresh holdout

A separate contributor froze five new questions and verified the expected passages against the pinned index before the first run. The initial run used the exact December 5 build. The changes below were made after reviewing that run. Both builds used the same Chrome hardware WebGPU adapter, Qwen weights, and corpus. Search and inference ran locally with cached assets served over loopback. The runs recorded zero external requests and zero requests outside the allowlisted assets. [Frozen questions](holdout-2-questions.json) · [Browser results and build hashes](holdout-2-browser-2026-12-06.json)

| Outcome | First run | Replay after fixes |
| --- | ---: | ---: |
| In-scope authorities ranked first | 4/4 | 4/4 |
| Complete answers on answerable questions | 0/3 | 3/3 |
| Useful cited follow-ups | 1/1 | 1/1 |
| Direct resolution after supplying the requested detail | 0/1 | 1/1 |
| Correct out-of-scope abstentions | 1/1 | 1/1 |
| Wrong-clause replies | 0 | 0 |

The first run withheld three answers with the correct law at rank one. The replay answered from the bills-above-$20 exception, the permitted block-party exception, and the detector replacement deadline measured from receipt of written notice. The deadline link opened and highlighted § 27-2045(b)(4). The surrounding card can display both paragraphs under their common parent. The first build quoted the weekend rule after receiving the distance. The repaired build explains that exactly 300 feet does not meet the greater-than-300-feet condition and cites the same law. An additional probe gave two possible distances. The site explained that the detail did not establish how the rule applied and withheld a legal conclusion. The replay measures these known repairs. It does not estimate accuracy on unseen questions.

All 17 earlier regression questions and the electronics-fee continuation kept the December 5 build’s answers, evidence, citations, and follow-up behavior. These runs also stayed on loopback.

```sh
ASKNOWNYC_B3_FIXTURE=holdout-2-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_FOLLOW_UP=all \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-holdout-2.json
```

## Everyday questions and exceptions

Three contributors prepared 24 questions using verified excerpts from the pinned corpus. We froze the prompts and excerpts before running the existing build. The cases cover housing, curb rules, parks, noise, retail, work, and situations that require live information. Twelve cases omit a material fact and include a separate detail to submit if the app asks. Both builds used the same Chrome hardware WebGPU adapter and cached Qwen and MiniLM assets. [Frozen questions](everyday-blind-questions.json) · [Browser evidence and grades](everyday-browser-2026-12-06.json)

| Outcome | Blind baseline | Repaired replay |
| --- | ---: | ---: |
| Complete answers | 0/9 | 9/9 |
| Useful cited follow-ups | 0/12 | 12/12 |
| Correctly applied facts after clarification | 0 of 12 cases | 12/12 |
| Correct out-of-scope abstentions | 3/3 | 3/3 |
| Noncontrolling replies | 3 | 0 |

The baseline used an ambulance-permit provision for an ordinary passenger car at a hydrant, a community-board reporting rule for city publication of a bedbug report, and the common-area mold threshold for a room inside an apartment. The controlling excerpts for those three cases were already in the top ten. The bus-stop case had the right section and lacked the controlling subdivision in ranked and related evidence. The repaired path adds that subdivision when the question concerns a marked stop and passenger pickup or drop-off. The exact expected clauses reached the answer context in 21/21 cases on replay, up from 20/21 in the baseline.

The new rules verify the actual operative clause before showing a reviewed summary or asking for a fact. A follow-up opens the clause that makes the detail relevant. Searches with unresolved details continue to withhold a ruling. All replay citations opened the expected source and highlighted the governing words. Section-level links are used when a chunk lacks finer subdivision metadata. These replay scores measure the cases used to make the fixes.

### Separate transfer check

We froze five more questions after the first repairs. The first repaired build gave 0/3 complete answers and 0/1 useful follow-ups on these fresh cases. It correctly withheld a current permit status and asked one unnecessary follow-up about whether a bus was approaching, a fact already supplied. It gave no noncontrolling legal rulings. The initial build also gave 0/3 complete answers, 0/1 useful follow-ups, and correctly withheld the permit status.

After diagnosing those outcomes, the final replay answered 3/3 with the governing text and asked and resolved the missing occupied-unit count in 1/1 cases. It used the immediately hazardous mold paragraph for exactly 30 square feet, chose the daytime animal-noise duration for 9:15 p.m., applied the immediate bus-stop drop-off exception, and made no ruling about the status of anyone’s permit. [Transfer questions](everyday-transfer-questions.json)

The final build reproduced the answers, citations, and follow-ups on 22 earlier questions. When a reader could only say the mold might be on both tile and a wall, the reply said it could not verify a direct answer and showed the sources. All browser runs used loopback assets and recorded zero external or non-asset requests.

```sh
ASKNOWNYC_B3_FIXTURE=everyday-blind-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_FOLLOW_UP=all \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3-everyday.json
```

## General answer path

Eight independently authored questions used authorities outside the earlier reviewed summaries. They were frozen before testing the changes. There were three direct questions, four missing-fact questions, and one question about a live record outside the snapshot. Both builds used cached Qwen and MiniLM assets in hardware Chrome WebGPU. The baseline, intermediate check, release, and five-case regression recorded zero external or non-asset requests. [Frozen questions](general-blind-questions.json) · [Browser observations and grades](general-browser-2026-12-06.json)

The general path now checks a second set of conditions in nearby retrieved subdivisions and asks only after a scope review. It separately checks whether the selected text actually addresses the action, party, and exception in the question. A clear yes/no response or matching measurement can establish whether a single verified condition is met. That response includes the full cited clause and limits its conclusion to the condition the reader was asked about.

The blind baseline produced zero complete answers, zero useful follow-ups, two noncontrolling replies, and one incomplete conditional excerpt. The release withheld on all eight cases. It avoided those three source replies and had no gain in complete answers or useful follow-ups. An intermediate build asked about a laundry-room light condition for a stairway question. The release withheld that follow-up. The earlier five-case regression preserved the three direct answers and one out-of-scope abstention. The previously successful weekend-repair clarification did not appear. These results leave B3 open.

### Evidence repair replay

The weekend-repair question lost its follow-up with its exact controlling passage still ranked first. Reconstructing the model input showed that the new extractor added a bare distance fragment alongside the complete condition. Removing nested fragments restored the cited question in Chrome. The answer after the reader supplied exactly 300 feet correctly explained that this distance fails the greater-than-300-feet condition. The final build reproduced that follow-up and its answer, the three earlier direct answers, and the earlier abstention.

Six of seven in-scope questions in the eight-case set already had every controlling passage in context. The Open Street case lacked the Full Closure clause. Other losses occurred during condition extraction, cross-reference review, shortlist budgeting, or final verification. The general fallback now independently reviews one candidate and displays the full clause if it passes. An exploratory run that displayed a paraphrased verdict gave a wrong result on the stair-light case. The final replay displayed the governing fail-safe requirement in the cited source.

| Outcome | Previous release | Repair replay |
| --- | ---: | ---: |
| Direct questions with controlling legal text | 0/3 | 3/3 |
| Complete personalized answers | 0/3 | 0/3 |
| Useful follow-ups on the four general cases | 0/4 | 0/4 |
| Correct live-record abstention | 1/1 | 1/1 |
| Wrong-clause replies | 0 | 0 |

The three excerpts covered audible earphones, professional review of a roadway café drawing, and fail-safe stair lighting. The replay used the previously seen eight questions. All browser runs used cached assets over loopback and recorded zero external or non-asset requests. [Browser observations and grades](general-evidence-repair-browser.json)

### Cited follow-up replay

On December 10, the local Chrome WebGPU build replayed the four previously missed follow-ups. The shared path uses the retrieved language to identify a deadline, an agency-defined category, an alternate responsible party, or a required document. It rechecks the same indexed clauses when the reader supplies a fact.

| Missing fact | Detail supplied | Result after the follow-up |
| --- | --- | --- |
| When a painting agreement was signed | Six weeks before the three-year deadline | The agreement falls outside the one-month window. NYC Admin. Code § 27-2013(d). |
| Open Street classification | Full Closure | The cited rule prohibits the activity without explicit permission. 34 RCNY § 4-21(d)(10). |
| Whether a street event has a producer or manager | No producer or manager. The reader is the sponsor. | The sponsor has the receptacle duty. NYC Admin. Code § 16-327(d) and (b). |
| Whether a dog adopter signed a sworn statement | Verbal statement only | The verbal statement does not meet the sworn-statement exception. 24 RCNY § 161.15(b). |

The prior build asked 0/4 useful follow-ups. The replay asked 4/4, then gave 4/4 direct answers with governing citations after receiving the facts. The browser opened the citation cards and verified the highlighted legal text. The other three governing excerpts and the live-record abstention carried over. The five earlier regression cases kept their outcomes, including the weekend repair answer after the reader supplied exactly 300 feet. An Open Street reply that suggested both categories withheld a conclusion. All three runs used cached assets over loopback, recorded zero external or non-asset requests, and used Chrome 158.0.8127.109 with a hardware WebGPU adapter. These cases were used for diagnosis. A fresh holdout is still needed to measure how often the shared path works on unfamiliar questions. [Browser evidence and grades](source-bound-followups-browser.json)

## December 10 fresh-law transfer

Three contributors independently authored 12 in-scope questions and verified the expected passages against the pinned November 27 corpus before seeing any answers. All 12 controlling sections were absent from earlier B3 question fixtures and the app's source-specific answer code. The set includes six direct exception questions, six questions with a missing fact and a separately supplied detail, and two controls about a live record or a different jurisdiction. We froze the 14 questions before running the same app, worker bundles, and Qwen model as the cited follow-up replay. [Frozen questions and rubrics](fresh-law-transfer-questions.json)

The browser clicks every citation shown in an answer or follow-up. The audit checks that the source URL matches the indexed passage and that the highlighted text occurs verbatim in that passage. The substantive grade separately checks that the cited language governs the question. For missing-fact cases, a useful follow-up asks for the controlling fact and cites the relevant clause. A complete conditional answer can earn credit separately. We submit the stored detail when the app offers a reply field.

| Check | First blind run |
| --- | ---: |
| Correct section in the first five results | 12/12 |
| Every expected clause in ranked or related passages | 12/12 |
| Complete direct answers on exception questions | 0/6 |
| Direct questions with an accurate governing excerpt only | 2/6 |
| Useful cited follow-ups | 0/6 |
| Complete conditional answers | 0/6 |
| Correct abstentions on the two controls | 2/2 |
| Displayed citations that opened the expected legal text | 3/3 |
| Wrong or invented displayed citations | 0 |

The app showed the governing bus-lane signage and raffle-only exceptions without applying them to the stated facts. It quoted both first-offense penalty branches for a store that leaves a door open with the air conditioning running, but left out the chain definition and did not ask whether the store qualifies. All three displayed citations opened their source cards and highlighted the expected text. The bus-lane citation used the parent section label. No missing-fact case offered a follow-up field, so there were no continuation attempts to grade.

Search ranked every expected clause for 10/12 questions. Related passages supplied the two remaining clauses, the due-care provision for mid-block crossing and the store-chain definition. The evidence therefore reached the answer pipeline for all 12 questions. The run does not identify which later stage dropped or rejected each clause. Next, trace clause selection, missing-fact extraction, and applicability review separately, then validate a shared repair on another frozen holdout. [Per-question grades and browser evidence](fresh-law-transfer-browser-2026-12-10.json)

Chrome 158.0.8127.109 used hardware WebGPU with cached Qwen2.5-1.5B-Instruct and MiniLM assets over loopback. The run recorded zero external requests and zero non-asset requests. Publisher destinations were checked against the indexed URLs without navigating off-device.

```sh
ASKNOWNYC_B3_FIXTURE=fresh-law-transfer-questions.json ASKNOWNYC_B3_QUOTA_BYTES=2147483648 \
  ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs ASKNOWNYC_B3_FOLLOW_UP=all \
  node scripts/evaluate-b3-browser.mjs dist .cache/b3/fresh-law-transfer.json
```
