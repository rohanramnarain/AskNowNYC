# B41.1 Capital commitment plan audit

Audited December 28, 2026. The citywide comparison uses the **May 12, 2026 Executive** and **September 28, 2026 Adopted** release dates in OMB's Open Data export. Both publications are labeled FY2027. The dates identify the releases, while the first-year and horizon fields identify the fiscal years shown. [OMB Capital Commitment Plan data](https://data.cityofnewyork.us/d/2cmn-uidm) · [May OMB book](https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26c.pdf) · [September OMB book](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26c.pdf)

## Release checks and reuse

| Release | Covered fiscal years | Rows | Budget lines | City | Non-City | All funds |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-05-12 Executive | 2026–2030 | 1,702 | 1,597 | $112,399,782,000 | $4,741,045,000 | $117,140,827,000 |
| 2026-09-28 Adopted | 2027–2030 | 1,662 | 1,567 | $94,779,124,000 | $4,467,350,000 | $99,246,474,000 |

Complete export counts matched a separate grouped query. The all-funds and City totals match the Comptroller's published totals at their displayed precision. Use FY2027–FY2030 for changes between releases. The May-only FY2026 figure remains available as context. OMB amounts are in thousands and the candidate stores signed whole dollars. [May Comptroller analysis](https://comptroller.nyc.gov/reports/comments-on-new-york-citys-executive-budget-for-fiscal-year-2027-and-financial-plan-for-fiscal-years-2026-2030/) · [September Comptroller analysis](https://comptroller.nyc.gov/newsroom/newsletter/new-york-by-the-numbers-monthly-economic-and-fiscal-outlook-no-118-oct-2026/)

After normalizing spaces and hyphens in budget lines, each `(pub_date, budget line, funding type)` is unique. There are 1,580 keys in both releases, 122 May-only keys and 82 September-only keys. Keep a missing series distinct from an explicit zero. Keep negative amounts as published. The separate City and Non-City group counts were 1,579 and 123 in May, and 1,545 and 117 in September. [OMB source metadata](https://data.cityofnewyork.us/api/views/2cmn-uidm.json)

The OMB and DCP dataset metadata listed no separate license or publisher-specific supplement. Include publisher, dataset IDs, edition and capture dates, and the transformations in the app's provenance under NYC Open Data's terms. Link to the City PDFs as citations. The BetaNYC MIT notice covers its own code and derived data. Its notice reserves rights in the underlying City source documents to their publishers. The candidate was measured from the City exports, with BetaNYC's tables used for cross-checks. [NYC Open Data public policies](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) · [NYC.gov terms](https://www.nyc.gov/main/terms-of-use) · [BetaNYC license at audited revision](https://github.com/BetaNYC/New-York-City-Budget/blob/4b5d60ba9eca7189fda9fdb992c33318127e2451/LICENSE)

## P D018 release comparison

`P D018` is a Manhattan Parks budget line covering multiple projects. The same City figures appear in OMB's CSV-equivalent export, the printed commitment-plan columns in Volume 3, and BetaNYC's derived table. The detailed OMB headings omit interfund agreements from commitment totals. The May book reports $35,722,000 for FY2026, outside the September release window. No Non-City amounts are listed for this line in either edition. [May Volume 3, PDF page 20](https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26c.pdf#page=20) · [September Volume 3, PDF page 18](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26c.pdf#page=18) · [BetaNYC comparison table](https://github.com/BetaNYC/New-York-City-Budget/blob/4b5d60ba9eca7189fda9fdb992c33318127e2451/data/capital/omb_commitment_plan_council_lines.csv)

| Fiscal year | May City plan | September City plan | Change |
| --- | ---: | ---: | ---: |
| FY2027 | $907,000 | $12,988,000 | +$12,081,000 |
| FY2028 | $11,140,000 | $3,135,000 | −$8,005,000 |
| FY2029 | $83,865,000 | $6,779,000 | −$77,086,000 |
| FY2030 | $51,690,000 | $162,476,000 | +$110,786,000 |
| **Shared window** | **$147,602,000** | **$185,378,000** | **+$37,776,000** |

The largest planned year changed from FY2029 to FY2030, and the total over those four years also increased. The books establish a budget-line comparison. The line includes 248 project IDs in the separate Planning extract, so a change to the line does not establish a delay or change in funding for a particular park. [DCP commitment records](https://data.cityofnewyork.us/d/djxg-kcfi)

## McKinley Park Library handoff

- **Council designation.** B40's record for **6802 Fort Hamilton Pkwy** identifies `LB CC0719` on `LB D104`, with **$1 million adopted for FY2027**. BPL's branch listing establishes the site, and the existing AddressPoint pin is `[-74.0118, 40.62913]`. Carry that record, link, and pin into the handoff. [AskNowNYC record](https://asknownyc.web.app/#question-capital-funding-v1=2027-i-lb-cc0719-lb-d104) · [Council budget, PDF page 48](https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/07/Supporting-Detail-for-FY2027-Changes-To-the-Executive-Capital-Budget-Pursuant-to-Section-254.FINAL-07.07.26.pdf#page=48) · [Brooklyn Public Library](https://www.bklynlibrary.org/locations/mckinley-park)
- **September project detail.** OMB's named **McKinley Park Library Comprehensive Overhaul**, agency `038` and project `LBM27MPOH`, lists **$1 million in City construction commitments planned for June 2027** under `LB D104`, activity `CONS 002`. The same OMB project also has a **separate** `CONS 001` entry under `LB K001` for $1 million in June 2027. The Council Sub ID is absent from OMB, so show the named OMB project and Council designation with their own citations and avoid treating either planned entry as a trace of the Council dollars. Keep May's project-specific timing unverified. [September LB D104 entry, PDF page 477](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=477) · [September LB K001 entry, PDF page 480](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=480) · [BetaNYC's identifier notes](https://github.com/BetaNYC/New-York-City-Budget/blob/main/data/capital/README.md#how-to-read-it)
- **Line comparison.** `LB D104` covers multiple Brooklyn branches. The full City plan on that line went from **$15,742,000 to $26,341,000 in FY2027**. FY2028–FY2030 were **$10,336,000 / $15,435,000 / $19,927,000** in May and **$5,869,000 / $19,759,000 / $21,935,000** in September. Label these as line totals. [May OMB data for LB D104](https://data.cityofnewyork.us/resource/2cmn-uidm.json?pub_date=20260512&budline=LBD104) · [September Volume 2, PDF page 476](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=476)
- **Planning data cross-check.** The August 24 DCP capture reports row version `fisa_2026`, even though the public catalog description says `26exec`. It includes `038LBM27MPOH` with one $1 million June 2027 construction row on `LB K001`. It lists a different **McKinley Park Meeting Room** project (`038LBC20MPMR`) under `LB D104`, with $0 in its snapshot. The Planning capture is a separate edition and lacks the September `LB D104` overhaul entry. Its `LB D104` project rows also sum to $18,005,000 for FY2027, distinct from both OMB releases. Keep the DCP results labeled by their published row version and the library's marker tied to B40's verified address. [DCP overhaul record](https://data.cityofnewyork.us/resource/djxg-kcfi.json?maprojid=038LBM27MPOH) · [DCP meeting room record](https://data.cityofnewyork.us/resource/djxg-kcfi.json?maprojid=038LBC20MPMR)

## Coverage and measured candidate

The source descriptions identify comparable Parks budget lines in each borough. These FY2027 City values came from both complete OMB release exports and agreed with BetaNYC's derived table. The citywide tree planting line `P D822` also occurs in both releases. OMB has no borough field for every row. Use verified geography when available and retain citywide or unknown records in the unfiltered search.

| Borough | Example | May FY2027 | September FY2027 | DCP projects with published points in borough |
| --- | --- | ---: | ---: | ---: |
| Manhattan | `P D018` | $907,000 | $12,988,000 | 771 |
| Bronx | `P D021` | $0 | $10,925,000 | 493 |
| Brooklyn | `P D017` | $1,000,000 | $9,825,000 | 678 |
| Queens | `P D019` | $2,383,000 | $21,092,000 | 687 |
| Staten Island | `P D020` | $0 | $6,197,000 | 203 |

The DCP point layer had 2,776 project features. Of these, 2,741 matched at least one borough using AskNowNYC's existing November 2 boundaries. The candidate retained 3,510 points after rounding and deduplication. Fifty-two projects had points in more than one borough, so the table counts can overlap. Thirty-five features had no matched point. DCP sometimes uses approximate geometry. Use the agency's location confidence and independently verify any precise street-address match. The measurement uses the point layer and leaves line and polygon geometry for later. [DCP project points](https://data.cityofnewyork.us/d/h2ic-zdws) · [Project directory](https://data.cityofnewyork.us/d/fi59-268w)

A build-time projection was measured on disk, round-tripped through gzip, and kept outside public hosting. It uses compact UTF-8 JSON, gzip level 9, timestamp zero, and zlib 1.2.12.

| Candidate asset | Coverage | Uncompressed | Gzipped |
| --- | --- | ---: | ---: |
| Two OMB releases and reviewed McKinley detail | 1,784 budget-line/funding keys | 178,191 B | 42,853 B |
| Project and location directory | 12,929 DCP projects and 3,510 points | 1,145,968 B | 311,041 B |
| Optional DCP amounts | 30,653 project/line/fiscal-year groups from 41,277 source records | 1,171,079 B | 190,803 B |
| **Both lookup assets** | OMB comparison plus project and location directory | **1,324,159 B** | **353,894 B** |

The optional single-version DCP amount file brings all three files to **544,697 B gzipped**. For B41.2, use the two lookup assets and show a narrow project-specific amount only where reviewed OMB evidence supports it. This keeps the general cross-release comparison anchored to OMB and leaves the CPDB totals as separate evidence. Keep shared address and basemap downloads outside these measurements.

## Reproduce the audit

Use `/resource/2cmn-uidm.json` on NYC Open Data with `$where=pub_date=20260512` or `pub_date=20260928`, `$order=budline,projtype,funding,:id`, and `$limit=5000`. Query `fi59-268w` for `ccpversion,maprojid,projectid,description,magencyname` and `h2ic-zdws` for `ccpversion,maprojid,projectid,the_geom`, both ordered by `maprojid`. Query `djxg-kcfi` for `ccpversion,maprojid,projectid,budgetline,projecttype,plancommdate,totalcityplannedcommit,totalnoncityplannedcommit,totalplannedcommit` ordered by `maprojid,budgetline,plancommdate,commitmentcode,:id`. Use limits 30,000 for projects and points and 65,000 for commitments, then verify counts using separate `count(*)` queries. Both input releases remained available directly from the API.

- **OMB projection.** Sort normalized budget-line IDs and funding categories. For each key, keep the latest available title, project type, and the two integer-dollar arrays. Retain a null for any missing release row and the exact year horizon for each release. Record the two reviewed named September McKinley construction rows with distinct budget lines and PDF pages.
- **DCP projection.** Keep FMS ID, description, managing agency acronym, sorted distinct normalized budget lines, and sorted distinct point coordinates with their matched boroughs. Assign boroughs before rounding to five decimals. For the optional amount projection, aggregate signed City and Non-City dollars separately by FMS ID, normalized budget line, and fiscal year starting July 1.
- **Evidence limits.** The City PDF host returned HTTP 403 in the direct download environment for the detailed volumes. This audit used the indexed official PDF text to check the printed May and September `P D018` figures, the September library line, and its named project rows. It did not establish a May project-specific McKinley schedule. Use the official publication and Open Data destinations together where appropriate.

| Captured input | Bytes | SHA-256 |
| --- | ---: | --- |
| May OMB JSON | 495,357 | `3946ba0873dab15b0c2ebbb981165114676f1c5855c6787fc41016bce18086e9` |
| September OMB JSON | 456,638 | `33b793d80c25e3c2ccba98a5d63b957e4ecd7f0e26f5701728174bf5a12784a6` |
| DCP project projection | 2,371,197 | `e438fc18ea8cb25810423bc15d0c6a939e08b384124ee144ac005fa4dcc4cd03` |
| DCP points projection | 489,582 | `1e17a1a6a40d3b57f01a8e77924781519b96a3ee09fa0e8cf75c6e55ac0cd6a6` |
| DCP commitments projection | 11,167,011 | `dc1507877890a3822aafd52cd711cbe12adb99037f3182337e1229fd9ffec4fb` |

## B41.3 source recheck, December 28, 2026

Direct downloads of the Council adoption report and both OMB volumes for each release returned HTTP 200. The printed May and September Volume 3 tables confirm the four common fiscal years for `P D018`. Public Open Data queries for `P D017` through `P D021` returned both editions and matched the five browser fixtures for FY2027 City funds.

| Source and release | McKinley Park Library evidence |
| --- | --- |
| Council FY2027 adopted additions, PDF page 48 | $1,000,000 adopted, Council Sub ID `LB CC0719`, budget line `LB D104` |
| [May OMB Volume 2, PDF page 508](https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26b.pdf#page=508) | FMS project `038LBM27MPOH`, `LB K001`, construction activity `CONS 001`, $1,000,000 City commitment planned in June 2027 |
| [September OMB Volume 2, PDF page 480](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=480) | The same `LB K001` activity has the same amount and month |
| [September OMB Volume 2, PDF page 477](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=477) | The same FMS project also lists `LB D104` construction activity `CONS 002`, $1,000,000 City commitment planned in June 2027 |

The `LB D104` FY2027 totals cover the entire line and are cited separately. They were $15.742 million in May and $26.341 million in September. The cited publications supply no direct link between the Council Sub ID and the FMS project ID. The refreshed OMB asset stores three project rows with edition, budget line, month, amount, PDF page and activity code. It is 42,874 B gzipped. The two B41 assets total 353,915 B gzipped. [May budget line, PDF page 504](https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26b.pdf#page=504) · [September budget line, PDF page 476](https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf#page=476)
