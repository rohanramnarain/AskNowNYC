# A1 · Law Reader WebMCP design

Local design and browser evidence from December 2, 2026 against Law Reader `c12ccc8ff95eb4cb225b0884fe95896c60ae90e4`. These contracts define how A2 will expose the two jobs of the current search box to agents already on a Law Reader page. [Issue #70](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70)

## Tool contracts

Each input is an object with exactly one required string property, `citation` or `query`. Use `minLength: 1`, `maxLength: 256` and `additionalProperties: false` in the input schema. Validate again in the callback and trim before lookup or search. Whitespace-only, malformed and over-limit inputs return `{ status: "invalid_input" }`. Failed asset loads or unusable index data return `{ status: "unavailable" }`.

| Tool | Input | Behavior |
| --- | --- | --- |
| `go_to_citation` | `{ citation: string }` | A resolved citation starts navigation in the current tab. An entry requiring a choice returns options without changing the page. |
| `search` | `{ query: string }` | Return the first ten Pagefind hits across the indexed books. Leave the current page, visible results, filters and history alone. |

`go_to_citation` can return `{ status: "navigating", target }`, `{ status: "needs_choice", total, choices }`, or `{ status: "no_match" }`. A target or choice contains the generated `citation`, `book`, optional `heading` and root-relative `url`. Return at most ten choices in catalog order with the total count. A result with one choice is possible when the citation omits an essential book qualifier.

`search` returns `{ status: "ok", total, hits }` or `{ status: "no_match", total: 0, hits: [] }`. Each hit contains a canonical root-relative `url` and the index's `title`, `book`, `citation` and `kind` fields where present. Preserve the index's labels and ranking. The output is a list of references. The existing Search page can show snippets, filters and further pages.

Use native `document.modelContext.registerTool` with object input schemas. Return JSON-serializable objects. Chrome's tested in-page execute API delivers a JSON string for these results. Apply the read-only annotation to `search`. The citation tool changes the browser location through ordinary navigation and needs no custom approval flow. Mark index-derived output as untrusted content. Keep the first implementation compatible with Chrome 158. Chrome's guide dates optional registration `outputSchema` to 159. [Pinned WebMCP draft](https://github.com/webmachinelearning/webmcp/blob/f23f4c290975d72c38c57f5b1fc35e5e5b202d28/index.bs) · [Chrome imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)

## Citation navigation

Call `lookup(await loadCitations(), citation)`. The loader in `site/assets/law.js` reads the build's `/citations.json`. `site/assets/jump.js` already matches aliases, book qualifiers, reused numbers and subdivision syntax. Use its `jump` decision and `jumpTarget(entry, anchor)`. The human `destination()` function sends other input to the Search page. The callback needs the resolver's full result to distinguish a miss from a choice or an unavailable index. [Loader and form navigation](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/site/assets/law.js#L23-L68) · [Resolver and URL helpers](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/site/assets/jump.js#L231-L257)

Build URLs only from resolver output. Validate that the original path is root-relative and resolves to the current origin under the generated Charter, Administrative Code or Rules roots. Preserve the normal destination and fragment. A recognized section can have an absent requested anchor, so report navigation initiation with the base citation and target URL. Law Reader's existing landing logic handles fragment case and positioning. [Anchor handling](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/site/assets/law.js#L75-L107)

On a unique eligible match, prepare the result, check the execution signal and call `location.assign(url)` as the global jump form does. Return immediately. Success in a browser test is the expected destination and fragment. A full document navigation can interrupt result delivery. The Chrome API may resolve to `null`. Preserve the Search page's existing `location.replace` behavior on human submissions. [Chrome navigation and execution](https://developer.chrome.com/docs/ai/webmcp/imperative-api)

## Full-text search

Extract a small DOM-free Pagefind module from `site/assets/search.js` in A2. Move the lazy `engine()` initialization with `excerptLength: 30` and reuse its query, filter conversion and result-page hydration logic. Share one initialization promise across human search and the tool. Keep the existing Search page's citation handling, filter controls, page state and `runId` checks in `search.js`. The callback uses empty filters and page one and reads only the selected result records. `searchMeta()` already supplies the fields, and `pageUrl()` converts the index's file URLs to reader paths. Validate output URLs using the same origin rule as citation navigation. [Existing search and UI](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/site/assets/search.js) · [Generated metadata](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/scripts/lib/site/pages.js#L107-L124)

Keep tool searches read-only. Dispatching `law-search` would record the tool query in the URL, change the visible results and sometimes trigger a citation jump. Calling Pagefind directly preserves the existing Search page for human use and gives the agent stable ranked output. The citation tool provides the explicit page action.

Check the invocation's abort signal before and after awaited operations, before hydrating result records, and immediately before navigation. The current Pagefind API is shared with human search. Its promises may finish after an agent cancels. Discard the canceled result and let other calls finish.

## A2 entry point and tests

Use the end of the shared `site/assets/law.js` module for a feature-gated lazy provider import on the home, search and legal reader pages. Register once per document. Catch registration failures and leave existing handlers available. Keep citation and Pagefind data lazy until the corresponding tool is called. Add the new modules to the existing `ASSETS` list so the static build includes them. This design uses the existing assets, browser APIs and Playwright setup. [Shared layout](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/scripts/lib/site/layout.js#L45-L56) · [Asset copy list](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/scripts/lib/site/build.js#L40-L54)

Test exact and qualified citations, choices including the single unqualified Rules match, unknown records and requested fragments, invalid inputs and failed assets. Compare tool search to the visible first-page order. Check concurrent human and tool searches, cancellation before navigation, native registration with the flag, ordinary UI without the API, and denied registration. Full navigation should register the tools for the destination document where eligible. Check Back/Forward navigation in A2.

## Local evidence

- On the generated Law Reader site in Playwright Chromium `159.0.8154.6`, § 259 and 24-163 resolved directly. `530` returned two choices. Unqualified `Title 1, Chapter 2` needed a choice despite a single Rules match. The resolver preserved the `56 RCNY § 1-04(i)(3)` and `FC 102.4(1)` fragments. A nonexistent citation and a synthetic external URL returned no matches.
- On the same build, the first ten Pagefind paths for `budget office` matched the visible Search results in order. There were 228 hits across books and 70 with the Charter filter. A quoted synthetic miss returned zero. A separate call from a page without `search.js` produced the same unfiltered order without changing the page. External requests were blocked. [.cache/a1/reader-paths.log](../.cache/a1/reader-paths.log) · [.cache/a1/pagefind-probe.log](../.cache/a1/pagefind-probe.log)
- Isolated Chrome `158.0.8127.89` with `--enable-features=WebMCP` and no origin trial token ran the native lifecycle fixtures on loopback. Fragment navigation preserved the document and its tools. The caller received all five immediate replies for full navigation, with the same result when navigation was deferred with a timer. Waiting after initiating navigation lost all three replies. The destination document lacked the prior registration. Back/Forward Cache restoration was outside the probe.
- The same Chrome build passed a separate cancellation check. Pre-abort rejected with `AbortError` without invoking the callback. In-flight abort reached the callback signal and rejected the caller. Ending registration removed discovery while an in-flight execution continued. These tests used synthetic tools. The actual two Law Reader registrations and browser-agent UI remain untested until A2–A3. [.cache/a1-navigation/probe.log](../.cache/a1-navigation/probe.log) · [.cache/a1-navigation/cancellation.log](../.cache/a1-navigation/cancellation.log)
