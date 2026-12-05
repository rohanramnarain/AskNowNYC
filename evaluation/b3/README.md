# Local answer evaluation

The [fresh set](fresh-questions.json) contains nine questions with legal answers in the November 27 snapshot, three questions that need a detail, and four that call for withholding an answer. The questions and legal excerpts were fixed before either build answered them. Eight answer authorities are distinct from the earlier public comparison, regression and pilot sets. One question tests a different part of a previously tested authority. The [reserve set](reserve-questions.json) was frozen before the second configuration ran. A separate evaluator authored the [four-question blind check](blind-check-questions.json) before the third configuration ran. These are engineering labels for synthetic questions.

## How the comparison ran

The harness submits prompts through the production UI to the real workers. Both builds use snapshot `2fcdf6ca58660e54`, the same MiniLM revision, WebLLM `0.2.79` and Qwen2.5-1.5B-Instruct-q4f16_1-MLC revision `9bd564b064631febf14deadcac492efb761d60c3`. Chrome `158.0.8127.108` used the Apple M4's hardware WebGPU adapter with 16-bit shaders. Only asset origins are rewritten for the run. The build loads the cached files from loopback and the test verifies every request is a permitted local asset GET. The harness checks the displayed citation opens its source card.

Record the exact B2 `dist/` before B3 changes or reuse the archived build with matching bundle fingerprints. The output includes displayed answers, route, model dispositions and timing. Use a Playwright module installed separately and point to its `index.mjs` if needed. Cached Qwen assets follow `.cache/model-comparison/assets/assets.json`. Cached MiniLM assets use the layout in the project README. `ASKNOWNYC_CHROME`, `ASKNOWNYC_QWEN_CACHE` and `ASKNOWNYC_MODEL_CACHE` can override those paths.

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
