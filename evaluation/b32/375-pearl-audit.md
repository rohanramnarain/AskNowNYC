# 375 Pearl St contract evidence

Checked December 23, 2026 in New York. The Checkbook response dates, XML query fields, counts and checksums are recorded with the extracted facts. [Evidence data](375-pearl-evidence.json)

## What the records establish

**The HRA office lease matches FMS contract `CT1-856-20185401561`.** The Comptroller’s FY2018 report identifies HRA’s lease at 375 Pearl St, Manhattan, and reports a registration value of $211,126,467 rounded to the dollar. The City Record describes the City as tenant, identifies office use by HRA and puts its proposed space on part of floor 20 and all of floors 21 through 25. The Checkbook registration’s original amount matches to the dollar. Spending records under the same exact ID independently name HRA and 375 Pearl. DCAS is the contracting agency, and Department of Social Services is the paying agency on all 62 returned rows. [FY2018 report, printed page 42 and PDF page 43](https://comptroller.nyc.gov/wp-content/uploads/documents/FY18_Annual_Contract_Report.pdf#page=43) · [City Record notice 20170425106](https://a856-cityrecord.nyc.gov/RequestDetail/20170425106) · [Checkbook NYC](https://www.checkbooknyc.com/)

| Checkbook view | Version | Vendor | Original amount | Current amount in this view | Recorded start | Recorded end |
|---|---:|---|---:|---:|---|---|
| FY2018 registered expense | 1 | Sabey Data Center Properties LLC | $211,126,467.17 | $211,126,467.17 | May 17, 2017 | Jan 31, 2039 |
| Registered expense, all years | 12 | Sabey Data Center Properties LLC | $211,126,467.17 | $24,139,703.40 | May 17, 2017 | Jan 1, 2020 |

Both views carry PIN `85621I0115001`, the same spent-to-date figure, and the source purpose “TRANSFER OF CONTACT TO NEW LANDLORD.” This repeated metadata limits what can be attributed to the FY2018 version. The amounts and dates differ between the two returned versions. Filtered FY2020 and FY2021 contract queries returned zero matching rows for this ID. The complete version history and the signed instrument behind version 12 remain open. [Checkbook contract API documentation](https://github.com/NYCComptroller/Checkbook/blob/master/source/web/modules/custom/checkbook_api/src/HTMLDocumenation/contracts.html) · [Captured version records](375-pearl-evidence.json)

**Property transfer evidence.** ACRIS indexes deed `2020000001128`, dated December 31, 2019, for Manhattan block 113, lot 1008. Its parties are Intergate.Manhattan LLC and Intergate.Manhattan Office LLC. A June 2021 SEC filing identifies the office condominium borrower as Intergate.Manhattan Office LLC and reports a September 13, 2039 expiration for HRA’s space. The dates describe different source records. The ACRIS image link was redirected to the City Register’s bandwidth policy, so this audit uses the indexed deed and parties. Neither record identifies the replacement FMS contract or supplies the City’s executed assignment. [ACRIS master record](https://data.cityofnewyork.us/resource/bnx9-e6tj.json?document_id=2019123100431001) · [ACRIS parcel](https://data.cityofnewyork.us/resource/8h5j-fqxa.json?document_id=2019123100431001) · [ACRIS parties](https://data.cityofnewyork.us/resource/636b-3b5g.json?document_id=2019123100431001) · [SEC filing](https://www.sec.gov/Archives/edgar/data/1863688/000153949721000813/n2577-x4_ts.htm)

The FY2018 report also gives separate DSNY and NYPD registrations of $113,964,223 and $24,433,851. The City Record identifies a separate DOF lease amendment for the 26th through 30th floors and a furniture delivery and installation notice for HRA. The 2026 data center permit has its own DOB work permit ID and evidence. Keep each of these records separate from the HRA office lease. [FY2018 report](https://comptroller.nyc.gov/wp-content/uploads/documents/FY18_Annual_Contract_Report.pdf#page=43) · [DOF lease amendment notice](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2018/cityrecord-05-11-18.pdf#page=14) · [HRA furniture notice](https://a856-cityrecord.nyc.gov/RequestDetail/20180926112) · [DOB permit evidence](../b30/375-pearl.json)

## Payments documented under this ID

A single exact-ID Spending export returned all 62 rows reported by the API. The rows span May 30, 2018 through July 21, 2021 and total **$24,136,703.26**, matching the Checkbook spent-to-date field to the cent. The same figure appears in both contract views and counts once. The 62 projected rows are distinct and use 39 distinct document IDs, so deduplicating by document ID would undercount. Sum the returned check amounts at their published row grain using integer cents or decimals. [Captured payment query and totals](375-pearl-evidence.json)

| NYC fiscal year | Rows | Published check amounts |
|---:|---:|---:|
| 2018 | 3 | $1,448,175.25 |
| 2019 | 15 | $8,513,678.96 |
| 2020 | 24 | $8,586,075.92 |
| 2021 | 19 | $5,576,962.89 |
| 2022 | 1 | $11,810.24 |
| **Total** | **62** | **$24,136,703.26** |

The export classifies $13,207,153.10 as rentals and $10,929,550.16 as leasehold improvement construction. These are payments under the HRA office lease ID. The construction classification supplies no link to the separate data center permit. The total covers the Sabey contract ID through the captured rows. Amounts under any successor ID or outside the feed remain unverified. One unbounded payee search timed out, and the narrowed FY2023 DSS payee searches returned zero rows. The deed does not establish that the successor was unpaid. [Checkbook data feed](https://www.checkbooknyc.com/data-feeds/api)

## Download and reuse

- The documented Checkbook interface accepts read-only XML POST queries with no account. Use a paced build-time capture, record the exact filters, verify the response status and record count, and keep failed and zero-row queries distinct. BetaNYC’s MIT-licensed client and source manifest document the interface and publisher limitations. The data comes from the Comptroller. The software license covers the client, and the source manifest lists the publisher’s disclaimer for the data. Attribute Checkbook NYC and preserve the capture date and projection. [BetaNYC project and access guidance](https://github.com/BetaNYC/nyc-checkbook-mcp) · [Source and terms manifest](https://github.com/BetaNYC/nyc-checkbook-mcp/blob/main/DATA-SOURCES.json) · [Comptroller disclaimer](https://comptroller.nyc.gov/disclaimer/) · [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/)
- One FY2025 registered expense export matched and returned **19,860 rows from 63 contracting agencies**. It measured **17,187,818 bytes** in the API’s XML, **9,708,470 bytes** after compact JSON projection and **635,886 bytes** with gzip. The projection has 12,670 distinct contract IDs, 13,278 distinct ID/version pairs and 13,670 distinct projected rows. A contract ID and version can carry multiple facts. Preserve or flag disagreements before choosing a displayed value, and attach properties only through reviewed evidence. This download measurement covers one fiscal year and excludes the spending ledger and search index. [Capture and measurement](375-pearl-evidence.json)

## Records request for the missing transfer

Please provide the executed lease and registration or Advice of Award for `CT1-856-20185401561`, covering the Human Resources Administration’s office space at 375 Pearl Street, Manhattan. Please include the executed assignment, amendment, consent or other instrument underlying version 12 and the end date of January 1, 2020. Please include the effective date, the outgoing and incoming landlords, the successor FMS contract ID or IDs, the related registration records, and the payment ledger under each ID through the present. The Checkbook record lists PIN `85621I0115001`.

The City’s DCAS records office accepts requests through OpenRecords. The Comptroller’s records office is a separate route for the registration packet. [DCAS records requests](https://www.nyc.gov/site/dcas/about/foil-requests.page) · [Comptroller records requests](https://comptroller.nyc.gov/services/for-the-public/freedom-of-information-law-foil-requests/overview/)

## B32.2 scope

Start with the reviewed 375 Pearl St case and searchable contract projections by FMS ID, agency and vendor. Keep registration, recorded revisions and payments separately labeled. Use an attributed, versioned on-device download and a fixed document request link. A citywide finance search can return organization and contract records across agencies. A citywide property join requires independently reviewed premises evidence for each contract.
