# Expose Law Reader citation navigation and search through WebMCP

## Summary

Add `go_to_citation` and `search` for browser agents already on a Law Reader page. The tools reuse the site's citation list and static Pagefind index. [Issue #70](https://github.com/BetaNYC/nyc-charter-laws-rules/issues/70)

- `go_to_citation` uses the existing book and title qualifiers, ambiguity rules and subdivision paths. It opens a resolved destination and returns choices when a citation needs one.
- `search` returns the first ten ranked references across the indexed books and the total. The visible search page and browser history stay as they were.
- The site registers both tools only where the native API is available. Indexes load on demand. Ordinary search and reading remain available when registration is unavailable or denied.

## Implementation

The provider shares Pagefind initialization and result paging with the Search page and calls the existing citation resolver. It validates input, checks generated links against the reader's own origin and checks the native execution signal before navigating. The change requires no new server or package dependency. The regular MCP server continues to use its own search and citation APIs.

## Verification

- `npm run test:site` passed 123 browser tests in Playwright Chromium `159.0.8154.6`, including native tool calls, citation ambiguity and navigation, ranking parity, cancellation, and ordinary search with WebMCP disabled or denied.
- The final focused WebMCP suite passed all seven tests, including two cases added after the full run started. They cover partial registration rollback and rejection of unsafe citation targets.
- `npm run test:site-data` passed 49 tests on the committed indexes. `npm test` passed 752 tests.
- Both tools ran through **Chrome DevTools → Application → WebMCP → Run tool** in Chrome `158.0.8127.89` with the experimental flag. `budget office` returned 10 of 228 results, starting at Charter § 259. `56 RCNY § 1-04(i)(3)` opened the correct Rules page and targeted `(i)(3)`. The manual tool runs used localhost.

## Browser support

Development uses the December 2, 2026 WebMCP draft at `f23f4c290975d72c38c57f5b1fc35e5e5b202d28`. Local test browsers use Chrome's experimental WebMCP flag. A citation jump may unload the source document before its result reaches the caller, so the destination and requested fragment are the success check. The README includes test steps. [Pinned draft](https://github.com/webmachinelearning/webmcp/blob/f23f4c290975d72c38c57f5b1fc35e5e5b202d28/index.bs) · [Chrome support and setup](https://developer.chrome.com/docs/ai/webmcp)
