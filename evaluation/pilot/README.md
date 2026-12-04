# AskNowNYC evaluation pilot

This is an engineering benchmark for the November 27, 2026 snapshot, index `2fcdf6ca58660e54`. Its labels are provisional. Qualified legal review is still needed before using these results to make claims about answer accuracy.

The pilot includes 60 development prompts and 40 confirmation prompts. Cases cover everyday language, exact citations, missing facts, multiple provisions, exceptions, amended rules and questions beyond the municipal snapshot. The two development files mark cases from previously evaluated or tuned families with `known`. A separate author drafted the confirmation split against the pinned legal text before seeing retrieval or model results. It shares no book-qualified authorities or family slugs with development. This is a deliberately selected sample of the index. It does not estimate accuracy for a representative sample of residents' questions.

The confirmation prompts are now visible to the project and a baseline has been measured. Keep them out of tuning in B2 and B3. Treat any case used to guide a change as a regression case thereafter and obtain new independent examples when evaluating generalization.

## Run locally

From the project root, reuse the pinned MiniLM files in the local cache. If the cache is empty, a normal `npm run evaluate` can download the public MiniLM assets once. The pilot runner disables remote model access. Set `ASKNOWNYC_MODEL_CACHE` to use an existing cache outside `.cache/minilm`.

```sh
mkdir -p .cache/pilot
npm run evaluate:pilot -- --validate-only
npm run evaluate:pilot -- --split=development --out=.cache/pilot/development.json
npm run evaluate:pilot -- --split=confirmation --out=.cache/pilot/confirmation.json
```

The default run uses development. Use `--split=all` to reproduce both cohorts in the same run. The runner checks IDs, duplicate prompts, shared authorities across splits and past evaluations, and whether each excerpt in the reference set exactly matches the pinned passage data. It records benchmark file hashes, the index and ranker fingerprints, expected intents and actual routes. Existing public and 30-question evaluations retain their own commands and files.

## Scoring

Each record includes the synthetic prompt, a legal-issue family, a desired disposition, and required facts and exceptions. Targets are book-qualified source IDs with verbatim excerpts for substantive answers. The run resolves current citation metadata and records the passage version from the corpus. Exact lookup cases may use a catalog entry without full text. An in-scope substantive case requires all annotated excerpts to exist in the full-text index.

- Retrieval scores compare the same queries and snapshot using production keyword and hybrid search. Any-hit measures whether at least one required section appeared in the first five or ten passages. Section recall measures the fraction of required sections found. All-section recall measures whether every required section appeared. Excerpt recall checks the required passages separately from the section IDs. MRR@10 averages the reciprocal rank of the first relevant section, with zero for misses. Related clauses supplied after retrieval have their own context coverage measure.
- Route checks distinguish a citation lookup, a verified-rule summary, eligibility for local inference, and a sources-only reply. For an answerable question, returning sources alone is counted as missing an answer, even if its citations are useful. Tests for clarification require a clarification action. The current reader can leave these at sources but has no clarification step.
- Citation checks require a real passage ID and an exact quote available to the answer path. This checks source traceability. Human review scores whether the claim itself is supported and whether the answer includes the required facts and exceptions.

To repeat a human answer review, read each displayed claim against the cited law and its conditions. In a review file, supply the case `id`, the run's `replySha256`, `reviewer`, `reviewedAt` in `YYYY-MM-DD` form, a `dispositionCorrect` boolean, and boolean arrays `facts`, `exceptions` and `supportedClaims` in the order of the reference labels and displayed claims. Use `--review=<file>` to aggregate them. A changed answer invalidates the previous review. Counts apply only to the reviewed sample.

The runner exports evidence for actual local browser inference with `--fixtures=<file>`. Import observed worker results with `--replies=<file>`, using `id`, `evidenceSha256`, `status`, `claims` and measured `milliseconds`. Results must match the question and evidence from the current run. The default evaluator runs search and rule summaries and marks model-eligible cases pending. It leaves model output unmeasured until an actual reply is supplied.

## Baseline on December 3, 2026

| Cohort and search | Any section at 5 | Any section at 10 | All required sections at 10 | Required excerpts at 10 | MRR@10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development keyword | 45/51 | 48/51 | 47/51 | 51/67 | 0.761 |
| Development hybrid | 49/51 | 50/51 | 49/51 | 56/67 | 0.876 |
| Confirmation keyword | 33/36 | 34/36 | 33/36 | 34/41 | 0.751 |
| Confirmation hybrid | 36/36 | 36/36 | 35/36 | 39/41 | 0.868 |

Hybrid plus related passages included every required excerpt on 35 of 36 confirmation answer cases. The excavation and permit-copy case still lacked one required provision. The app gave sources only for all 36 substantive confirmation cases. On development, 6 of 51 covered answer cases got substantive replies, including five rule summaries and one actual model reply. All six exact citation cases across the splits resolved. All four expected abstentions stayed at sources, and the three clarification cases received no follow-up question.

In a strict engineering review of the six displayed answers, all 13 claims had valid source IDs and matching excerpts. One claim's wording broadened the rule beyond the cited scope. The replies included 4 of 8 required facts and 4 of 5 required exceptions. One reply met every annotated criterion. For example, the evening snow question received the general four-hour rule without the requested clock time, and the sidewalk-shed reply discussed penalties without stating the initial permit term. The answer sample is too small to generalize.

Warm search timings on the Mac M4 put hybrid search at about 15 ms median and 18 ms at the 95th percentile on the confirmation split. These are local Node search timings with cached MiniLM files. For the one case that reached generation, Chrome WebGPU measured about 7.8 seconds for the current Qwen2.5 worker. The local mirror loaded 880 MB of model assets, with about 2.8 seconds to initialize again from cache. This measures browser startup from local files. Phone performance and internet download times remain unmeasured.

The same single generation case was run on Qwen2.5 with WebLLM 0.2.89, Qwen3 1.7B and Qwen3.5 2B using the same retrieved context. Qwen2.5 and Qwen3 returned checked replies. Qwen3.5 returned an invalid draft that the worker withheld. A follow-up run gave all models the same controlling provision directly and recorded raw drafts separately. A one-case comparison provides a debugging baseline and leaves the earlier model decision intact.

The [versioned baseline](baseline-2026-12-03.json) records actual counts and timings. The scored run is reproducible with the [recorded worker reply](qwen25-replies-2026-12-03.json) and [engineering review](review-2026-12-03.json).

```sh
npm run evaluate:pilot -- --split=all \
  --replies=evaluation/pilot/qwen25-replies-2026-12-03.json \
  --review=evaluation/pilot/review-2026-12-03.json
```
