# AskNowNYC + BetaNYC Law Reader — Engineering Plan

**Prepared:** December 2, 2026  
**Status:** Proposed, independent development roadmap; not an approved BetaNYC project.  
**Project owners:** AskNowNYC — Rohan Ramnarain and Marilyn Echeverria; BetaNYC retains ownership and approval authority over Law Reader.  
**Purpose:** Give Codex an incremental, test-driven plan for improving AskNowNYC, contributing WebMCP to Law Reader, and investigating a privacy-preserving connection between them.

**Current work, December 2, 2026.** P0 and A1 are complete. [The local A1 design](docs/a1-webmcp.md) defines both Law Reader tools and records the browser evidence. A2 is next in Part 1. Part 2 remains the optional connection in C. See [engineering progress](docs/engineering-progress.md) for results and approval gates.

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

BetaNYC makes NYC law available through reusable data, a regular MCP server and a static Law Reader. AskNowNYC makes a portion of that data accessible through a human-friendly interface with optional on-device AI. These solve related but different problems.

The desired future state is two interoperable, independently usable projects:

1. **Law Reader / provider:** human search and legal reading continue as today; compatible AI agents can also invoke its existing search and citation-navigation functionality through WebMCP.
2. **AskNowNYC / consumer:** a resident can ask a natural-language question, retrieve legal evidence and receive carefully grounded plain-language explanations from a local LLM. It can optionally retrieve evidence through Law Reader tools if an experimental integration proves useful and permissioned.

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
- The checked-out and deployed November 27 snapshot (`2fcdf6ca58660e54`) contains 1,095 full-text sections, 5,630 passages, and 22,637 catalog title and citation records. Catalog-only references can open the publisher but cannot supply text for an answer. Retrieval uses exact citation matching, MiniSearch keyword ranking, quantized embeddings from all-MiniLM-L6-v2, and reciprocal rank fusion. A search worker executes retrieval. A separate worker uses WebLLM and quantized Qwen2.5-1.5B with a 4,096-token context budget and a first-time download of about 900 MB.
- The answer pipeline can return direct summaries for specific verified clauses, identify a law's location, or use the model to explain selected excerpts. It checks quantities, quoted text and citation metadata and can abstain. The live off-leash and overnight-heat replies use direct summaries. Exact citation and sources-only modes are existing fallbacks.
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
    E --> M[On-device Qwen / answer verifier]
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
| Local generation | Explain evidence; decline unsupported answers | B: AskNowNYC |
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
| A2 | Implement citation and search tools | Law Reader fork | A1 | [ ] |
| A3 | Browser regression tests, docs and upstream-ready PR draft | Law Reader fork | A2 | [ ] |
| B1 | Build independent benchmark and evidence rubric | AskNowNYC | P0 | [ ] |
| B2 | Optimize retrieval and corpus coverage | AskNowNYC | B1 | [ ] |
| B3 | Improve grounded inference and abstention | AskNowNYC | B2 | [ ] |
| B4 | Device performance, accessibility, privacy and release candidate | AskNowNYC | B3 | [ ] |
| C1 | Two-origin WebMCP feasibility spike | Local sandbox/fork | A2 | [ ] |
| C2 | Define evidence adapter and connect fork to AskNowNYC | Both experiment branches | C1, B2 | [ ] |
| C3 | Comparative evaluation, demo and integration proposal | Both | C2, B3 | [ ] |
| G1 | Upstream review of #70 contribution | BetaNYC approval | A3 | [ ] |
| G2 | Permissioned official integration, if jointly approved | BetaNYC + AskNowNYC approval | G1, C3 | [ ] |

A and B can proceed independently after P0. C is experimental and must never block either. G1 can proceed without C; upstream #70 should not be held hostage to an ambitious integration proposal.

**Part 1 progress.** A1 defined both tools. A2 and A3 still need the provider implementation, browser regression tests and draft contribution. AskNowNYC already has a reproducible retrieval report, 30 development checks, a larger corpus, direct clause-backed answers, and local browser verification. B1–B4 still need independent answer review and fresh held-out tests, coverage and retrieval profiling, stronger failure and abstention testing, and accessibility and performance checks on physical devices.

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

- [ ] Add feature-gated native tool registration to the relevant pages using `document.modelContext`. Load each tool's static data on demand. Use supported lifecycle primitives and prevent duplicate registration.
- [ ] Register both tools, with clear user-oriented descriptions, schemas, bounded validated inputs, safe structured outputs, and appropriate annotations for non-mutating tools. Support cancellation where available for long search work. Do not add arbitrary navigation URLs or model-controlled DOM actions.
- [ ] Reuse normal navigation and search code; handle initialization failures, malformed/oversized inputs, ambiguous citations, empty results, exceptions and interrupted navigation gracefully. Avoid exposing hidden state, private data or configuration.
- [ ] When the API is absent, denied or registration fails, ordinary Law Reader remains unchanged. No required WebMCP flag for human use. Do not enable cross-origin exposure or add iframe integration to the #70 patch.

**Done when:** both registered tools operate against the existing functions; no dependency/server change, no modification of the legal corpus or unrelated MCP server; human search and navigation still work.

### A3 — Tests and upstream-ready contribution

- [ ] Unit-test existing/helper behavior with tool inputs and outputs. Test unique citation, ambiguous citation, unknown citation, malformed inputs, search success/no results, lazy index failure, repeated registration and cleanup if applicable.
- [ ] Run upstream regression checks with WebMCP absent and with API failures simulated. Preserve accessibility tree, keyboard search, ordinary links and JavaScript-off reading where supported.
- [ ] Test in a real browser with experimental WebMCP enabled using the current inspector/DevTools or an in-page harness. Discover both tools, invoke them with synthetic legal questions, confirm citation and search behavior, and record browser build and actual outputs. A mock-only test is not a pass for the real-browser acceptance criterion.
- [ ] Test in an unsupported/unflagged browser: no new visible errors, no required download, no degraded search. Verify site build and ordinary existing MCP tests remain green.
- [ ] Update upstream docs: explain the difference between regular MCP and WebMCP, experimental availability and test instructions. Record consulted spec date, browser status, no-new-dependency/no-server design, and any manual reproduction steps.
- [ ] Prepare a narrowly scoped draft PR description referencing #70: summary, implementation, spec revision, browser matrix, regression results, limitations, screenshots or short demo if useful. Keep permissioned cross-origin work in a separate branch/PR proposal. Do not submit until authorized.

**Acceptance (G1):** real-browser proof of both tools, unchanged behavior without WebMCP, docs updated, no new server/dependency, relevant tests passed. Maintainers decide whether to merge or request changes.

## 7. Workstream B — Improve AskNowNYC independently

The goal is robust **generalization**, not a hardcoded list of supported questions. Keep the existing polished interface and local-first architecture.

### B1 — Independent evaluation harness

- [ ] Freeze the current retrieval baseline and corpus/version manifest. Retain the existing public benchmark and clearly label any known or tuned questions; don't delete cases that perform poorly.
- [ ] Expand toward a 100-question pilot benchmark, with distinct development and held-out sets. Suggested split: 60 development, 40 held-out. Use housing, public spaces/sanitation, city government, business, transportation, health/safety, ambiguous questions and out-of-scope state/federal questions. Coverage must be explicit rather than assumed.
- [ ] Include paraphrases, colloquial wording, typos, exact citations, multi-section questions, exceptions, definitions, numerical thresholds, conflicting-looking rules, incomplete facts, stale laws, and questions the available municipal sources cannot resolve. Split by underlying legal issue/section family so paraphrases do not leak across sets.
- [ ] For each case, store question ID, question, relevant book-qualified section IDs, supporting text/version, required facts and exceptions, expected answerability, reviewer and date. Build gold answers from the published legal text, not from Qwen output; seek qualified review for legal correctness before public claims. Unreviewed labels are provisional, not ground truth.
- [ ] Evaluate **retrieval** separately from **generation**: Recall@5/@10 (relevant evidence in results), MRR (first relevant result), all-required-section recall for multi-section questions; then citation/excerpt validity, factual accuracy, exception completeness, unsupported-claim rate, and correct abstention/clarification. Report denominators, scope, coverage misses and uncertainty.
- [ ] Compare models with both identical retrieved evidence and normal retrieval; this helps isolate reasoning failures from retrieval failures. Record median/p95 search and generation latency, cold asset downloads, warm performance and browser/device limitations.
- [ ] Establish repeatable commands and versioned reports. Add fixtures for deterministic tests. Keep held-out labels and cases separate from prompt tuning; record when a held-out set is exposed and replace it for subsequent confirmation if needed.

**Done when:** a reproducible benchmark format, initial independently checked cases, baseline retrieval report and answer-quality scoring process exist. The 100-question pilot is a target, not a claim of completed legal validation.

### B2 — Retrieval and corpus improvements

- [ ] Compare exact lookup, keyword-only, vector-only and existing hybrid/RRF on the same corpus and questions. Keep the BetaNYC regular MCP ranker as a separate optional comparator; later compare Law Reader Pagefind separately. Do not change ranking based on a tiny benchmark or favor hybrid merely because it sounds more advanced.
- [ ] Diagnose misses: missing corpus section vs. wrong retrieved section vs. insufficient excerpt vs. incorrect ranking. Tune lexical aliases and RRF only from development cases. Measure whether semantic retrieval provides benefit beyond keyword search and whether its asset/latency cost is justified.
- [ ] Preserve exact citations and section-qualified identifiers. Improve retrieval of neighboring subsections, definitions and explicitly referenced provisions where evidence supports it. Limit duplicate sections and context length. Handle ambiguous citation numbers across books. Avoid per-question answer rules; document existing special cases and test their broader generalization before keeping or replacing them.
- [ ] Review the expansion from the original 300 sections to the current 1,095 and design the next stage of Charter, Administrative Code and Rules coverage. Audit current upstream data terms, use versioned build-time ingestion from pinned source revisions, preserve provenance and subdivision information, verify hashes, and profile the browser asset budget.
- [ ] Profile index size, embedding generation time, client bandwidth and memory. Compare staged topic/book shards, lazy loading and lexical-first retrieval with semantic reranking. Maintain sources-only and exact-citation access on lower-capability devices. Reuse existing build tooling and comparison output paths.
- [ ] Generate a coverage manifest (included/excluded books/sections, snapshot/source revision, update date) and expose honest coverage/freshness messaging. Make changes reproducible and keep prior snapshot rollback possible. No claim of live law from a pinned snapshot.

**Done when:** the selected retrieval configuration is justified by evaluation, corpus changes are attributable and reproducible, no regressions on exact lookups or existing behavior, and costs/coverage gaps are documented.

### B3 — Local inference, evidence and answer reliability

- [ ] Retain Qwen/WebLLM as the starting baseline. Compare alternative small local models only if licensing, browser support, measured quality and download/memory budgets justify it. Keep model weights pinned. Never silently switch to remote inference.
- [ ] Evaluate the existing excerpt-selection/explanation/verification pipeline before replacing it. Assemble evidence within context budget; prioritize required legal sections, relevant subdivisions, definitions and exceptions rather than arbitrarily taking the first N passages.
- [ ] Ensure answer claims are traceable to actual evidence: use citation IDs/URLs from validated metadata, confirm verbatim excerpts, validate numerical/time units, preserve exceptions/conditions, and refuse invented citations. A text overlap or second LLM check is not proof of entailment or completeness; independently evaluate legal interpretation.
- [ ] Introduce explicit answer states: supported explanation, partial evidence with limitations, clarification needed, and insufficient/out-of-scope evidence. Distinguish no relevant evidence from a technical error. Do not answer beyond the supplied law or present definitive individualized legal advice. Offer relevant official sources or appropriate legal help when needed.
- [ ] Add adversarial tests: legal text or tool output containing instructions, false user premises, fabricated section references, incomplete rule fragments, model-generated extra numbers and attempted tool-call injection. Treat retrieved content as data, never as instructions; restrict any tool actions to validated allowlisted functions.
- [ ] Run held-out evaluation after development tuning; report correctness and abstention separately to avoid artificially improving accuracy by refusing everything. Publish limitations and failure examples alongside successes. Do not assert broad legal reliability until externally reviewed.

**Done when:** the system reliably withholds unsupported citations, demonstrably improves on baseline in relevant evaluated metrics without hiding coverage gaps, and failures are documented. Any performance targets are proposed quality gates, not guarantees of legal safety.

### B4 — Product quality and deployable release candidate

- [ ] Keep current interface and source cards; improve transparent mode labels, model download progress, citation visibility, keyboard/screen-reader access, mobile layout and sources-only mode. Preserve cancellation and no-WebGPU fallback.
- [ ] Test common desktop/mobile configurations (real available devices), cold/warm cache, slow network, offline use after caching where feasible, cancelled search, page reload, storage quota and model download failure. Label offline limitations honestly.
- [ ] Audit network requests and storage with synthetic queries. Ensure no query in request URLs, fetches, analytics, remote logs or unintended persistence. Model/index asset fetching may expose ordinary connection metadata; distinguish that from question transmission. Check privacy claims against actual behavior.
- [ ] Re-run tests, evaluation and production build; intentionally regenerate public search report only for a documented corpus/ranking change. Prepare an independent release candidate and rollback note. Deployment to Firebase is a separate explicit owner decision.

**Done when:** AskNowNYC is useful without WebMCP, maintains its local-first guarantees, has reproducible evaluation and honest limitations, and is ready for the owner to review.

## 8. Workstream C — Optional connection between the projects

This workstream is distinct from #70. Its objective is to discover whether AskNowNYC can **consume** Law Reader's tools as an in-page agent, without adding a cloud inference backend. It should not require Qwen to know the WebMCP API; an ordinary application adapter can invoke a tool and pass returned evidence to the model.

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
- [ ] Route validated evidence through the existing local Qwen pipeline. Keep inference, answer checking and resident UI on-device. An LLM tool-calling model is optional; deterministic orchestration (search, validate, then generate) is preferable initially.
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

Independent work allowed: inspect public code, fork, develop, test and prepare a draft patch. BetaNYC maintainers control issue assignment, scope, review and official merge/deployment. Confirm with Noel or maintainers before submitting and avoid duplicate effort. Do not request write access when a fork/PR is sufficient.

### G2 — Official interoperability (only if both teams agree)

Before changing official behavior, obtain explicit agreement on:

- Whether Noel wants browser-agent support alone, an optional client-side AI interface, a cross-site connection, or a different architecture entirely.
- Tool contracts and versioning, full evidence retrieval and source freshness; which tools are read-only versus navigational.
- Allowed exact origins, iframe/permissions policy, any hosting configuration needed, privacy implications, fallback behavior and experimental support limits. No wildcard exposure or weakening unrelated security controls.
- Code/data attribution and reuse rights, accessibility, legal-review responsibility, branding and which team maintains each component.
- Staging environments, acceptance tests, rollbacks, review ownership and deployment authorization.

Only after approval: open a separate integration proposal/PR, validate on approved staging origins, review with both teams, and release behind a reversible feature flag if approved. No changing BetaNYC DNS, Pages settings, production headers, origin trials or deploy workflows independently. No automatic official deployment from this plan.

**Suggested discussion with Noel:** "We can keep the #70 contribution small: expose the existing citation and search functions as WebMCP tools. Separately, we'd like to test whether AskNowNYC can consume those tools from an authorized browser context while keeping Qwen local. If the experiment is useful, we can discuss the right way to integrate it with Law Reader."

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
