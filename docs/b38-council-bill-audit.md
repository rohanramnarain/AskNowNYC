# B38.1 Council bill archive audit

**December 28, 2026.** Start with introductions filed in 2024–2026 across the entire NYC Council. A single catalog for all five boroughs can cover this window in about 308 KB compressed. This audit used public records and built no production assets.

## Source, coverage, and reuse

- The [pinned Legistar mirror](https://github.com/jehiah/nyc_legislation/tree/2ed72395614ad2fd2bc9740fb0cfdf01d9bc1ca8) was committed on December 24 at 19:27 UTC. Its [matter sync watermark](https://github.com/jehiah/nyc_legislation/blob/2ed72395614ad2fd2bc9740fb0cfdf01d9bc1ca8/last_sync.json) is December 24 at 14:53 UTC. The newest introduction date in the selected window is December 17, 2026. Use the sync date as the snapshot label and point readers to Legistar for newer actions.
- The mirror contains 13,155 introductions in files dated 1996–2026, with sparse early years. It stores resolutions, land use matters, meetings, and people separately. The initial catalog includes 1,158 introductions from 2024, 368 from 2025, and 1,251 from 2026. The independent City export contained the same 1,158 bill-number and matter-ID pairs for the 2024 query. Its documented coverage ends in 2024, so this comparison establishes 2024 inventory agreement. The later years use the mirror’s dated coverage. [Council’s NYC Open Data export](https://data.cityofnewyork.us/d/6ctv-n46c)
- The pinned mirror contains no separate license or notice file. The City Open Data catalog lists its export license as unspecified, and the portal applies the City’s terms. The Council’s Rule 5.110(b) provides for unrestricted machine-readable publication of public legislative records. The MIT license belongs to BetaNYC’s software. Use a limited factual projection of city records with attribution to the Council, Jehiah’s mirror, and BetaNYC’s indexing work. Link to the official text, testimony, reports, and recordings. Leave full text, mirror summaries, attachments, and testimony outside the browser catalog. [Council rules, p. 13](https://council.nyc.gov/wp-content/uploads/2026/08/Rules-of-the-Council-05.14.2026.pdf#page=13) · [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje/) · [BetaNYC Council MCP](https://github.com/BetaNYC/nyc-council-mcp)
- Refresh the catalog using the public mirror at build time. Readers receive the same static file under a versioned URL and search it locally. The live Council API has a separate key registration process. [Council API documentation](https://council.nyc.gov/legislation/api/)

## Two official cross-checks

Compared every dated history row by date, body, and action, and checked each public record’s status and law number. Both official gateway links returned HTTP 200 and redirected to the expected bill page.

| Bill | Mirror matter ID → official page ID | Verified outcome |
| --- | --- | --- |
| Int. 1122-2024, home broadband plan | `72178` → `7029043` | All 12 actions matched. Introduced November 21, 2024. The committee laid it over April 29, 2025. Amended and approved by the Council October 9, 2025. Enacted November 8, 2025 as Local Law 153 of 2025. The November 10 return unsigned is a separate event. |
| Int. 0481-2024, affordable internet information | `73049` → `6558149` | All five actions matched. Introduced February 28, 2024, then heard and laid over April 29, 2025. Filed at the end of the session on December 31, 2025. The official record has no Council passage, enactment date, or law number. |

[Official Int. 1122-2024](https://legistar.council.nyc.gov/LegislationDetail.aspx?ID=7029043&GUID=1796A95A-4157-4070-A45C-3281D9637135) · [Official Int. 0481-2024](https://legistar.council.nyc.gov/LegislationDetail.aspx?ID=6558149&GUID=D16CB902-E069-4898-996C-9A3FE6F9C530)

**Build the timeline from actions.** In the mirror, `PassedDate` is November 8 for Int. 1122 and December 31 for Int. 0481. Those dates are enactment and filing, respectively. Use the recorded full Council approval action to report when a bill passed and use the official enactment date and law number to confirm it became law. In the selected years, 25 records use the source status `Enacted (Mayor's Desk for Signature)` with a recorded Council approval and neither an enactment date nor a law number. Display those as passed with enactment unverified. Treat date `0001-01-01` as missing. Keep later reintroductions separate.

## Stable identifiers and links

Use the City’s numeric matter ID in a versioned URL fragment, such as `#question-council-bill-v1=72178`. Both sample bills kept their IDs, file numbers, and API GUIDs from the [October 8, 2025 archive revision](https://github.com/jehiah/nyc_legislation/tree/d912eea4a05f7cf2ec40fa551661e6c8d2365c4a), when both were laid over in committee, through the December 2026 revision. No matter ID or complete file number collided among the 13,155 archived introductions. Across the selected years, 1,251 bare numbers refer to more than one bill. Ask for a year or show explicitly labeled choices.

Keep version suffixes in the source record. Stripping suffixes produces a historical collision for `0291-1998`. One legacy row files `Int 0291-1998-B` under the archive’s 2000 folder. Keep source and archive identifiers distinct and preserve existing share IDs when coverage grows. A missing exact ID should produce an unavailable result.

Use the Council’s public gateway for links derived from matter IDs. The tested links for [72178](https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=72178) and [73049](https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=73049) resolve to separate public-facing IDs and GUIDs. Use the gateway or a verified public URL. Preserve source IDs for actions and meetings without treating them as bill IDs. [BetaNYC’s link documentation](https://github.com/BetaNYC/nyc-council-mcp#legistar_url--the-human-openable-link)

## Measured download sizes

The compressed input tarball is **96,364,502 bytes**. The sizing script projects each introduction to the matter ID, file number, short name, sponsors, committee, status, version, key dates, law number, and dated action rows with event IDs. It counts a single catalog including its archive and sync metadata. JSON is compact UTF-8 and compressed with gzip level 9. The estimates exclude app code and browser search indexes. Full text and roll-call rows are outside this first catalog. Link to the official record for those details.

| File years | Bills | Actions | JSON bytes | Gzip bytes |
| --- | ---: | ---: | ---: | ---: |
| 2026 | 1,251 | 4,785 | 972,344 | 122,558 |
| **2024–2026** | **2,777** | **13,503** | **2,460,487** | **308,177** |
| 2022–2026 | 4,058 | 21,022 | 3,769,733 | 480,704 |
| 1996–2026 | 13,155 | 80,230 | 12,867,655 | 1,792,924 |

The 2024–2026 window keeps both verified examples and covers the current Council’s bills through the pinned snapshot. Two 2026 rows have a blank short name. They remain findable by exact file number, which also serves as the display label. Firebase Hosting served the same 308,177-byte catalog on both tested layouts. [B38.3 release checks](../plan.md#b38--track-a-city-council-bill)

### Reproduce the measurements

Run with Python 3.11 or newer. The measurement runner streams the tarball without extracting it or writing site assets.

```sh
mkdir -p .cache/b38.1
curl --fail --silent --show-error --location \
  https://codeload.github.com/jehiah/nyc_legislation/tar.gz/2ed72395614ad2fd2bc9740fb0cfdf01d9bc1ca8 \
  --output .cache/b38.1/archive.tar.gz
curl --fail --silent --show-error --location --get \
  https://data.cityofnewyork.us/resource/6ctv-n46c.json \
  --data-urlencode '$select=matter_id,file_num' \
  --data-urlencode "\$where=file_num like '%-2024'" \
  --data-urlencode '$limit=5000' \
  --output .cache/b38.1/official-2024.json
python3 scripts/audit-council-archive.py .cache/b38.1/archive.tar.gz \
  --city-2024 .cache/b38.1/official-2024.json
```

The downloaded tarball SHA-256 was `55f7f3b94c522405377d3b6502d3f664680aae84197f2ae285fd70b3db4240d7`. The repository commit pins the contents even if GitHub changes how it compresses the tarball. The two official bill pages and the City comparison are independent of the mirror’s status fields.

### Rebuild and test the browser snapshot

The write flag checks the pinned input digest and writes the catalog, its provenance, and the client’s asset pointer.

```sh
python3 scripts/audit-council-archive.py .cache/b38.1/archive.tar.gz --write-snapshot
npm run build
npm run check:council-bills
```

Use the Playwright and Chrome paths in the [browser audit guide](b36-cache-audit.md#reproduce-locally). The browser check uses the local production build by default. Run `npm run check:council-bills -- --live --sources` with the matching local build to check the hosted release and open its official citation destinations.
