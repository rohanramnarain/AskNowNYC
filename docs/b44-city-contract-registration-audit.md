# B44.1 City contract registration audit

Audited December 29, 2026, New York time. The Office of the NYC Comptroller publishes registered and pending contract records through Checkbook NYC. BetaNYC’s December 28 data release identifies the Comptroller’s bulk feed as its source and documents how it classifies, normalizes, and marks repeat rows. I verified the released files against the manifest, queried the registration records by FMS ID through the official API, and matched them to the City Record’s published procurement notices. [Checkbook NYC data feeds](https://www.checkbooknyc.com/data-feeds) · [BetaNYC release](https://github.com/BetaNYC/nyc-checkbook-mcp/releases/tag/data-2026-12-28) · [BetaNYC provenance](https://github.com/BetaNYC/nyc-checkbook-mcp/blob/main/DATA-SOURCES.json)

## QG-724M is registered

Checkbook records `CT184620268805367` as a Parks and Recreation prime contract for **QG-724M Queens Park Tree Planting FY24**, registered **April 1, 2026**. The original and current prime-contract amounts both read **$3,430,000.00** at version 1. The API and the dated bulk copy agree on the full award PIN `84625B0151001`, FMS ID, agency, vendor, project reference, registration date, amount, and version. The City Record published its $3,430,000 award to Dragonetti Brothers Landscaping Nursery & Florist on **April 8, 2026**. Preserve the registration date and award publication date as separate fields. [Official award notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260402009) · [Printed City Record, page 9](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-04-08-26.pdf#page=9) · [Checkbook contract API reference](https://github.com/NYCComptroller/Checkbook/blob/master/source/web/modules/custom/checkbook_api/src/HTMLDocumenation/contracts.html)

- **Separate the prime and subcontract rows.** The exact FMS API request returns two rows. The prime row has a blank-marker subcontract reference and the $3.43 million amount. The East End Solutions row carries the same FMS ID and version, subcontract reference `001`, and zero in its prime-amount fields. Use the prime row for the registered amount. BetaNYC’s `kind` column separates the two records. [BetaNYC bulk transform](https://github.com/BetaNYC/nyc-checkbook-mcp/blob/main/scripts/local-data/tables.mjs)
- **Keep the newer bid separate.** The December 28 registered and pending files returned no record matching PIN prefix `84627B0037` in either PIN field or project `QG-326M` in the purpose. The City Record identifies it as a different Queens solicitation. The application can describe the absence within these files and link to the solicitation and PASSPort. [Newer City Record solicitation](https://a856-cityrecord.nyc.gov/RequestDetail/20261201015) · [PASSPort RFx 39202](https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/39202)
- **Keep the 375 Pearl St regression.** The all-years copy includes FMS ID `CT185620185401561`, registered April 20, 2018, with the known version 12 amount of $24,139,703.40. The 2026 release window leaves this record to the existing lease pilot. [B32 evidence](../evaluation/b32/375-pearl-audit.md)

## Citywide agency and work-location coverage

The all-years registered artifact contains **5,943,771 rows**. Most are delivery orders. For an initial registration lookup, limit the browser data to prime expense contracts classified as `kind = 'contract'` and exclude rows labeled `is_repeat`. The January 1–December 28 selection has **11,007 distinct FMS IDs from 63 agency codes**, with reported registration dates from January 2 to December 24. The separate pending release contains 510 rows across all record kinds, including 384 contract rows covering 369 IDs. Its latest reported receipt date is December 24. Current release scope is the main City contracts domain. BetaNYC documents NYCHA and NYCEDC as separate tables. [BetaNYC release manifest](https://github.com/BetaNYC/nyc-checkbook-mcp/releases/download/data-2026-12-28/manifest.json) · [Domain and scope notes](https://github.com/BetaNYC/nyc-checkbook-mcp#contracts)

The six matches below passed a live Checkbook lookup by exact FMS ID and a City Record export lookup by notice ID. The notices establish the listed work locations. Match the full PIN, agency, vendor, and work description before assigning a borough. Vendor mailing locations are excluded. General lookup can include contracts with unverified work locations.

| Verified work area | City Record project | FMS ID | Registration | Checkbook current amount |
| --- | --- | --- | --- | ---: |
| Bronx | [EC-SEX26 sewer reconstruction](https://a856-cityrecord.nyc.gov/RequestDetail/20260114011) | `CT185020268804374` | Jan 13, 2026 | $5,096,109.55 |
| Manhattan | [Carl Schurz Park pathways](https://a856-cityrecord.nyc.gov/RequestDetail/20260206021) | `CT184620268804974` | Feb 5, 2026 | $408,750.00 |
| Brooklyn and Staten Island | [Emerald ash borer tree removal](https://a856-cityrecord.nyc.gov/RequestDetail/20260302007) | `CT184620268804938` | Feb 27, 2026 | $4,952,058.00 |
| Brooklyn | [Umma Park reconstruction](https://a856-cityrecord.nyc.gov/RequestDetail/20260309005) | `CT184620268803841` | Mar 6, 2026 | $1,707,401.00 |
| Queens | [QG-724M Queens park tree planting](https://a856-cityrecord.nyc.gov/RequestDetail/20260402009) | `CT184620268805367` | Apr 1, 2026 | $3,430,000.00 |
| Staten Island | [Freshkills South Park fields](https://a856-cityrecord.nyc.gov/RequestDetail/20260513007) | `CT184620268806507` | May 12, 2026 | $19,428,097.65 |

The Bronx and Staten Island City Record amounts are whole-dollar values, respectively $5,096,110 and $19,428,098. Keep the exact Checkbook cents and independent source labels. The calendar selection has **107 PINs shared by multiple distinct FMS IDs**. For example, `84125B0011004` is shared by `CT184120268805017` and `CT184120268805018`. Ask the reader to choose if the source evidence cannot resolve a PIN match. The source shows a later version for 5,530 contracts in the selection, and 244 current amounts differ from the original. Preserve the source version and keep the payment ledger separate from the registration lookup.

## Download and reuse

The current BetaNYC city contracts artifact is **51,341,529 B** in Parquet. Its SHA-256 verified as `3fda6fcab2776d0c65bcae83391ab58dfb5537706ea664f5a616ac3db851a113`. The carried-forward pending artifact is **40,884 B** in Parquet and verified as `d9bcd7523a139c6fc2adfa191391a9455859e31829f9a893f2659a591fcfd2d7`. The snapshot candidates below contain the selected prime-registration rows, agency labels, and reviewed City Record links. They exclude pending and payment data. [Registered artifact](https://github.com/BetaNYC/nyc-checkbook-mcp/releases/download/data-2026-12-28/contracts-2026-12-28-3fda6fca.parquet) · [Pending artifact](https://github.com/BetaNYC/nyc-checkbook-mcp/releases/download/data-2026-12-27/contracts-pending-2026-12-26-d9bcd752.parquet)

| Registration filter through December 28, 2026 | Contracts | Agency codes | Reviewed notice joins | Compact JSON | Gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| **January 1 onward** | **11,007** | **63** | **6** | **1,806,993 B** | **401,090 B** |
| July 1 onward | 5,357 | 54 | 0 | 868,177 B | 195,459 B |

Use the **January–December** window for the first build. At about **401 kB** compressed, it includes QG-724M and the five-borough fixtures. The smaller July–December candidate leaves out all six reviewed records. Build from an attributed, timestamped snapshot so the browser can make one fixed same-origin request and filter on device.

BetaNYC’s source manifest lists **no separate data license stated by the publisher**. The Comptroller’s disclaimer requires written permission for commercial use and disclaims accuracy and currency guarantees. The NYC Open Data entry `mxwn-eh3b` is a link to Checkbook’s feeds and supplies no additional license in its metadata. For the prototype, keep the projection to factual fields, credit **Checkbook NYC, Office of the New York City Comptroller**, credit BetaNYC’s conversion when used, retain the capture date and transformation notes, and link back for verification. [Comptroller disclaimer](https://comptroller.nyc.gov/disclaimer/) · [NYC Open Data catalog metadata](https://data.cityofnewyork.us/api/views/mxwn-eh3b.json) · [BetaNYC source and terms manifest](https://github.com/BetaNYC/nyc-checkbook-mcp/blob/main/DATA-SOURCES.json)

## Reproduce the audit

1. Read the release manifest’s `tables.contracts` and `tables.contracts-pending` entries, including the carried-forward pending asset. Match the file digests and row counts before filtering. Query the official `/api` with `type_of_data=Contracts`, `status=registered`, `category=expense`, and `contract_id=CT184620268805367` or another FMS ID above. Request `prime_contract_*` fields, `prime_vendor`, `prime_contracting_agency`, and `sub_vendor` and `sub_contract_reference_id` to identify the prime row. A first request by PIN returned HTTP 200 with an empty body. The successful requests by FMS ID returned structured records. Treat an empty response as unavailable. [API reference](https://github.com/NYCComptroller/Checkbook/blob/master/source/web/modules/custom/checkbook_api/src/HTMLDocumenation/contracts.html)
2. Filter the registered Parquet with `kind = 'contract'`, `NOT is_repeat`, and inclusive `registration_date` bounds. Sort by FMS ID and version. Encode rows as FMS ID, PIN, agency code, vendor, purpose, registration date, version, original cents, current cents, start date, and end date. Retain leading zeros in codes, trim whitespace, and retain nulls. Put agency names in a separate lookup table. Add the six verified City Record notice IDs, FMS IDs, and borough lists where the FMS ID is in the date window. Encode compact UTF-8 JSON with sorted object keys and gzip at level 9 with timestamp zero.

| Checked artifact | SHA-256 |
| --- | --- |
| QG-724M exact-FMS API response | `b01f661d2b5e6bb9da79dc073ba4885d088a9a3cf13863a2ccb888f60934d215` |
| City Record fixture response | `42425154acc8ac5494a354d418f55a1214341ccf674af231f304fd805450fb15` |
| January–December candidate JSON | `4392012202f9d4dc8c61dfac602a290f49976f71de1eaa3a22ed958630b418d9` |
| January–December candidate gzip | `25637d61e9416082ed6d2668ea3909f4147cf4d7cba5f9b00c3edc77c247f83d` |
| July–December candidate gzip | `e24b7b7fff804e3a8c25e7010a07564d6fbcdeaec0fb7c0cf59fea17b3fcd8fa` |
