# B43.1 City contract awards audit

Audited December 28, 2026. The NYC Department of Citywide Administrative Services (DCAS) publishes City Record Online as NYC Open Data dataset `dg92-zbpx`. The metadata lists a daily update cadence, a **Public Domain** designation (`PUBLIC_DOMAIN`), and a data update timestamp of **2026-12-28 13:46:16 UTC**. The unauthenticated export returned **3,275 `Award` and 464 `Intent to Award` notices** in the January 1–December 28, 2026 publication window. Independent grouped counts matched all 3,739 rows. The same window had 879 solicitation and 14 vendor-list notices under Procurement. Across all dates the portal returned 54,284 `Award` and 6,671 `Intent to Award` rows, with records back to January 2003. The recommended starting file covers the 2026 window and carries the capture date. [DCAS City Record datasets](https://www.nyc.gov/site/dcas/reports/city-record-data-sets.page) · [Source metadata](https://data.cityofnewyork.us/api/views/dg92-zbpx.json) · [BetaNYC City Record tool](https://github.com/BetaNYC/nyc-record-mcp)

## Reuse and field limits

Keep the publisher, dataset ID, source update, capture period, and transformations in provenance under NYC Open Data’s terms. Redistribute the factual fields needed for search and citations. Link to the source for notice text and documents. Keep vendor mailing addresses, procurement contact details, and attached documents out of the lookup asset. The City Record website identifies its print edition as the official publication. A dated notice describes what the City published on that date. Contract registration and payments require their own records. [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje) · [Republishing policy](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) · [City Record publication notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260402009)

All 3,275 rows labeled `Award` have a vendor, amount, and PIN. Six amount fields are explicitly zero and 52 include cents. Keep zero, cents, and missing amounts distinct. The audited zero for the Alley Pond Environmental Center is a concession/license notice, so label the value as the amount field in the notice. All 464 intent rows omit both structured vendor and amount, and 67 also omit PIN. The correction for lab systems `81626Y0784`, for example, names a proposed vendor in the notice text. Show the intent label and link to the notice. Store a proposed vendor only if it is separately verified and marked as proposed. [Alley Pond notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260511017) · [Lab systems correction](https://a856-cityrecord.nyc.gov/RequestDetail/20260128008)

## Queens fixtures and notice identity

- **Older award, QG-724M.** The October 3, 2025 solicitation `20250926032` uses PIN `84625B0151` and a 10:30 a.m. October 28 submission deadline. The April 8, 2026 award `20260402009` uses `84625B0151001`. Both name the same Parks project. The Open Data award row, City Record Online, and the printed April 8 issue agree on **$3,430,000 to Dragonetti Brothers Landscaping Nursery & Florist**. The vendor’s mailing address is in Brooklyn, while the project is in Queens. Use the full award PIN and the unique notice ID. Retain the earlier solicitation as a related source even though it predates the award window. [Solicitation](https://a856-cityrecord.nyc.gov/RequestDetail/20250926032) · [Award notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260402009) · [April 8 print edition, PDF page 9](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-04-08-26.pdf#page=9)
- **Newer solicitation, QG-326M.** City Record `20261201015` identifies bid `84627B0037` and the Queens work area. Its published deadline is **December 29, 2026 at 10:30 a.m. Eastern**, with a separate **11:30 a.m. opening**. The December 7 print edition agrees, and PASSPort RFx `39202` confirms the December 29 opening at 11:30 a.m. A feed search for the PIN prefix or exact project code returned only the solicitation as of December 28. An award lookup should say that the snapshot has no matching award notice and offer the existing B39 result and official listing. [City Record solicitation](https://a856-cityrecord.nyc.gov/RequestDetail/20261201015) · [December 7 print edition, PDF page 16](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-12-07-26.pdf#page=16) · [PASSPort RFx](https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/39202)

The 11-digit `request_id` is unique for all 3,739 rows. Preserve PINs as text for search. Eighty-six exact agency-and-PIN pairs repeat across award and intent rows, including 12 repeated among awards alone. Ten PINs repeat across agency labels. Attach a direct handoff using the published agency and project evidence. Treat a bare PIN or a numeric suffix match as a search cue until the notices confirm the connection.

- **Multiple awards.** The `82725B0006` Sanitation snow piling and hauling solicitation has ten matching award notices in the full feed, six published within the 2026 window and four in December 2025. The January 12 City Record lists **$2,882,082** for Tri-State Site Materials Corp on `82725B0006004` and **$614,801** for Bestway Carting on `82725B0006003`. Both describe non-exclusive requirements contracts. Keep award notices separately cited and label the snapshot’s time window on grouped results. [Solicitation extension](https://a856-cityrecord.nyc.gov/RequestDetail/20250610025) · [Tri-State award](https://a856-cityrecord.nyc.gov/RequestDetail/20260106008) · [Bestway award](https://a856-cityrecord.nyc.gov/RequestDetail/20260106009)
  - **Release verification.** All six notices in the 2026 window name the same Sanitation work and use distinct suffixes under `82725B0006`. The released lookup links all six to the solicitation and shows each award amount separately. Adding the four remaining verified links brought the released asset to **163,116 B gzipped**. [Riccelli](https://a856-cityrecord.nyc.gov/RequestDetail/20251230006) · [Jet Hauling](https://a856-cityrecord.nyc.gov/RequestDetail/20260108007) · [Dragonetti](https://a856-cityrecord.nyc.gov/RequestDetail/20260108008) · [Perciballi](https://a856-cityrecord.nyc.gov/RequestDetail/20260121012) · [Release provenance](../public/city-awards/PROVENANCE.json)
- **Corrections and cancellations.** Four intent titles start with `Correction`. The City Record confirms the lab systems notice `20260128008` is a corrected intent. The original did not appear under that exact PIN in the export; keep the correction visible without inferring which field changed. For software purchase `901I2ANALYSTNTBK27`, the May 20 notice `20260513005` and the June 1 cancellation `20260522025` both carry the source type `Award`, vendor, and **$61,491.52**. The later title and description explicitly cancel the purchase, even as the website banner still says “Solicitation Awarded.” Preserve both notices, label the cancellation, and omit it from confirmed award results. All such labels describe the published notice; newer changes may need checking at the source. [Corrected intent](https://a856-cityrecord.nyc.gov/RequestDetail/20260128008) · [May notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260513005) · [June cancellation](https://a856-cityrecord.nyc.gov/RequestDetail/20260522025)

## Five-borough coverage

The 2026 snapshot covers 53 issuing agency labels across awards and intents. All 3,739 rows leave the structured street, city, and ZIP fields blank. Borough or citywide terms appear in 402 distinct award titles. Use those titles to identify candidates for review. The list below was checked against the official notice titles and amounts. Tag only the stated work area and keep rows with unknown locations in all-NYC search. The audit file tags these seven reviewed notices only, so borough filters in the initial build need additional work-area review before they can claim broader coverage.

| Work area | Verified notice | Published award amount |
| --- | --- | ---: |
| Bronx | [Reconstruction of existing sewers](https://a856-cityrecord.nyc.gov/RequestDetail/20260114011) | $5,096,110 |
| Brooklyn | [Umma Park reconstruction](https://a856-cityrecord.nyc.gov/RequestDetail/20260309005) | $1,707,401 |
| Manhattan | [Carl Schurz Park pathway reconstruction](https://a856-cityrecord.nyc.gov/RequestDetail/20260206021) | $408,750 |
| Queens | [QG-724M park tree planting](https://a856-cityrecord.nyc.gov/RequestDetail/20260402009) | $3,430,000 |
| Staten Island | [Freshkills South Park turf fields and landscape work](https://a856-cityrecord.nyc.gov/RequestDetail/20260513007) | $19,428,098 |
| Brooklyn and Staten Island | [Emerald ash borer tree removal](https://a856-cityrecord.nyc.gov/RequestDetail/20260302007) | $4,952,058 |
| Citywide | [Small-project construction management renewal](https://a856-cityrecord.nyc.gov/RequestDetail/20260101001) | $3,000,000 |

## Measured download

The initial build should use the calendar-year window. It contains QG-724M and the reviewed edge cases. The six-month window starts after those award fixtures. Both measurements use factual fields only, plus the reviewed work areas and verified handoffs where applicable. This is the on-demand citywide file size, excluding app code and the existing B39 solicitation catalog.

| Publication window through December 28, 2026 | Award labels | Intent labels | Compact JSON | Gzip |
| --- | ---: | ---: | ---: | ---: |
| June 29–December 28 | 1,521 | 180 | 392,502 B | 78,559 B |
| **January 1–December 28** | **3,275** | **464** | **844,790 B** | **163,094 B** |

The complete January–December raw capture was **5,067,865 B**. The gzip round trip passed, including the cents, explicit zero, cancellation, and null checks. B43.2 uses the January–December result as its local app snapshot. [Snapshot provenance](../public/city-awards/PROVENANCE.json)

### Reproduce the measurement

1. Query `/resource/dg92-zbpx.json` with `$where=section_name='Procurement' AND start_date >= '2026-01-01T00:00:00' AND start_date < '2026-12-29T00:00:00' AND type_of_notice_description in ('Award','Intent to Award')`, `$order=request_id,:id`, and `$limit=10000`. Repeat with the grouped notice type count. Apply `start_date >= '2026-06-29'` locally for the shorter window. [JSON endpoint](https://data.cityofnewyork.us/resource/dg92-zbpx.json)
2. Normalize HTML entities, whitespace, and control characters in factual fields. Store arrays in the source order with notice ID, publication day, type (`0` award, `1` intent), PIN, title, agency, category, selection method, vendor, integer cents, notice label (`0` correction, `1` cancellation), and reviewed work areas. Use null for unavailable values. The envelope contains `schema`, `dataset`, `updatedAt`, `from`, `through`, `rows`, and `related`. Related entries store the old notice ID, new notice ID, and relationship from the verified examples above.
3. Encode compact UTF-8 JSON, then gzip at level 9 with timestamp zero. The audit used zlib 1.2.12. The hosting build will use a single versioned file with browser matching and caching, so questions, addresses, and record selection stay on device.

| Artifact | SHA-256 |
| --- | --- |
| Complete 2026 input JSON | `0184c2e8cbbca5eb3b49413fc6678ad9515597756eb9608b3d8421ae0b07ad5b` |
| Six-month compact JSON | `65fbf19d8a92d1797acf125a52142e37e546bfed2e66a2d72ebf97cc2139c0eb` |
| Six-month gzip | `8881e07e1b91a00decdd0c72a0326b9f9f24a47078d13ac58523787f4419ee27` |
| 2026 compact JSON | `bf82433c21468ba61ad5c7422e5fdefce84f30ecf64fa545f6fd77dc8fad8f98` |
| 2026 gzip | `463aadcd56dcf50ad4afa552b46c83bc996f7dcd161b06e1efd320504d5ba772` |
