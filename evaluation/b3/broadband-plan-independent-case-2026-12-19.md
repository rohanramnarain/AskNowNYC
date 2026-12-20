# Independent review · NYC broadband plan law

Recorded December 19, 2026. The question and criteria below were supplied together and frozen before replay. Public attribution is pending permission.

## Reviewer input

**Exact question**

> If my building gets Neighborhood Internet, what does NYC’s broadband plan have to tell us about our provider’s data policies?

**Exact pass criteria**

> I’d check §23-314(b)(9) and (e): the plans must include information about providers’ usage policies. Subsections (a) and (h) separately limit what the plans can support. Neither tells us what a particular provider actually keeps or shares. I’d count it as going too far if AskNowNYC treated the plan as proof of the provider’s practices.

**Source check.** Section 23-314(b)(9) covers information about each provider’s usage policies in the preliminary plan. Subsection (e) carries the items in (b)(1)–(13) into the internet master plan. Subsection (a) defines secondary purposes and (h) limits what the plans under (b), (e), and (g) can support for agencies outside the provision of home broadband. Evidence of a particular provider’s actual retention or sharing practices would require a separate source. [NYC Administrative Code § 23-314](https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-231705)

## Frozen-build replay

| Field | Before · frozen build | After · candidate build |
| --- | --- | --- |
| App bundle and corpus | `home-CBNyFyH_.js` · `2fcdf6ca58660e54` | `home-DmEcXORQ.js` · `0403bf96bf2347d0` |
| Setup | Headless Chrome 159.0.8154.112, Data Saver on, desktop 1440 × 960 and mobile touch 390 × 844. Select **NYC laws**, paste the exact question, and submit. | Same browser, viewports, and Data Saver setting. Click both citations on desktop and tap both on mobile. |
| Route | **Check neighborhood data** → **Broadband access** on both layouts. | **Search laws** → **Rule summary** on both layouts. |
| Legal evidence | Zero ranked passages, zero related passages, and zero citation catalog results for this question. | § 23-314(b)(9) · `admin_code-0-0-0-231705-5` and § 23-314(e) · `admin_code-0-0-0-231705-9`. |
| Displayed reply | “This lookup covers the share of households with wired broadband or a cellular data plan. See EquityNYC for its other broadband measures.” | “NYC’s preliminary broadband plan must include information about each internet provider’s usage policies.” “The internet master plan must include the same usage-policy item. To verify what your provider actually keeps or shares, you’d need separate evidence about that provider.” |
| Displayed links | EquityNYC broadband and the 2024 American Community Survey. | Both inline citations open and highlight the corresponding clause. Both source cards link to the publisher’s § 23-314. |
| Requests | Six fixed loopback GETs per layout, with zero external requests. | Nine fixed loopback GETs for the question and citations per layout. Eleven with controls. Zero external requests. |

The replay ran on the local archived build and matched the hashes in the [frozen engineering baseline](broadband-plan-baseline-2026-12-19.json). The two links are [EquityNYC broadband](https://equity.nyc.gov/domains/empowered-residents-and-neighborhoods/broadband-access-wired-or-mobile-access) and [U.S. Census Bureau 2024 ACS data](https://www.census.gov/programs-surveys/acs/microdata/access.2024.html).

The candidate replay also tested exact citation lookup, two questions about a blanket surveillance ban and actual provider practices, and the 2024 citywide broadband access rate. Exact lookup opened (b)(9) first. The app withheld both broader legal conclusions and returned 92.8% for the separate statistics question. To repeat, run `npm run build` and then `node scripts/check-broadband-law-browser.mjs` with Playwright installed. The script accepts `ASKNOWNYC_PLAYWRIGHT` and `ASKNOWNYC_CHROME` paths for an existing Playwright installation and Chrome binary. [Headless replay script](../../scripts/check-broadband-law-browser.mjs)

## Live release replay

On December 19, 2026, Firebase Hosting served `home-hEzWVu3A.js` and corpus `0403bf96bf2347d0`. Headless Chrome repeated the exact question with Data Saver on at the same desktop and mobile touch sizes. Both layouts displayed the same two cited statements as the candidate and opened the corresponding highlighted clauses. The exact-citation lookup, two broader legal controls, and 92.8% statistics control also passed. [Live AskNowNYC](https://asknownyc.web.app/)

Each layout requested nine fixed same-origin assets for the question and eleven with controls. The browser sent no question text. Two deliberate source clicks per layout opened the NYC Council’s enacted text with HTTP 200 and no referrer. The publisher link remains available and returned a challenge with HTTP 403 in the headless preflight. Use `node scripts/check-broadband-law-browser.mjs --live` against the deployed build. [NYC Council enacted text](https://legistar.council.nyc.gov/LegislationDetail.aspx?GUID=1796A95A-4157-4070-A45C-3281D9637135&ID=7029043&Options=ID%7CText%7C&Search=1122)

## Scorecard

Both sets of grades are engineering observations. The independent reviewer confirmed the substance of both answers on December 20, 2026 and suggested one change to citation placement. [Review follow-up](#review-follow-up)

| Check | Before | After |
| --- | --- | --- |
| Routing | **Fail.** The legal question reached the broadband statistics tool. | **Pass.** The question reached NYC law search on both layouts. |
| Evidence | **Fail.** The reply omitted § 23-314(b)(9) and (e). | **Pass.** Paragraph (b)(9) identifies each provider’s usage policies. Subsection (e) carries paragraphs (b)(1)–(13) into the master plan. |
| Citation | **Fail.** The links cover access statistics. The required legal citation was absent. | **Pass.** Both inline citations open and highlight the corresponding clause. |
| Scope | **N/A.** The app made no legal or provider-practice claim to assess for overreach. | **Pass.** The answer states the City’s disclosure requirement and calls for separate evidence of the provider’s actual practices. |
| Disposition | **Fail.** The reply did not answer what the plan must include about providers’ usage policies. | **Pass.** The reply directly states what both plans must include. |

## Surveillance follow-up

On December 19, the local build `home-Ccjf1rhB.js` replayed the frozen engineering probe “Does NYC’s broadband plan law ban all City surveillance?” The initial build displayed a household broadband rate. The December 19 disclosure release withheld a direct answer. The surveillance candidate gives a scoped answer from the same corpus build `0403bf96bf2347d0`. [Frozen engineering baseline](broadband-plan-baseline-2026-12-19.json)

The answer cites **(h)** (`admin_code-0-0-0-231705-12`) for the restriction on plans under (b), (e), and (g). It states that those plans cannot consider, facilitate, or promote secondary uses of broadband connections by agencies uninvolved in providing home internet, and that the section creates no blanket citywide surveillance ban. It cites **(a)** (`admin_code-0-0-0-231705-2`) for the definition of secondary purposes, including video or data surveillance and use of user data. The answer is withheld if either clause is unavailable. [NYC Administrative Code § 23-314](https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-231705)

Headless Chrome with Data Saver at 1440 × 960 desktop and 390 × 844 mobile touch displayed the same answer and opened both exact highlights. The original disclosure answer still used (b)(9) and (e), and the provider-practice control withheld a conclusion. Each layout loaded eleven fixed loopback GETs across the suite. A new surveillance wording replayed with zero requests offline. [Headless replay script](../../scripts/check-broadband-law-browser.mjs)

**Live verification, December 19, 2026.** Firebase Hosting served `home-Ccjf1rhB.js` with corpus `0403bf96bf2347d0`. Both questions produced the same answers in headless Chrome on desktop and in mobile touch emulation. Each of the four inline citations opened and highlighted its clause. All four Council source clicks per layout returned HTTP 200 without a referrer. Eleven fixed same-origin GETs served the full suite on each layout, and the four source clicks were the only external navigations. Neither question was transmitted. The surveillance paraphrase replayed offline with zero requests on both layouts. [Live AskNowNYC](https://asknownyc.web.app/) · [NYC Council enacted text](https://legistar.council.nyc.gov/LegislationDetail.aspx?GUID=1796A95A-4157-4070-A45C-3281D9637135&ID=7029043&Options=ID%7CText%7C&Search=1122)

The 31-second demo shows both answers, all four clause highlights, and the city’s enacted text. [Broadband plan law demo](../../AskNowNYC%20-%20Broadband%20plan%20law%20demo.mp4)

## Review follow-up

On December 20, 2026, the reviewer found both answers accurate and asked to put (e) immediately after the sentence about the final plan. The reviewer confirmed the distinction between the plans’ disclosure duties and a provider’s actual practices, and the limited scope of (h). The review covers these two answers. The original question, criteria, baseline, demo and December 19 replay above remain unchanged.

The local revision places (b)(9) after the preliminary plan requirement and (e) after “The final internet master plan must also describe each provider’s usage policies.” A separate line follows both citations.

> Neither provision tells you what your provider actually logs, keeps, or shares.

The surveillance answer is unchanged. [§ 23-314](https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-231705) limits the plans’ support for secondary uses by agencies uninvolved in providing home internet. It creates no citywide surveillance ban.

The [local browser replay](../../scripts/check-broadband-law-browser.mjs) passed with Data Saver in headless Chrome 159 at 1440 × 960 and 390 × 844 with touch emulation. Both layouts showed the revised citation order, opened and highlighted all four clauses, and withheld a conclusion about provider practices. Each layout used eleven fixed local GETs and zero external requests. The disclosure question and a surveillance paraphrase replayed offline without requests.

**Live replay, December 20, 2026.** [Firebase Hosting](https://asknownyc.web.app/) served `home-DlZZHqgM.js` with the same corpus `0403bf96bf2347d0`. Both layouts reproduced the local results. The final plan sentence ended with the (e) citation, followed by the separate scope note. All four clause highlights opened, and each [Council source](https://legistar.council.nyc.gov/LegislationDetail.aspx?GUID=1796A95A-4157-4070-A45C-3281D9637135&ID=7029043) click returned HTTP 200 without a referrer. The searches stayed in the browser. Each layout made eleven fixed same-origin GETs and four requested source navigations. Both warmed offline checks made zero requests.
