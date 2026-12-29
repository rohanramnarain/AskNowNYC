# B42.1 Capital project spending audit

Audited December 28, 2026. Pin reporting period `202609` in both NYC Capital Projects Dashboard exports. It is the latest reporting period present in both API results. Each file contains 11 reporting periods from May 2023 through September 2026. Separate `count(*)` and grouped release queries matched the complete September downloads. [City Capital Projects Dashboard](https://www.nyc.gov/site/operations/reports/capital-projects-dashboard.page) · [Budget and Schedule](https://data.cityofnewyork.us/d/fb86-vt7u) · [Budget and Spend by Fiscal Year](https://data.cityofnewyork.us/d/gyhf-rsr3)

| September 2026 export | Source rows | Financial project keys | Captured JSON bytes |
| --- | ---: | ---: | ---: |
| Budget and Schedule (`fb86-vt7u`) | 5,829 | 5,648 | 4,336,493 |
| Budget and Spend by Fiscal Year (`gyhf-rsr3`) | 31,384 | 5,613 | 5,498,851 |

Both API metadata records show a December 21, 2026 data update. All 5,829 September project rows list **May 18, 2026** as `fms_data_date`. Keep the reporting period, financial data date, and any agency schedule update date distinct. The publisher defines spending as liquidations recorded in FMS and project budget as recorded commitments. Present the project total and annual amounts as separately published figures. [Project metadata and field definitions](https://data.cityofnewyork.us/api/views/fb86-vt7u.json) · [Fiscal-year metadata and field definitions](https://data.cityofnewyork.us/api/views/gyhf-rsr3.json)

## Reuse and provenance

Both dataset metadata records credit the **NYC Mayor’s Office of Operations** and list no separate license or publisher-specific terms. NYC Open Data’s terms apply alongside the NYC.gov terms and privacy policy. Record the publisher, dataset IDs, reporting period, underlying financial date, capture date, hashes, and transformations in the eventual snapshot’s provenance. Cite the City records directly and identify AskNowNYC’s projection as a derived copy. Use BetaNYC’s Checkbook work as a reference for presenting civic financial data. The measured candidate uses the City exports and City Planning’s public project directory. [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje) · [Republishing policy](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) · [NYC.gov terms](https://www.nyc.gov/main/terms-of-use) · [BetaNYC Checkbook tool](https://github.com/BetaNYC/nyc-checkbook-mcp)

## Identifiers and retained gaps

- **Join the two dashboard exports on reporting period, managing agency, and the original `fms_id`.** Forty bare IDs occur under multiple managing agencies in the project export. For example, `ACEDOE211` has separate DCAS and DOE amounts. The fiscal-year export has 13 repeated bare-ID-and-year keys, all distinct once agency is included. `(release, agency, fms_id, fiscal_year)` is unique for all 31,384 rows. Exact shares need the agency as well as the public project ID and snapshot version.
- **Keep agency schedules attached to one financial record.** Ninety-eight financial keys repeat across schedule rows. All repeated rows agree on their FMS project title, budget, spend-to-date, and financial data date. `(release, agency, fms_id, pid)` is unique, including absent PIDs. For citywide `DEP / C519`, PIDs `568` and `569` describe different Hillview Reservoir work and repeat the same **$231,005,377** reported spend-to-date. Keep both schedule labels and show the project total once. [Citywide Hillview source rows](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DEP&fms_id=C519)
- **Crosswalk B41 through published IDs.** The City Planning directory has 12,929 `fisa_2026` records. Exact matches on its `magencyacro` and `projectid` to dashboard `managing_agency` and `fms_id` give 4,807 one-to-one aliases from full `maprojid` to spending keys. Of the 5,648 spending keys, 841 have no exact Planning alias in that edition. A Planning alias provides a link across sources. It carries no financial values into the spending export. Do not infer a crosswalk from a title, an address, a budget line, or a stripped ID alone. [City Planning project directory](https://data.cityofnewyork.us/d/fi59-268w)
- **Preserve zeros, gaps, and signed amounts.** All 5,648 project keys have published spend-to-date values, including 2,283 zeros. Thirty-five keys have no fiscal-year rows, including 22 with positive spend-to-date. The fiscal-year export spans FY2000–FY2035, with 10,303 blank spending fields, 2,933 explicit zeros, and 27 negative amounts. Preserve blanks as `null`, keep negative values as supplied, and avoid filling an unlisted year with zero. Twenty-seven project keys lack a title, so use the public ID when needed.
- **Use the project row for cumulative spending.** Among 3,585 keys with at least one numeric annual spending value, the sum matched the published spend-to-date exactly for 2,378. The remaining 1,207 differed by $1 to $4. Keep the figures independently cited and leave blank years out of any numeric subtotal.

## Library cross-checks

Separate CSV queries for both City exports agreed with the captured JSON. The City Planning crosswalk also confirms the full and short IDs and the managing agency for each library. [McKinley dashboard row](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=BPL&fms_id=LBM27MPOH) · [McKinley fiscal-year row](https://data.cityofnewyork.us/resource/gyhf-rsr3.json?reporting_period=202609&managing_agency=BPL&fms_id=LBM27MPOH) · [Bronx Library dashboard row](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DCAS&fms_id=E21-0006) · [Bronx Library FY2026 row](https://data.cityofnewyork.us/resource/gyhf-rsr3.json?reporting_period=202609&managing_agency=DCAS&fms_id=E21-0006&fiscal_year=2026)

- **McKinley Park Library.** Planning’s `038LBM27MPOH` explicitly identifies BPL and `LBM27MPOH`. The dashboard gives the same project name and lists `LB D104` and `LB K001`, the lines independently confirmed in B41’s September OMB book. It records a **$2,000,000 project budget, $0 spent to date, and a pending phase**. The FY2027 row lists $2,000,000 in City budget with a **blank spending field**. The separate `038LBC20MPMR` meeting-room project stays out of the handoff. Reuse B40’s verified branch pin at 6802 Fort Hamilton Pkwy. Show the Council designation under its original citation. [City Planning overhaul record](https://data.cityofnewyork.us/resource/fi59-268w.json?maprojid=038LBM27MPOH) · [City Planning meeting-room record](https://data.cityofnewyork.us/resource/fi59-268w.json?maprojid=038LBC20MPMR) · [B41 source recheck](b41-capital-plan-audit.md#b413-source-recheck-december-28-2026)
- **NYPL Bronx Library.** `DCAS / E21-0006`, with NYPL as sponsor, PID `3330`, and budget line `PU-0025`, reports **$4,269,340 in FY2026 spending** and the same **$4,269,340 spent to date**. The published project budget is $8,276,627. City Planning’s `856E21-0006` independently records $4,269,340.08 spent, which rounds to the dashboard value. The existing Planning point snapshot has no point for this ID. Show the source’s Bronx label and leave the location unpinned until there is verified site evidence. [City Planning Bronx Library record](https://data.cityofnewyork.us/resource/fi59-268w.json?maprojid=856E21-0006)

## Coverage and download

These are on-record project keys and publisher-assigned boroughs. The initial address-based subset can reuse B41’s published points for 1,306 matched keys, including 79 with multiple points. Broader citywide lookup by project, borough, or public ID retains projects that have no mapped point. Keep citywide and unassigned records accessible when the search is unfiltered.

| Published borough | Project rows | Financial projects | With fiscal-year records | With Planning points |
| --- | ---: | ---: | ---: | ---: |
| Bronx | 790 | 776 | 771 | 216 |
| Brooklyn | 1,232 | 1,204 | 1,199 | 282 |
| Manhattan | 1,340 | 1,320 | 1,318 | 309 |
| Queens | 1,209 | 1,189 | 1,184 | 344 |
| Staten Island | 425 | 421 | 421 | 106 |
| Citywide | 806 | 711 | 710 | 49 |
| Unassigned | 27 | 27 | 10 | 0 |

For the other three boroughs, exact project-row requests verified **$133,659,957** reported spent for Riverside Drive at West 158th Street (`DOT / HBM1165`), **$153,044,427** for the Roosevelt Avenue bridge over the Van Wyck Expressway (`DOT / HBQ1203`), and **$71,585,845** for the Mary Cali Dalton Recreation Center (`DDC / NDF-CRLYN`). [Manhattan example](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DOT&fms_id=HBM1165) · [Queens example](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DOT&fms_id=HBQ1203) · [Staten Island example](https://data.cityofnewyork.us/resource/fb86-vt7u.json?reporting_period=202609&managing_agency=DDC&fms_id=NDF-CRLYN)

The audit candidate retained all 5,648 financial projects, 5,829 schedule references, 31,384 fiscal-year rows, and 4,807 exact Planning aliases. It measured **1,885,867 B uncompressed and 537,251 B gzipped**. The gzip round trip preserved all rows and null annual spending values. A cold flow that also needs the existing 311,041 B B41 Planning directory downloads **848,292 B** for those two files. Address and basemap assets are separate. The release serves the audited candidate as one fixed citywide file on demand. [Live snapshot provenance](https://asknownyc.web.app/capital-spending/PROVENANCE.json)

## Reproduce the measurements

1. Query the two Socrata JSON endpoints with `$where=reporting_period='202609'` and `$limit=50000`. Order project rows by `fms_id,managing_agency,pid,budget_line,:id` and fiscal-year rows by `fms_id,managing_agency,fiscal_year,:id`. Verify counts with separate `count(*)` and grouped release queries. Query `fi59-268w` with `$select=ccpversion,maprojid,projectid,magency,magencyacro,description`, `$order=maprojid,projectid,magency,:id`, and `$limit=30000`.
2. Sort keys by agency and FMS ID. Store the exact title, budget, and spend-to-date once per key. Keep agency schedule references as PID, agency name for the project, published borough, and sorted distinct budget lines with whitespace removed. Order the references by numeric PID, treating an absent PID as zero for sorting only. Keep fiscal rows in year order as fiscal year, planned total, City budget, Non-City budget, and spending, with `null` for blank spending. Store aliases sorted by full City Planning ID. The envelope contains schema `1`, `reportingPeriod`, `fmsDate`, source IDs in export order, `rows`, and `aliases`.
3. Encode compact UTF-8 JSON with no ASCII escaping. Gzip at level 9 with timestamp zero. The local measure used zlib 1.2.12.

| Artifact | SHA-256 |
| --- | --- |
| September project JSON | `a1dfc1959e13ec829d89a53d1aae97f6858d4092595277746f2938c1832bcb61` |
| September fiscal-year JSON | `12c169e75c5aae3f03ec70de5b77a4c3f55275a7e595b40b370c2a84a8f32f2e` |
| City Planning ID projection | `34f09805f26791199813e848308afd95d5b2e70a838981b2ef8ed73688f7aac7` |
| Compact candidate JSON | `0a5061f2bf616a4d94b10cf00ead859c39ea1834f2983a5209e0daa91b17faed` |
| Compact candidate gzip | `69e9d6a4fbfcafe4094926c837c1e0b123b7c8233c4d21fa7e642a833090af25` |
