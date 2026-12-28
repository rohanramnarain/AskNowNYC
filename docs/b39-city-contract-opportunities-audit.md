# B39.1 City contract opportunities feed audit

**December 28, 2026.** The first catalog can cover **413 City Record solicitation notices** in **22,004 bytes gzipped**. It includes six months of notices and six older notices with published deadlines through March 28, 2027. The audit verified examples in every borough and found gaps in cancellation and amendment coverage.

## Source and reuse

DCAS publishes City Record Online as NYC Open Data dataset `dg92-zbpx`. The unauthenticated JSON endpoint returned 2,112 procurement notices published from June 29 through December 28, 2026. An independent grouped count matched all 2,112 IDs. The export contained 407 solicitations from 41 agency labels, 1,521 awards, 180 intents to award, and four vendor lists. The metadata lists daily updates and the Public Domain designation (`PUBLIC_DOMAIN`). Its data update timestamp was December 28, 2026 at 13:46:16 UTC. The export is a list of published City Record notices. Some procurement opportunities are published through other channels. [DCAS catalog](https://www.nyc.gov/site/dcas/reports/city-record-data-sets.page) · [Export metadata](https://data.cityofnewyork.us/api/views/dg92-zbpx.json) · [MOCS procurement sites](https://www.nyc.gov/site/mocs/resources/public-procurement-sites.page)

The NYC Open Data policies cover redistribution and ask developers to preserve the source, version, and modifications when republishing. Keep attribution to DCAS and credit BetaNYC’s City Record tool. Ship factual fields and reviewed annotations from the City Record export. Link out to bid packages, contact details, notice bodies, and attachments. Preserve the export query, data update timestamp, retrieval date, and content digest in provenance. BetaNYC’s MIT license covers its server code. PASSPort Public served as an independent reference in this audit. Its full table stays outside the browser catalog. [NYC Open Data policies](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) · [NYC.gov terms](https://www.nyc.gov/main/terms-of-use) · [BetaNYC source and terms](https://github.com/BetaNYC/nyc-record-mcp/blob/main/DATA-SOURCES.json) · [MOCS procurement sites](https://www.nyc.gov/site/mocs/resources/public-procurement-sites.page)

## Five-borough checks

The export matched the published bid number and deadline for each listed example. Times are New York local time. Citywide and multi-borough notices both occur in the feed.

| Work area | Project | Bid ID | City Record deadline | Source |
| --- | --- | --- | --- | --- |
| Manhattan | Elevator modernization at 615 W 150 St | `80627B0009` | Jan 11, 2027, 1 p.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261208017) |
| Bronx | Street tree planting in CBs 8, 11, and 12 | `84627B0040` | Dec 30, 2026, 10:30 a.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261201017) |
| Brooklyn | Street tree planting in CBs 2–5, 8–10, and 15–16 | `84627B0034` | Dec 30, 2026, 10:30 a.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261201019) |
| Queens | Street tree planting in CBs 1, 2, and 5 | `84627B0037` | Dec 29, 2026, 10:30 a.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261201015) |
| Staten Island | Prior notice sidewalk work | `85027B0013` | Sep 21, 2026, 2 p.m. on the cited notice. PASSPort has a second round due Sep 24 at 2 p.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260824035) · [Later PASSPort round](https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/38333) |
| Brooklyn and Staten Island | Catch basin modernization | `82626B0063` | Jan 12, 2027, 10 a.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261130020) |
| Citywide | Arterial highway catch basin cleaning | `82627B0001` | Jan 20, 2027, 10 a.m. | [Notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261218015) |

The six-month solicitation export has no populated `city`, `zip_code`, or `street_address_1` fields. `address_to_request` appears on 316 records and can be an agency’s mailing or submission address. The titles of 99 notices mention a borough or “citywide.” Treat those terms as candidates for work-area tagging. Keep unverified locations searchable in the all-NYC view and assign borough filters from explicitly stated work areas.

## Queens bid and changes

- **Queens tree planting, `84627B0037`.** The December 7 print edition, the online notice, and the Socrata `due_date` all give **December 29, 2026 at 10:30 a.m.** for submissions. The PASSPort Public table independently lists the same date and time for RFx `39202`, with status `Released` at the audit. The PASSPort detail page lists the same due date and a separate **11:30 a.m. bid opening**, also recorded in the printed notice. An exact-ID search should still find the notice after the deadline. [Print edition, p. 16](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-12-07-26.pdf#page=16) · [City Record notice](https://a856-cityrecord.nyc.gov/RequestDetail/20261201015) · [PASSPort detail](https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/39202) · [PASSPort Public table data](https://a0333-passportpublic.nyc.gov/dataJs/rfxData.js)
- **An extension can create a second notice.** Campaign Finance Board bid `004202700003` moved from September 30 to October 30, 2026 at 5 p.m. The later notice explicitly states the change and preserves the same PIN. Both titles are identical. Link the later notice to the original and show which deadline each published. [Original](https://a856-cityrecord.nyc.gov/RequestDetail/20260811020) · [Extension](https://a856-cityrecord.nyc.gov/RequestDetail/20260923001)
- **An extension can also update a published notice.** DCAS bid `85626B0010` has one City Record export row under that PIN. Its description points to Addendum 3 and its structured deadline is January 14, 2027 at 10 a.m. PASSPort Public RFx `36511` agrees. Preserve a notice’s previously captured versions if a later release adds history. The current export alone cannot recover the former deadline for this case. [City Record notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260821028) · [PASSPort detail](https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/36511) · [PASSPort Public table data](https://a0333-passportpublic.nyc.gov/dataJs/rfxData.js)
- **A cancellation can leave a stale deadline behind.** DCAS bid `85726B0064` still carries September 3, 2026 at 10 a.m. in both the City Record page and export. Its title, text, and attachment explicitly cancel the bid. An upcoming-deadline filter alone would have shown it before September 3. Keep cancelled notices available by exact ID and exclude them from upcoming results. [Cancellation notice](https://a856-cityrecord.nyc.gov/RequestDetail/20260710019)
- **A cancellation can also disappear from the export.** City Record notice `20261124040` for NYCHA bid `522189` was marked `Cancelled` on the official page at the audit. The December 3 printed issue lists the original January 4, 2027 deadline. A separate export query for the notice ID or the PIN returned zero records. Treat a missing record or a disappeared row as unavailable from the snapshot. Confirm a cancellation with a published source. [Online cancellation](https://a856-cityrecord.nyc.gov/RequestDetail/20261124040) · [Original print notice, p. 14](https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/2026/cityrecord-12-03-26.pdf#page=14)

There is no structured solicitation status in the City Record export. There were 76 `Bid Extension` titles, 44 `Correction` titles, and one `Cancellation` title in the six-month sample. Prefix counts are signals for review. Some notices describe a conditional extension, a planning response, a prequalification, or an inquiry in the body. Show the cited published deadline with its snapshot date, keep response deadlines separate from bid openings, and route current-status questions to the official listing. [MOCS guidance on responses, deadlines, and addenda](https://www.nyc.gov/site/mocs/passport/articles/respond-opportunities.page)

## Identifiers and download size

Use the 11-digit `request_id` as the exact share key. All 407 solicitations in the six-month window have unique IDs. Preserve the PIN as a search field, including leading zeros. Twenty-three notices omit it. Five agency-and-PIN pairs repeat. Two unrelated NYC Health + Hospitals jobs, for example, use `26202503`. Confirm a revision link using the project and an explicit source reference. When a bid number matches multiple notices, return labeled choices unless the relationship is verified. PASSPort also publishes multiple RFx round IDs per EPIN. A match on the PIN alone is insufficient for a direct link.

The wider older-notice query returned 109 records with a future due date, many with dates decades ahead. Six have deadlines through March 28, 2027. Including those six preserves extensions such as the 360 Adams St accessibility work `85624B0007` at little cost. Label open-ended notices and prequalification notices as such. [360 Adams St extension](https://a856-cityrecord.nyc.gov/RequestDetail/20260514019)

| Candidate window | Notices | Compact UTF-8 JSON | Gzip level 9 |
| --- | ---: | ---: | ---: |
| 90 days of publications, September 30–December 28 | 182 | 54,196 bytes | 10,348 bytes |
| Six months of publications, June 29–December 28 | 407 | 120,018 bytes | 21,676 bytes |
| **Six months plus earlier notices with deadlines December 28–March 28** | **413** | **121,820 bytes** | **22,004 bytes** |

The measurement uses `request_id`, `pin`, `short_title`, `agency_name`, `category_description`, `selection_method_description`, `start_date`, and `due_date`, with reviewed geography, PASSPort IDs, and revision fields for the fixtures above. It normalizes control characters to spaces, stores publication dates to day precision and deadline times to minute precision, and retains explicit title labels for extensions, corrections, and cancellations. It includes the snapshot metadata and excludes app code, generated search indexes, raw prose, and attachments. The compact JSON was round-tripped through gzip. The production artifact may grow as more work areas and amendments are verified.

Reproduce the candidate export with the following query. The response was 1,288,305 bytes. SHA-256 `d3b08047efe21994b5888992e8546e1be9b6b284e116a4c6e41ef0fe7b33105f`. The measured gzip SHA-256 was `4d64f70abbd247d5439785fe024586cc7d1001542a2fef0b5f93cad616ee7b36` (zlib 1.2.12, timestamp zero). The live source can change between runs.

```sh
curl --fail --silent --show-error --location --get \
  https://data.cityofnewyork.us/resource/dg92-zbpx.json \
  --data-urlencode "\$where=section_name='Procurement' AND type_of_notice_description='Solicitation' AND ((start_date >= '2026-06-29T00:00:00' AND start_date < '2026-12-29T00:00:00') OR (start_date < '2026-06-29T00:00:00' AND due_date >= '2026-12-28T00:00:00' AND due_date < '2027-03-29T00:00:00'))" \
  --data-urlencode '$order=request_id' \
  --data-urlencode '$limit=10000' \
  --output city-record-candidate.json
```

Publish one date-stamped file on Spark. Match questions and filters in the browser. The first release can identify notices in the snapshot and provide an official handoff for newer changes.
