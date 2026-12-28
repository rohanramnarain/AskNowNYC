# B40.1 City capital funding audit

**December 28, 2026.** The FY2027 Council capital book contains **1,213 Part I project records** across all five boroughs. A candidate on-device catalog with exact page citations and the verified McKinley Park Library pin measured **33,467 bytes gzipped**. The catalog covers additions in the FY2027 adopted budget book, including its published FY2028 amounts.

## Sources and reuse

- **Council workbook.** The Research & Data site served `Capital-Database.xlsx` without credentials. Its 109,464-byte response matched BetaNYC’s October 12 manifest byte for byte. The `FY27 CAPITAL` sheet has 1,213 records and one header. Its nine columns are project ID, borough, budget line, Council district, sponsor, title, description, FY27, and FY28. The Council replaces this workbook at a fixed URL. Pin its SHA-256, `8571bf39d2ff1d090f8bdc5bd69d723f425d1df0be69bf76f1bf84f8ffac63c0`. [Council workbook](https://rnd.council.nyc.gov/src/assets/Capital-Database.xlsx) · [BetaNYC manifest](https://github.com/BetaNYC/New-York-City-Budget/blob/4b5d60ba9eca7189fda9fdb992c33318127e2451/source/expense-funding-disclosure/MANIFEST.csv)
- **NYC Open Data.** The Council’s `t474-a92g` metadata reported a December 15, 2026 update. Filtering for `reported='FY27'` yielded 1,209 FY2027 and six FY2028 amount rows. An independent grouped query returned the same counts and totals. The 1,215 `(project ID, budget line, amount fiscal year)` keys and nonzero dollars matched the workbook exactly. The export provides a `reported` year as well as an amount year. Filter on `reported='FY27'` for this edition. [City Council Capital Budget](https://data.cityofnewyork.us/d/t474-a92g) · [Dataset metadata](https://data.cityofnewyork.us/api/views/t474-a92g.json)
- **BetaNYC checked tables.** Release `pdf-tables-2026-12-25-486a44e`, built from commit `486a44e9a0325a7a15b2197a608adbe47899c3b5`, packages the capital book in `pdf_capital_sd`. The FY2027 family has 1,391 rows and upstream status `reviewed`. The archive is 17,697,164 bytes gzip and contains additional years and budget families. Its SHA-256 is `ecce767487c3eaf45e8d6b51e80358334bbbf2ee92c11d699fd3b177ae67ab19`. The release manifest matches the GitHub asset digest. [Checked tables release](https://github.com/BetaNYC/New-York-City-Budget/releases/tag/pdf-tables-2026-12-25-486a44e) · [BetaNYC capital book tool](https://github.com/BetaNYC/New-York-City-Budget/blob/main/mcp/README.md#the-checked-pdf-tables)
- **Reuse.** BetaNYC’s MIT license covers its derived tables, documentation, and code. Keep its copyright and permission notice with the browser projection and credit the Council as publisher. The Council retains rights in the source workbook and PDF. Use compact factual fields and link to the official documents. The NYC Open Data extract is subject to the portal’s terms, including source, version, and modification notices. Provenance should identify both PDF revisions, the checked release, and the reviewed sponsor and location fields. [BetaNYC license and source scope](https://raw.githubusercontent.com/BetaNYC/New-York-City-Budget/4b5d60ba9eca7189fda9fdb992c33318127e2451/LICENSE) · [NYC Open Data policies](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) · [NYC.gov terms](https://www.nyc.gov/main/terms-of-use)

## Official page and location checks

The workbook row **689** identifies `CC0719` under budget line `LB D104`, with borough `K`, Council District 38, and sponsor Avilés. The Council’s final PDF gives the full Sub ID **`LB CC0719`** under Brooklyn Public Library and prints **$1,000,000 in FY2027** and **$0 in FY2028**. It is on **PDF page 48**, displayed as page 45 of the Part I detail. NYC Open Data and the checked table agree on the amount. The Brooklyn Public Library branch page confirms **6802 Fort Hamilton Parkway, Brooklyn, NY 11219**. The existing NYC AddressPoint snapshot resolves that exact address to **40.62913, -74.01180**. AskNowNYC’s public computer snapshot independently identifies the same facility as `BPL040` at the same address. Use the AddressPoint location for the pin. [Official row, PDF page 48](https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/07/Supporting-Detail-for-FY2027-Changes-To-the-Executive-Capital-Budget-Pursuant-to-Section-254.FINAL-07.07.26.pdf#page=48) · [Brooklyn Public Library](https://www.bklynlibrary.org/locations/mckinley-park) · [AddressPoint provenance](../public/addresses/manifest.json) · [Public computer provenance](../public/public-computers/PROVENANCE.json)

The Council’s budget landing page links to the 80-page **FINAL 07.07.26** edition, SHA-256 `9529bdc38876e85725e061cc2f8b6bb687ae7370ac82db6211ff6cbd541284ad`. BetaNYC’s checked table used the 80-page **V4** edition, SHA-256 `4c48252ec0d0a7b6795456feaa53f303193e6a8dcf608b2984758000139d5b90`. Reading the FY2027 and FY2028 numeric columns by Sub ID in the final PDF matched all **2,426 cells** in the checked Part I table. The McKinley entry appears on the same page in both. [Council budget landing page](https://council.nyc.gov/budget/fy2027/) · [BetaNYC source PDF](https://github.com/BetaNYC/New-York-City-Budget/releases/download/pdf-tables-2026-12-25-486a44e/4c48252ec0d0a7b6795456feaa53f303193e6a8dcf608b2984758000139d5b90.pdf)

The final edition changes sponsor text on four pages. The measured projection uses these visually checked sponsor fields from the final edition.

| PDF page | Sub ID | Sponsor wording to use |
| ---: | --- | --- |
| 46 | `HO CC1034` | Speaker, Brooks-Powers, Queens Delegation (printed `QUEENS DEL.`) |
| 52 | `P CC0992` | Speaker, Thomas-Henry, Queens Delegation |
| 55 | `PV CC0985` | Speaker, Ung, Queens Delegation |
| 55 | `PV CC1008` | Speaker, Williams, Queens Delegation |
| 56 | `PV CC1010` | Speaker, Williams, Won, Queens Delegation |
| 56 | `PV CC1110` | Speaker, Manhattan Delegation. The final page shows the sponsor without the trailing zero in the V4 extraction. |

## Coverage, fiscal years, and exact records

The workbook, the checked Part I table, and the published PDF agree on the project and budget-line keys. The table below counts project records rather than yearly amounts. Four projects have zero in FY2027 and funding in FY2028. Two others carry amounts in both years.

| Published borough | Part I records | FY2027 adopted additions | Checked example in the final PDF |
| --- | ---: | ---: | --- |
| Manhattan (`M`) | 311 | $207,527,000 | `E CC0002`, Battery Park City school playground, $1,000,000, p. 4 |
| Bronx (`X`) | 199 | $161,461,000 | `HW CC1227`, Fordham Road renovation and street medians, $1,000,000, p. 48 |
| Brooklyn (`K`) | 285 | $178,307,000 | `LB CC0719`, McKinley Park Library, $1,000,000, p. 48 |
| Queens (`Q`) | 325 | $238,251,000 | `HW CC1187`, Steinway Street pedestrian improvements, $400,000, p. 48 |
| Staten Island (`R`) | 92 | $67,964,000 | `HW CC0893`, Richmond Terrace street improvements, $500,000, p. 48 |
| Unconfirmed code `A` | 1 | $178,000 | `PW CC1276`, Promesa/Loisaida technical adjustment, p. 60 |
| **Total** | **1,213** | **$853,688,000** | Printed Part I total on p. 60 |

- **Search scope.** All-NYC search covers every row. Borough filters use the published code. The workbook and Part I contain no `C` rows for FY2027. Some titles explicitly describe systemwide work, including `HN CC1133` for CUNY community colleges on PDF page 44. Retain that wording and its printed borough. Keep code `A` searchable citywide with geography unconfirmed. Facility pins require a separately verified location. [BetaNYC’s capital codes and caveats](https://github.com/BetaNYC/New-York-City-Budget/blob/main/data/capital/README.md)
- **Amount scope.** Label the figures as Council adopted additions for the stated fiscal year. Part I ties to the printed $853,688,000 FY2027 addition and contains a separate $44,000,000 for FY2028. The official summary lists prior-budget rescindments of $23,317,000 and a FY2027 net change of $830,371,000. The initial project totals should use Part I additions. [Official summary, PDF page 61](https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/07/Supporting-Detail-for-FY2027-Changes-To-the-Executive-Capital-Budget-Pursuant-to-Section-254.FINAL-07.07.26.pdf#page=61)
- **Repeated entries.** Each of the FY2027 Part I Sub IDs is unique. Part II has 178 records. It repeats 148 Part I Sub ID and budget-line pairs with the same FY2027 dollars and includes 30 appendix-only records. Count Part I once. There are also 43 repeated title groups within Part I. For example, “Highlawn Library Upgrade” appears as `LB CC0766` and `LB CC1076` on the same `LB D104` line, with $500,000 on each and different sponsor fields. Offer both designations. [Official Highlawn rows, PDF page 48](https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/07/Supporting-Detail-for-FY2027-Changes-To-the-Executive-Capital-Budget-Pursuant-to-Section-254.FINAL-07.07.26.pdf#page=48)
- **Exact record identity.** `(report fiscal year, part, full printed Sub ID, budget line)` is unique for the FY2027 candidate. An example URL-fragment payload is `2027-i-lb-cc0719-lb-d104`. Keep the printed Sub ID in the record and retain the PDF page and row locator in provenance. Check collisions before adding a year. In the checked FY2022 book, `E CN884` appears twice in Part I on `E D001` for different projects, even with the same $500,000 amount. Resolve any future collision with an explicit record discriminator and preserve already shared keys. [BetaNYC’s identifier caveats](https://github.com/BetaNYC/New-York-City-Budget/blob/main/data/capital/README.md)

## Candidate download

| Projection | Records | Compact JSON | Gzip level 9 |
| --- | ---: | ---: | ---: |
| Part I projects with a positive FY2027 amount | 1,209 | 263,166 bytes | 33,339 bytes |
| **All FY2027 Part I projects, with separate FY2027 and FY2028 amounts** | **1,213** | **264,017 bytes** | **33,467 bytes** |

The projection reads `pdf_capital_sd` for `fiscal_year=2027 AND part='I'`, ordered by `pdf_page, row_in_page`. It stores the public key, Sub ID, budget line, published borough, agency, title, sponsor, `[FY27, FY28]` amounts, and PDF page in that order. It uses the six reviewed sponsor values above and includes the verified address and coordinates only for McKinley Park Library. The wrapper includes schema `1`, report year `2027`, the final PDF URL and hash, the checked release tag, and the records. Fields use whitespace-normalized compact UTF-8 JSON. Gzip level 9 with timestamp zero and zlib 1.2.12 round-tripped the complete candidate. The measured candidate gzip SHA-256 is `b10bfaa3ef517032adffe63dbd0f7d2c3a89121d3c707c7571fc8ae1a5fcd50c`. App code, reusable map/address assets, and any browser search index are outside this measurement.

For B40.2, serve one dated, fixed catalog from Firebase Hosting on Spark. Run lookup and filtering in the browser. Keep typed locations and questions in the browser, and put only the public funding record key in exact share links. This audit generated no production asset.
