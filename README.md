# AskNowNYC

**Find NYC laws, public records, and neighborhood services from one search box.** Ask a question, pick an address, and get a map or a cited answer in your browser.

[Open AskNowNYC](https://asknownyc.web.app/) · [Search Performance](https://asknownyc.web.app/search-performance/) · [Project plan](plan.md)

Questions and addresses stay on your device. The app downloads public datasets and links back to the original publishers. AskNowNYC is an independent experimental project and does not provide legal advice.

**On this page** · [Try a question](#try-a-question) · [Run locally](#setup-and-build) · [Architecture and privacy](#architecture-and-privacy) · [Tool data and rebuilds](#tool-data-and-rebuilds) · [Evaluation](#evaluation) · [Deploy](#deploy)

## Try a question

**Around your block** is selected when you open the site. You can type a question directly, use address autocomplete, or choose a tool to see examples. Nearby results show matching map pins with source links.

| Tool | Try asking |
| --- | --- |
| NYC laws | How warm does my landlord have to keep my apartment in winter? |
| [Licenses and activity](#citywide-license-records) | What’s licensed near 375 Greenwich St, Manhattan? |
| [After-hours construction](#after-hours-construction) | Were there after-hours construction permits near 360 Adams St on November 28, 2026? |
| [Building records](#building-records) | Are there open housing violations at 101 Post Ave, Manhattan? |
| [Stormwater flooding](#stormwater-flooding) | Does the City’s stormwater map show flooding around 360 Adams St, Brooklyn? |
| [Find free Wi-Fi](#find-free-wi-fi) | Where can I get free Wi-Fi near 360 Adams St, Brooklyn? |
| [Find step-free stations](#find-step-free-stations) | Where can I catch a Manhattan-bound 4 train without stairs near 360 Adams St, Brooklyn? |
| [Traffic crashes near you](#traffic-crashes-near-you) | Where were cyclists injured in reported crashes within half a mile of 360 Adams St, Brooklyn, in 2025? |
| [Find public restrooms](#find-public-restrooms) | Where’s the nearest wheelchair-accessible public restroom to 360 Adams St, Brooklyn? |
| [Find a public computer](#find-a-public-computer) | Where can I use a public computer near 360 Adams St, Brooklyn, on Saturday? |
| [Park projects](#park-projects) | What park projects are underway near 360 Adams St, Brooklyn? |
| [Trash and recycling pickup](#trash-and-recycling-pickup) | My regular pickup is Friday. What happens on Christmas Day 2026? |
| [Find Open Streets](#find-open-streets) | Which Open Streets are near 360 Adams St, Brooklyn, on December 18, 2026? |
| [Restaurant inspection grades](#restaurant-inspection-grades) | Which restaurants near 360 Adams St, Brooklyn, have a posted A grade? |
| [Neighborhood data and job training](#neighborhood-data-and-job-training) | How did the Bronx poverty rate compare with NYC overall in 2024? |
| [District maps](#district-maps-preview) | Which City Council district covers 375 Greenwich St, Manhattan? |
| [Outdoor heat](#outdoor-heat) | How hot does it get in Oakland Gardens, Queens? |
| [BikeStat](#bikestat-summonses) | How many e-bike summonses were reported near 360 Adams St in 2025? |
| [Find food](#find-food-near-you) | Which food pantries near 360 Adams St serve on Saturdays? |
| [Street trees](#street-trees) | What street trees are near 360 Adams St, Brooklyn? |
| [Playgrounds](#playgrounds) | Which playgrounds near 360 Adams St, Brooklyn, have wheelchair-accessible play and restrooms? |
| [District 311 counts](#district-311-counts) | How many 311 requests were made in Brooklyn Community District 4 in October 2026? |
| [Community board budgets](#community-board-adopted-budgets) | What was Brooklyn Community Board 4’s adopted budget for FY2027? |

## Setup and build

Requires Node.js 20.19 or newer and npm.

```sh
npm ci
npm run dev
```

The checked-in snapshots are ready to use. To test and preview the production build, run the commands below. The build writes to `dist/`. Try the snow or window-guard example for a cited summary. Use **View sources** to read the supporting text.

```sh
npm test
npm run build
npm run preview
```

The [civic place-input browser suite](scripts/check-civic-place-inputs-browser.mjs) types 77 questions from the default search on desktop and mobile. It checks addresses, neighborhood names, broad or missing places, out-of-city inputs, and source links for supported lookups. Install Playwright or set `ASKNOWNYC_PLAYWRIGHT` to its module path, then run `node scripts/check-civic-place-inputs-browser.mjs` after building.

## Architecture and privacy

- A local Node ingestion script checks source checksums and uses the publisher-derived subdivision structure to split legal text. Each passage retains its book, citation, source identifier, publisher link, and snapshot date. The build preserves available cross-references, provenance, and upstream license notices. These notices are available through **Sources & coverage** on the site and accompany the generated files in `public/data`.
- The homepage displays corpus coverage compiled from the manifest. The law worker starts on the first legal search. It matches exact citations and ranks text with MiniSearch and MiniLM. It combines the keyword and semantic results with reciprocal rank fusion. It can include additional text from a matched subdivision and direct cross-references that are present in the full-text index. The build and browser use the same pinned MiniLM model, mean pooling, and normalized embeddings. The browser falls back to keyword search if embeddings cannot load.
- The law reply evaluates reviewed rules, exact citations, law locations, and verified missing-fact checks. A summary needs a matching quotation in the retrieved source. A continuation must re-establish its displayed condition before the app can apply a new detail. For questions without a verified rule, the reply offers related sources or reports insufficient coverage.
- The capability registry shares the same dispatch path between typed questions and example buttons. Competing map intents offer a choice. Confirmed place context stays in browser memory across **New question** and supports “same address,” map handoffs, and the **Change place** and **Clear** controls. “Last year” filters available dates in the snapshot by the previous NYC calendar year. It has no comprehensive historical license archive.
- Search, maps, and rule checks run on the device. The host serves fixed data assets. Optional semantic ranking may download MiniLM files from Hugging Face. The app has no accounts, analytics, or question log. Share links keep the exact address private unless you choose to include it. Opening a publisher link leaves the app.

## Add a supported operation

Follow the [snapshot map tool declarations](src/capabilities/snapshot-map-tools.ts) for tools like Wi-Fi and restaurant grades. Add the capability to [the registry](src/capabilities/registry.ts) with a stable ID, runnable templates, aliases, validated input, missing-fact prompts, an executor, and data coverage and currency. Route it only when the question provides a recognizable intent. Register expected dispatch in the registry tests and verify a real result, a missing-input outcome, and a coverage or data failure. Benchmark examples lead to source search and can still produce a reviewed answer when the evidence supports one.

The first BoardStat capability is `boardstat.monthly_requests`. Its fixture tests cover the district and date rules and distinguish data gaps from zero. The browser acceptance check uses the same shipped snapshot a reader downloads.

## Tool data and rebuilds

Each tool uses a dated snapshot. The notes below cover each dataset, how the browser uses it, and how to reproduce it. The published source can provide newer records.

### Around your block preview

The main search field also looks up public records. Choose **Around your block** and try `375 Greenwich St, Manhattan`, or enter a covered community district. A confirmed address within SLAM coverage can serve as the map center even if there is no activity record at that address. Records include pending liquor applications, active liquor licenses, cannabis licenses and registrations, approved outdoor dining, and permitted street events. The address view shows an interactive map with real street lines and names from NYC Open Data. Select a pin to see the businesses or licenses there and jump to their source cards. Mapped results use an approximate 1,000-foot straight-line radius. Street events are listed for the whole district because the source does not supply event coordinates. Every card links to a publisher record or dataset.

The December 10, 2026 snapshot contains 4,780 district listings from BetaNYC’s SLAM and public data partners. It covers Manhattan districts 1 and 6, Bronx district 2, and Brooklyn districts 1, 4, and 9. Statuses reflect the dated snapshot. Addresses, selected districts, and filters stay in the browser. The lookup downloads a fixed same-origin snapshot and the address map downloads a separate street file. Neither needs a language model, remote geocoder, or map tiles. [SLAM coverage](https://slam.beta.nyc/about/) · [Record provenance](public/neighborhood/SLAM-PROVENANCE.json) · [Street provenance](public/neighborhood/SLAM-STREETS-PROVENANCE.json)

```sh
npm run ingest:neighborhood -- --offline
npm run ingest:neighborhood-streets -- --offline
```

Use `--offline` to reproduce both assets from raw files in `.cache/slam-neighborhood`, or `--refresh` with each command in the same order to download new data. The second command reads the activity snapshot to scope its City Centerline queries. Each importer records source update times and SHA-256 hashes in its provenance notice. `ASKNOWNYC_SLAM_CACHE` and `ASKNOWNYC_SLAM_STREETS_CACHE` select the input caches. `ASKNOWNYC_SLAM_OUTPUT` selects the shared output directory.

#### Citywide license records

Ask what’s licensed near any street address resolved by the local NYC address index. The citywide snapshot covers active Department of Consumer and Worker Protection premises licenses and issued Department of Transportation sidewalk and roadway dining licenses. The same reply adds SLAM’s liquor and cannabis records and street events when the address is in one of its six districts. It uses one DOT feed for dining in an address search to avoid duplicate permits. The reply lists mapped records within about 1,000 feet in a straight line, gives each source’s date and a link to the public record, and offers the district map for the searched address. [DCWP Issued Licenses](https://data.cityofnewyork.us/d/w7w3-xahh) · [DOT Dining Out NYC Locations](https://data.cityofnewyork.us/d/fpeh-f7ci) · [Snapshot provenance](public/neighborhood/CITY-LICENSES-PROVENANCE.json)

The worker downloads fixed same-origin snapshots and compares the selected coordinates with the public records in the browser. If a snapshot fails to load, the reply shows available results from the other source and offers a retry. The site uses dated snapshots, so a resolved address can have zero records in the selected categories. To refresh or reproduce the City snapshot, run `npm run ingest:city-licenses -- --refresh` or `npm run ingest:city-licenses -- --offline`. The importer records source timestamps, the exact citywide queries, and checksums. It omits personal contact fields and individual license records.

#### After-hours construction

Choose **Around your block** → **After-hours construction** or ask “Were there after-hours construction permits near 360 Adams St on November 28, 2026?” The chat finds issued DOB NOW work windows within about 1,000 feet of an address, for one NYC date and an optional time. Select a map pin to read that site’s permit numbers, published dates and hours. Each permit opens the original NYC Open Data records.

The 244 KB snapshot covers November 1–December 12, 2026 and contains 38,107 mapped work windows at 1,878 sites across all five boroughs. It uses local calendar times and includes applicable overnight windows. The City publishes live status separately. The snapshot covers mapped DOB NOW records marked issued, and excludes BIS-only permits. The browser downloads the same static data for every query. Questions, dates, addresses, and distance calculations stay on device. [DOB live map](https://www.nyc.gov/assets/buildings/html/active-after-hour-variance.html) · [BetaNYC’s original dashboard](https://www.beta.nyc/featured-tools/ahv-dashboard/) · [Snapshot provenance](public/after-hours/PROVENANCE.json)

```sh
npm run ingest:after-hours
npm run ingest:after-hours -- --refresh --from 2026-11-01 --through 2026-12-12
```

The first command reproduces the snapshot from the checksum-verified capture in `.cache/after-hours-construction`. The refresh command queries the current City feed, so revisions may change the result even for the same dates. Use `--cache` or `--output` to select alternate directories.

#### Building records

Choose **Around your block** → **Building records** or ask “Does the building at 101 Post Ave, Manhattan have any open housing violations?” The chat matches one NYC street address to HPD’s building directory and shows the count of open records by class and the dates of both source snapshots. An address may need a building selection. For current records, open the selected building’s HPD Online page.

The browser downloads one fixed, versioned citywide file for the lookup. The snapshot counts distinct records marked Open in NYC Open Data and matches HPD’s published house numbers and listed range endpoints. It leaves out unit-level data and contacts. A verified zero means an active building matched the directory and had no open rows in the captured violations feed. [Dataset and coverage](public/building-records/PROVENANCE.json) · [HPD documentation](https://www.nyc.gov/site/hpd/about/open-data.page) · [BetaNYC Tenants Map](https://www.beta.nyc/featured-tools/tenants-map/)

```sh
npm run ingest:building-records -- --refresh
npm run ingest:building-records
```

Refresh queries public sources at build time and captures HPD’s update timestamps and aggregate counts. The second command rebuilds from the checksum-verified capture under `.cache/building-records`. The public export includes building identifiers, addresses, and class counts.

Ask “Is the building at 101 Post Ave, Manhattan on the rent-stabilized building list?” to see the published address, an inline pin, and the source page. The lookup checks the citywide 2025 registrations as of October 2026. It checks address ranges against the NYC building directory and reports unverified addresses separately. For the status or rent history of an individual apartment, the fixed Ask HCR link opens a blank form. [Registration snapshot and source hashes](public/rent-stabilization/PROVENANCE.json) · [Ask HCR](https://portal.hcr.ny.gov/app/ask)

To rebuild the snapshot, install PyMuPDF and save the five source files from the registration manifest as `manhattan.pdf`, `bronx.pdf`, `brooklyn.pdf`, `queens.pdf`, and `staten-island.pdf`. Save the active building directory export to a local file. These commands use the audited edition and the original export columns.

```sh
python3 -m pip install PyMuPDF==1.27.2.3
curl --fail --get 'https://data.cityofnewyork.us/resource/kj4p-ruqc.csv' \
  --data-urlencode '$select=buildingid,boroid,housenumber,lowhousenumber,highhousenumber,streetname,zip,bin,block,lot' \
  --data-urlencode "\$where=recordstatus = 'Active' AND lifecycle = 'Building'" \
  --data-urlencode '$order=buildingid' --data-urlencode '$limit=500000' \
  --output .cache/rent-hpd.csv
npm run ingest:rent-stabilization -- --source-dir .cache/rent-pdfs --hpd-csv .cache/rent-hpd.csv
```

Compare the captured source checksums in the manifest for an exact rebuild. A newer directory export can yield a new index version. The app downloads the registration index only for this lookup.

#### Stormwater flooding

Choose **Around your block** → **Stormwater flooding** or ask “Does the City’s stormwater map show flooding around 360 Adams St, Brooklyn?” The reply maps the City’s two modeled depth bands for 2.13 inches of rainfall per hour at current sea levels. The City omitted some areas from the analysis. A point outside the published depth polygons returns “No published depth band at this pin in this scenario.”

The browser downloads one citywide snapshot on first use. A worker looks up the pin against unsimplified polygons and passes nearby display polygons to the inline map. Questions and addresses stay in the browser. Shared links leave out the exact location by default. [NYC DEP data](https://data.cityofnewyork.us/d/9i7c-xyvv) · [Provenance and attribution](public/stormwater/PROVENANCE.json)

Run the importer with Python and GeoPandas installed. The refresh command downloads the pinned, audited City Planning shapefile. The second command rebuilds the snapshot from that local copy.

```sh
npm run ingest:stormwater -- --refresh
npm run ingest:stormwater
```

Run the browser check against the production build with Playwright installed. It checks both depth bands, a pin outside the bands, the City link, offline replays, and address-sharing consent on desktop and mobile.

```sh
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-stormwater-browser.mjs
```

#### Find free Wi-Fi

Choose **Around your block** → **Find free Wi-Fi** or ask “Where can I get free Wi-Fi near 360 Adams St, Brooklyn?” The chat maps up to five reported LinkNYC kiosks within half a mile. The November 30, 2026 snapshot puts 280 Cadman Plaza West first. Results use kiosks marked live with Wi-Fi up and an observation within 24 hours of the latest feed batch. The reply shows the observation date and links to the operator for current availability. Address matching, distance ranking, and the map all run in the browser. [NYC Open Data](https://data.cityofnewyork.us/d/n6c5-95xh) · [Snapshot provenance](public/free-wifi/PROVENANCE.json) · [BetaNYC’s Wi-Fi map](https://www.beta.nyc/featured-tools/wifi/)

Run `npm run ingest:linknyc` with Python 3 and the audited CSV in `.cache/linknyc/b12.1/export.csv`. Pass `--source` to use another copy of the audited file. `--refresh` retrieves the export when the same bytes remain available and verifies the pinned SHA-256 before updating the cache.

Run the desktop and mobile check against the production build with Playwright installed.

```sh
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-free-wifi-browser.mjs
```

#### Find step-free stations

Find nearby subway and Staten Island Railway stops across all five boroughs. You can filter by line and direction. The dated MTA snapshot includes one-way access and terminal departure details. The map shows straight-line distances to station points. Use the MTA’s live status page to check elevators before traveling. [Station snapshot](public/step-free/PROVENANCE.json) · [MTA accessible stations](https://www.mta.info/accessibility/stations) · [MTA elevator status](https://www.mta.info/elevator-escalator-status)

Rebuild with Python 3 and the audited station CSV at `.cache/b13.1/stations.csv`, or pass a path to an audited copy.

```sh
npm run ingest:step-free
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-step-free-browser.mjs
```

#### Restaurant inspection grades

Search by restaurant name or street address. Nearby searches return up to five matches within half a mile. The dated NYC Health snapshot covers all five boroughs and distinguishes a published letter grade from a newer inspection, a pending grade, or a recorded closure or reopening. Each result links to its permit record in ABCEats. [Restaurant snapshot](public/restaurants/PROVENANCE.json) · [NYC Open Data inspection feed](https://data.cityofnewyork.us/d/43nn-pn8j) · [ABCEats](https://a816-health.nyc.gov/ABCEatsRestaurants/)

Rebuild with Python 3, Shapely, and the audited SODA3 CSV and borough GeoJSON. The importer defaults to `.cache/b14.1/inspections-v3.csv` and `.cache/nyc-boundaries/borough.geojson`. The snapshot is about 1.63 MB gzipped.

```sh
npm run ingest:restaurants
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-restaurants-browser.mjs
```

#### Find Open Streets

Search by NYC street address and date. The chat shows published closure hours and highlights the matching blocks on the inline map. The snapshot accounts for published citywide closures at verified NYC public schools. Other school schedules remain conditional. The December 14, 2026 snapshot covers 193 listings across all five boroughs and downloads at about 19 kB gzipped, plus shared address and map data. [Snapshot provenance](public/open-streets/PROVENANCE.json) · [NYC DOT locations and hours](https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml#locations) · [NYC Planning LION](https://data.cityofnewyork.us/d/2v4z-66xt) · [NYC Public Schools calendar](https://www.schools.nyc.gov/calendar/2026-2027-school-year-calendar)

Rebuild with Python 3.11 or later, Beautiful Soup, Pyogrio, PyProj, and Shapely. The importer checks the five December 14 captures against the provenance hashes. Store `schedule.html` and `dot-geojson.json` in `.cache/b15.1/`, `lion.zip` in `.cache/b15.2/`, and `nycps-calendar.html` and `nycps-roster.csv` in `.cache/b15.3/`. To keep the captures together, pass `--inputs /path/to/captures` with those filenames.

```sh
npm run ingest:open-streets
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-open-streets-browser.mjs
```

#### Public hearings

Ask **“What public hearings were near 360 Adams St on December 9, 2026?”** The City Record lookup shows the Brooklyn Borough President’s 6 p.m. land-use hearing, a venue pin at 209 Joralemon Street, and a link to the notice. Search by address, borough, or citywide and date. The browser searches a fixed snapshot and opens the official source without sending the search address.

The December 18, 2026 snapshot covers selected hearing notices from June 18, 2026 through January 17, 2027. To reproduce it, run `npm run ingest:public-hearings -- path/to/export.json` with the audited JSON export and the checked-in NYC address index. The importer verifies the export hash before applying reviewed venue and status updates. [City Record snapshot provenance](public/public-hearings/PROVENANCE.json)

#### Council funding in your district

Ask **“What tenant services did the Council member for 360 Adams St, Brooklyn fund in FY2027?”** The browser resolves the address to Council District 33 and cites the individual Schedule C designations, including the **$5,000** award listed for St. Nick’s Alliance. The lookup covers awards with named district Council members in the adopted FY2027 Schedule C. Use a Council member name, district number, or street address. The chat recognizes supported agency aliases from BetaNYC’s NYC Civic Dictionary. [Official Schedule C](https://council.nyc.gov/budget/schedule-c/) · [BetaNYC Civic Dictionary](https://github.com/BetaNYC/hearings-transcripts/tree/main/lexicon/civic-dictionary) · [Sources and reuse notices](public/council-funding/PROVENANCE.json)

Rebuild the local snapshots with `npm run ingest:council-funding`. Use `-- --inputs <directory>` to reuse the pinned public files listed in the importer, along with the official Council roster HTML.

#### Traffic crashes near you

Search reported 2025 motor vehicle crashes with cyclist or pedestrian injuries within half a mile of a NYC street address. Results use a dated NYPD snapshot and the published coordinates. Counts distinguish reports from people injured. Multiple crashes at the same coordinates share a numbered map pin and keep their individual source links. The 485 KB citywide snapshot loads on demand. Address and radius matching run in the browser. [NYPD crash data](https://data.cityofnewyork.us/d/h9gi-nx95) · [Snapshot provenance](public/traffic-crashes/PROVENANCE.json)

Rebuild with Python 3.11 or later and Shapely. Use the December 14 audited files in `.cache/b16.1/projected-2025.csv` and `.cache/b16.1/borough-water.geojson`, or pass `--source` and `--boundaries` with their paths. The importer checks both files against the hashes in provenance.

```sh
npm run ingest:traffic-crashes
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-traffic-crashes-browser.mjs
```

#### Find public restrooms

Find City-listed public restrooms within half a straight-line mile of a NYC address. Filter for published wheelchair access or changing tables. The on-demand 45.5 KB snapshot covers all five boroughs, and the browser uses it to rank locations, check published schedules, and display map pins and source links. Check the operator for current status. [NYC Open Data Public Restrooms](https://data.cityofnewyork.us/d/i7jb-7jku) · [Snapshot provenance](public/restrooms/PROVENANCE.json)

Rebuild with Python 3.11 or later and Shapely. The importer checks the audited `.cache/b17.1/rows-with-ids.json` and `.cache/b16.1/borough-water.geojson` against the provenance hashes. Use `--source` and `--boundaries` to pass the files explicitly.

```sh
npm run ingest:restrooms
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/check-restrooms-browser.mjs
```

#### Find a public computer

Choose **Around your block → Find a public computer** or ask “Where can I use a public computer near 360 Adams St, Brooklyn, on Saturday?” The browser ranks fixed sites within one straight-line mile and maps the closest five locations. Filter for published wheelchair access or ask for a day of the week. A day search uses clear published time ranges. Check the operator for holiday hours, fees, and computer availability. [NYC OTI inventory](https://data.cityofnewyork.us/d/sejx-2gn3) · [Snapshot provenance](public/public-computers/PROVENANCE.json)

The 2026 snapshot contains 510 sites in all five boroughs and downloads as a 35,613-byte gzip. To reproduce it from the pinned B20.1 JSON capture, run `npm run ingest:public-computers -- --source path/to/rows.json`. The importer verifies the source and snapshot hashes. [Importer](scripts/ingest-public-computers.py)

#### Park projects

Choose **Around your block → Park projects** or ask “What park projects are underway near 360 Adams St, Brooklyn?” The browser finds mapped sites within half a straight-line mile and opens on the construction phase. Choose another phase to see proposed, design, procurement, or completed projects. The results group nearby sites by project and give the published phase and construction completion estimate. A project’s estimate can cover several sites. [NYC Parks Capital Project Tracker](https://data.cityofnewyork.us/d/4hcv-tc5r) · [Snapshot provenance](public/park-projects/PROVENANCE.json)

The on-demand **126,798-byte gzip** contains 2,507 sites for 2,006 projects across all five boroughs. To rebuild it, use Python with Shapely and the three captures identified by their URLs and SHA-256 hashes in the provenance file.

```sh
python3 -m pip install shapely==2.1.2
npm run ingest:park-projects -- --tracker path/to/parks-tracker.json --boroughs path/to/boroughs.geojson --park-names path/to/park-names.json
```

#### Trash and recycling pickup

Choose **Around your block → Trash and recycling pickup** or ask for regular pickup days at a NYC street address. The lookup uses the local address index and a dated street-side route match. The map shows the published collection area, and a dated holiday notice appears above the weekly schedule when available. For an uncertain match, the official DSNY address form opens without a prefilled address. [Snapshot provenance and source downloads](public/trash-pickup/PROVENANCE.json)

Rebuild the snapshot with Python, `pyogrio`, `pyproj`, and Shapely. Download the pinned DSNY Frequencies GeoJSON, NYC Centerline CSV, and LION archive from the provenance links. The build uses the repository’s address index by default.

```sh
npm run ingest:trash-pickup -- --frequencies path/to/dsny.geojson --centerline path/to/centerline.csv --lion path/to/lion.zip
```

Run the five-borough browser check after building. Regular Chrome can open the official DSNY address form when headless Chrome receives a 403.

```sh
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  ASKNOWNYC_CHROME=/path/to/chrome ASKNOWNYC_HEADED=1 \
  node scripts/check-trash-pickup-browser.mjs
```

#### Neighborhood data and job training

Choose **Around your block → Neighborhood data and job training** or ask how a borough’s poverty rate compares with NYC overall. The [local snapshot](src/neighborhood-data/poverty-2024.json) contains selected NYC Poverty Atlas figures published by NYC Opportunity. The borough order is NYC overall, Bronx, Brooklyn, Manhattan, Queens, and Staten Island. Rates cover all ages in NYC households from 2019 through 2024, with 2020 missing. The family threshold covers two adults and two children in 2024. [Export selections and checksums](plan.md#b24--neighborhood-data-and-job-training)

The browser assigns a confirmed address to a borough using the existing NYC Planning boundaries. Share links open the same aggregate result using a public question that contains the borough and reporting year. Workforce1 opens on Jobs NYC with a fixed link. [Poverty Atlas methodology](https://povertyatlas.nyc.gov/methodology) · [Jobs NYC Workforce1](https://www.nyc.gov/employment/programs/workforce1)

Ask “How did broadband access near 360 Adams St, Brooklyn compare with NYC overall in 2024?” to see the household broadband estimate and its Census survey area on a map. The browser assigns the address locally. The share link contains the area name and year. [EquityNYC indicator](https://equity.nyc.gov/domains/empowered-residents-and-neighborhoods/broadband-access-wired-or-mobile-access) · [Audit and pinned inputs](plan.md#b24--neighborhood-data-and-job-training)

Rebuild the broadband snapshot using the audited New York Census housing ZIP, NYC Planning PUMA GeoJSON, and EquityNYC PUMA JSON. The importer uses Census housing weights and checks the results against EquityNYC.

```sh
npm run ingest:broadband -- --housing csv_hny.zip --boundaries puma-geometry.geojson --equity equity-puma.json
```

Ask “What share of retail job placements through participating workforce programs were full time?” for the local Workforce Data Portal result. Ask for a comparison across the six industries to see both shares in a table. The snapshot covers clients age 25 and older from Q1 2017 through Q2 2025. The browser loads a fixed aggregate file for this lookup. [Industry placements](https://workforcedata.nyc.gov/en/data-stories/industry-placements) · [Source audit](plan.md#b24--neighborhood-data-and-job-training)

Ask “How much Fair Student Funding did P.S. 261 in Brooklyn receive in 2024–25?” or “Show school funding near 314 Pacific St, Brooklyn.” Choose a school by name or code in the composer, or pick a result from the nearby-school list. The browser uses the same school funding snapshot for every lookup. [Source audit and coverage](plan.md#b25--public-school-funding)

Rebuild the school funding snapshot with Python, `openpyxl` and `geopandas` using the pinned [2024–25 funding workbook](https://infohub.nyced.org/docs/default-source/default-document-library/sy-2024-2025-report.xlsx) and the [School Point Locations ZIP](https://data.cityofnewyork.us/d/jfju-ynrr).

```sh
npm run ingest:school-funding -- --workbook sy-2024-2025-report.xlsx --points SchoolPoints_APS_2024_08_28.zip
```

After building, start a local preview with `npm run preview -- --host 127.0.0.1 --port 4284`. Run the headless browser checks against that preview. The school funding check opens the public NYC Public Schools report.

```sh
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  ASKNOWNYC_CHROME=/path/to/chrome \
  node scripts/check-neighborhood-data-browser.mjs

ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  ASKNOWNYC_CHROME=/path/to/chrome \
  node scripts/check-school-funding-browser.mjs
```

### District maps preview

Ask “Which City Council district covers 375 Greenwich St, Manhattan?” or choose **District maps** and try “Map Brooklyn Community Board 4.” The result opens a map under the same question field. Switch layers to see overlapping areas at a mapped point, choose any region by name, or zoom out to the citywide view.

The compact NYC Department of City Planning snapshot contains five boroughs, 59 community districts, 51 City Council districts, 78 police precincts, and 32 school districts. The shapes use DCP release 26c. NYC addresses, district names and numbers, and latitude and longitude work citywide. The map uses simplified shoreline geometry, and near-edge lookups direct readers to the publisher for exact assignment. School districts describe administrative boundaries. The browser downloads fixed same-origin files and runs the lookup without a model, third-party tiles, or a remote geocoder. [Source and build provenance](public/boundaries/PROVENANCE.json) · [BetaNYC’s Boundaries Map](https://boundaries.beta.nyc/)

```sh
npm run ingest:boundaries -- --offline
```

Use `--refresh` to fetch the latest City datasets. `ASKNOWNYC_BOUNDARIES_CACHE` and `ASKNOWNYC_BOUNDARIES_OUTPUT` override the default input cache and output paths.

### Address autocomplete

Start a question such as “What’s licensed near 375 Greenw” to open address suggestions beneath the question field. Selecting one keeps the rest of the sentence and leaves submission to the reader. Each choice shows its borough and available ZIP. A fully typed address can resolve on submit, and multiple exact matches ask the reader to choose. **See district map** and **See nearby records** switch views using the resolved point. SLAM distinguishes a recognized address outside its six districts from a covered search with zero records and can still open the district map for that location. If the address index fails to load, the suggestion panel offers a retry in place.

The address worker searches 967,870 official OTI NYC AddressPoint records in a fixed 2.67 MB compressed asset. The browser downloads it on the first address lookup and can reuse the file from cache. The URL is the same for every query. No API key, model, remote geocoder, or user address transmission is required. The index can miss new, alternate, or interpolated addresses. [Address source and provenance](public/addresses/manifest.json)

Pasted mailing addresses can include a recognized NYC postal locality, state, and ZIP. The ZIP still has to match an indexed point. A compact Queens house number can also match the City’s hyphenated form. The local postal alias table keeps 41 place names and their ZIPs from GeoNames, filtered against indexed NYC ZIPs. Rebuild it with `python3 scripts/ingest-postal-localities.py`. [GeoNames postal data](https://download.geonames.org/export/zip/readme.txt) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

```sh
npm run ingest:addresses -- --offline
```

The importer rebuilds from `.cache/addresses/oti-20260707.csv`. It checks that each packed street expands to the same address rows in order. Trash pickup depends on these positions. When replacing the file, update the dependent pickup and public hearing snapshots together. `node scripts/expand-addresses.mjs public/addresses/manifest.json` streams the original grouped TSV for offline processing. It can fetch the source when the cache is missing and requires the pinned input SHA-256. `--refresh` re-downloads and checks that same revision. `ASKNOWNYC_ADDRESSES_CACHE` and `ASKNOWNYC_ADDRESSES_OUTPUT` override the paths.

### District 311 counts

Ask **“How many 311 requests were made in Brooklyn Community District 4 in October 2026?”** The answer is **5,143**. The reply links to the same district and dates in BoardStat, the original NYC Open Data dataset, and the local snapshot provenance. If you leave out the district or month, the chat asks for it. After mapping a community district, use “the same district” to reuse it.

The December 11, 2026 BoardStat release uses NYC Planning boundary release 26c. The local snapshot covers all 59 community districts from January 2020 through November 2026. It counts 311 requests by creation month in NYC local time. Unassigned requests, Joint Interest Areas, and the incomplete December 2026 month are excluded. Multiple requests can describe the same problem. An unavailable month or district is reported separately from an explicit zero.

The browser downloads one fixed 29 KB JSON file from the site. It contains totals by district and month and runs without a model, remote query, or address lookup. BoardStat by BetaNYC is built from NYC Open Data. Its derived snapshot is shared under ODbL 1.0. [Publisher methodology](https://www.beta.nyc/boardstat/glossary.html) · [Snapshot provenance](public/boardstat/PROVENANCE.json) · [Upstream data license](public/boardstat/LICENSE.txt)

To refresh the published inputs or rebuild from a previously cached copy, use Python with DuckDB. This tooling is only needed for ingestion.

```sh
python3 -m venv .cache/boardstat-tools
.cache/boardstat-tools/bin/python -m pip install duckdb==1.4.3
.cache/boardstat-tools/bin/python scripts/ingest-boardstat.py --refresh
.cache/boardstat-tools/bin/python scripts/ingest-boardstat.py --offline
```

The importer checks the public manifest, expected aggregate size, cached SHA-256 hashes, and district IDs against the boundary snapshot. Set `ASKNOWNYC_BOARDSTAT_CACHE` or `ASKNOWNYC_BOARDSTAT_OUTPUT` to select alternate paths.

### Community board adopted budgets

Ask **“What was Brooklyn Community Board 4’s adopted budget for FY2027?”** The reply shows **$349,003**, with $256,628 for Personal Services, $31,407 for Other Than Personal Services, and $60,968 for Rent. The export, the City’s June 30, 2026 Expense Budget data, and the official FY2027 budget book agree. [BetaNYC’s board page](https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474) · [City budget book, page E-115](https://www.nyc.gov/assets/omb/downloads/pdf/adopt26/adopt26-expreso.pdf#page=118)

The browser uses one fixed snapshot from BetaNYC’s NYC Budget Explorer covering all 59 boards for FY2017–FY2027. The reply links to the NYC Open Data release for the selected fiscal year and board. The City adopts the expense budget before the fiscal year begins. The fiscal year ends June 30. Use “the same community board” to reuse the board from a current BoardStat result, a current budget reply, or a saved district map. The chat asks for the board or fiscal year when needed. Board and year selections stay on device. [Methodology](https://betanyc.github.io/New-York-City-Budget/agencies/boards.html) · [Snapshot provenance](public/community-budget/PROVENANCE.json)

Rebuild from the pinned export with Python’s standard library. The importer checks source hashes, all 59 district IDs, fiscal year and release dates, and the sum of each board’s published expense categories. Use `--offline` for the checked, cached inputs. Set `ASKNOWNYC_COMMUNITY_BUDGET_CACHE` or `ASKNOWNYC_COMMUNITY_BUDGET_OUTPUT` to select alternate paths. [Upstream license](public/community-budget/LICENSE.txt)

```sh
python3 scripts/ingest-community-budget.py --refresh
python3 scripts/ingest-community-budget.py --offline
```

### Outdoor heat

Ask **“How hot does it get in Oakland Gardens, NY?”** The warmest of the 17 sampled June–August afternoons was about **89°F** on July 6, 2020. These are modeled 3 p.m. air temperatures averaged across the neighborhood, and the samples can miss hotter days. The chat separately shows the historical outdoor heat exposure score of **2.2 out of 5** against the **3.0 NYC average** and highlights the area on the map. Type a street address for on-device suggestions and an address pin. If the address lies close to a neighborhood boundary, the app withholds the neighborhood result. Named lookups require a unique published area name. [NYC Urban Heat Portal](https://urbanheat.nyc/#/download) · [Data provenance](public/urban-heat/PROVENANCE.json)

AskNowNYC downloads byte-verified, revision-pinned CSVs directly from the publisher’s GitHub repository. Temperature questions load the extra 162 KB historical air-temperature CSV. Every browser downloads the same citywide files, independent of the question, address, or coordinates. The browser caches the CSVs locally. The hosted map contains the separately licensed NYC Department of City Planning 24c geometry. Matching, comparison, and map rendering run in the browser without remote geocoding or map tiles. [Temperature export](https://github.com/BetaNYC/nyc-urban-heat/blob/8b6489fde30d874df4e1d749f7e04fc9840e586f/public/air_temp_nta.csv) · [Geography license](public/urban-heat/LICENSE.txt)

To rebuild the geometry, use Python 3 with the versions below. The four shapefile inputs and their license are pinned by SHA-256. The script reproduces the same map from verified cached inputs with `--offline`.

```sh
python3 -m venv .cache/urban-heat-tools
.cache/urban-heat-tools/bin/python -m pip install geopandas==1.1.1 pyogrio==0.11.1 pyproj==3.7.2 shapely==2.1.2
.cache/urban-heat-tools/bin/python scripts/ingest-urban-heat.py --refresh
.cache/urban-heat-tools/bin/python scripts/ingest-urban-heat.py --offline
```

### BikeStat summonses

Ask **“How many e-bike summonses were reported in Brooklyn Community District 4 in 2025?”** The chat returns **53** and draws the 27 reported map locations over streets and bike routes. Change the vehicle filter or open the location list to see the counts behind the markers. A street address maps to its community district in the browser. Neighborhood names use the City’s community board directory, and the chat offers a district choice when a name appears in more than one district. The result covers the whole community district. BikeStat covers reported NYPD moving-violation summonses. Coordinates describe the issuing block or corner and may be grouped. The counts measure enforcement activity. [Neighborhood directory sources](src/locations/community-board-neighborhoods.json)

The pinned snapshot includes 237,322 mapped records in 59 community districts from January 2018 through September 2026. Category-specific coverage varies. The chat distinguishes zero in a covered period from an unavailable month or a partially covered year. The first full lookup loads two fixed BikeStat files totaling about 1.1 MB, plus the shared community district geometry. Each browser downloads the same files regardless of the address, district, date, or vehicle filter. The original IDs and individual records stay out of the browser assets. [BetaNYC BikeStat and methodology](https://github.com/BetaNYC/bikestat#what-betanyc-changed) · [BikeStat licenses](https://github.com/BetaNYC/bikestat#licenses) · [Snapshot provenance and City sources](public/bikestat/PROVENANCE.json)

To reproduce the snapshot, activate a Python environment with the versions below. The command checks every saved input against [the source lock](scripts/bikestat-inputs.json) and builds offline. Use `npm run ingest:bikestat -- --download` to recover missing inputs while the same bytes are publicly available. If an upstream URL has moved to a newer release, restore its original bytes from the archived input cache. Re-audit the City comparison, geography, and date coverage before updating source hashes for a new release.

```sh
python3 -m venv .cache/bikestat-tools
source .cache/bikestat-tools/bin/activate
python -m pip install pyarrow==18.1.0 shapely==2.1.2
npm run ingest:bikestat
```

To run the BikeStat release checks, build the site and provide a Playwright installation. The script checks all five boroughs against an independent NYC Open Data comparison, inspects request URLs for lookup details, and runs both desktop and touch layouts. Pass a hosted URL as the last argument to verify that release.

```sh
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/check-bikestat-browser.mjs
```

### Find food near you

Ask **“Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays?”** or choose **Find food** in the composer. The directory returns three Saturday listings within one straight-line mile of that address. Its closest listing is Next Step Community Church, which publishes 9–10:30 a.m. on the second, third, and fourth Saturdays. The reply shows a numbered map with the same locations as the list, published phone numbers, and links to NYC HRA data. You can also search inside a community district or add a weekday and a time. Check operating hours before visiting. The source does not provide a per-site verification date.

The December 12 local candidate reconciles 534 sites in BetaNYC’s Foodscape export with the 533 listings in NYC HRA’s public Food Help layer. The HRA layer governs differences. Each browser downloads the same 152 KB directory and can reuse the existing address index and map data. Lookups, distances, day and time filtering, and maps run in the browser. Unknown hours appear separately from matches. The app documents the source layer dates, coverage, and terms. [BetaNYC Foodscape](https://github.com/BetaNYC/nyc-foodscape-mcp) · [Food Help NYC](https://finder.nyc.gov/foodhelp/?mView=map) · [Snapshot provenance](public/foodscape/PROVENANCE.json)

Rebuild with Python 3 and the SHA-256-verified inputs in `.cache/foodscape`. `--download` retrieves missing files while the same pinned bytes remain available. Restore the archived extract if a live source has changed.

```sh
npm run ingest:foodscape
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/check-foodscape-browser.mjs
```

### Street trees

Choose **Street trees** or ask **“What street trees are near 360 Adams St, Brooklyn?”** The on-device lookup covers 500 feet around a NYC address in any borough. The example returns 78 confirmed street trees and seven newer plantings. The newer tree file records those seven as planted on December 4. The older planting-space file still lists their sites as empty. The reply displays a street map, a list of records, and both update dates. A zero means the snapshot has no matching records within the search radius.

The 5.41 MB compressed file contains 684,720 confirmed records and 1,873 newer plantings, with shoreline geography and named NYC Centerline streets. The browser fetches the same citywide file for every lookup. A local worker reads only the nearby tree cells and returns the relevant street lines for the map. A warmed lookup works offline while the page is open. [Snapshot provenance](public/street-trees/PROVENANCE.json) · [District 33 Stewardship Map](https://www.beta.nyc/featured-tools/district-33-street-tree-stewardship/)

Rebuild with Python 3 and `shapely==2.1.2`. The command uses cached files under `.cache` and checks every SHA-256 in the [input lock](scripts/street-trees-inputs.json). Use `--download` to restore missing inputs while their pinned bytes are still available from NYC Open Data. If a live source has changed, restore the pinned copy from the audit cache.

```sh
npm run ingest:street-trees
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/check-street-trees-browser.mjs
```

### Playgrounds

Choose **Playgrounds** or ask **“Which wheelchair-accessible playgrounds with accessible restrooms are near 360 Adams St, Brooklyn?”** Choose an address suggestion and look for five matches, led by Van Voorhees Playground at 0.60 miles. The numbered inline map matches the list below it. Use the filters to check published wheelchair access, restrooms and inclusive play elements. The search starts at one straight-line mile and can expand to two miles when there are no matches. Check the linked Parks detail page for current conditions before visiting.

Try **“Where are free playgrounds near Oakland Gardens, NY?”** for nine listed sites within a mile of the approximate neighborhood center, with Tall Oak Playground first. NYC Parks’ snapshot leaves fees unspecified. A query **in** a named neighborhood uses its mapped boundary. Where a name is ambiguous, include the borough or an address. Combined areas show the full published name. [Neighborhood map provenance](public/urban-heat/PROVENANCE.json)

The first lookup uses a 247 KB snapshot of 1,013 listings across all five boroughs, along with the map files. The citywide address index loads when a street address is needed. Questions, place matching, distances, and filters stay in the browser. Individual site links contain fixed Parks IDs. The lookup keeps unknown features separate from confirmed features and preserves both source links for co-located records with conflicting information. [NYC Parks BigApps](https://www.nycgovparks.org/bigapps) · [BetaNYC’s Playground Search](https://playgrounds.beta.nyc/) · [Snapshot provenance](public/playgrounds/PROVENANCE.json)

Rebuild with Python 3 using the audited input files in `.cache/b8.1`. The script checks the feed SHA-256 and the hash of the directory’s normalized site records. `--download` restores missing files while the pinned sources are available.

```sh
npm run ingest:playgrounds
npm run build
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/check-playgrounds-browser.mjs
```

Pass `https://asknownyc.web.app` as the script argument to replay the five-borough checks on Firebase Hosting. The live run uses regular Chrome to open the linked Parks pages.

## Rebuild the corpus

```sh
npm run ingest
npm run evaluate -- --write
npm run build
```

Ingestion fetches pinned legal data and model assets, verifies the source files, computes embeddings locally, and writes the versioned passage text, vectors, citation catalog, and manifest. Source and embedding assets are cached in `.cache/`. Set `ASKNOWNYC_UPSTREAM_CACHE` and `ASKNOWNYC_MODEL_CACHE` to reuse downloaded inputs. Set `ASKNOWNYC_DATA_DIR` to build into a separate output directory. The manifest records asset checksums and is activated after the asset files are complete. See the [rebuild and rollback steps](docs/b2-corpus.md#rebuild-and-roll-back). Refresh the benchmark report after changing the corpus or ranking implementation.

## Evaluation

```sh
npm test
npm run evaluate
npm run evaluate:new
npm run evaluate:pilot -- --split=all
```

Run the current browser acceptance check against the production build with Playwright installed separately. It runs without WebGPU and exercises Data Saver and the keyword fallback when the MiniLM download is blocked.

```sh
ASKNOWNYC_PLAYWRIGHT=/path/to/playwright/index.mjs \
  node scripts/check-deterministic-browser.mjs dist
```

Set `ASKNOWNYC_CHROME` to use an installed Chrome executable instead of Playwright’s Chromium. Set `ASKNOWNYC_MODEL_CACHE` to the directory containing the pinned MiniLM files, such as `.cache/minilm`, to add a hybrid browser run against those files over loopback.

The [100-question engineering pilot](evaluation/pilot/README.md) compares exact citation lookup, keyword-only search, vector-only search, full hybrid, and lexical-shortlist reranking. The runner uses cached MiniLM files with network access disabled. The pilot keeps evidence retrieval and answer quality as separate measurements.

The [public retrieval comparison](https://asknownyc.web.app/search-performance/) uses the original annotated questions and the same indexed legal text across search methods. The December 12 run found all 14 in-scope targets in the top five with hybrid search. The report gives the ranked citations, denominators, and coverage gaps.

The [everyday law cases](evaluation/everyday-law-questions.json) cover 20 reviewed topics across housing, work, shopping, streets, sanitation, parks, and noise. The new summaries require the controlling clauses and exceptions in the indexed snapshot. For a recognized topic, the worker can include those clauses even if a subdivision falls outside the displayed search results. The [answer tests](src/search/everyday-law.test.ts) check two phrasings per topic, the homepage law cards on Data Saver, and controls for missing and unrelated evidence. [Browser check](scripts/check-deterministic-browser.mjs)

The [30 new prompts](evaluation/new-questions.json) were frozen for a separate run. They include new topics and paraphrases and are outside the homepage examples. Of 24 prompts scored for passage retrieval, keyword search found 17 in the top five and 19 in the top ten. Hybrid found 20 in the top five and 24 in the top ten. Both catalog-only citations resolved, and all four out-of-scope prompts stopped at sources. These are historical results from a small developer-authored set. The older answer-route probes reproduce development experiments separately from the current deterministic browser check.

Earlier local inference runs retrieved the right law for off-leash hours and overnight heat but sometimes withheld the answer. Both questions now use source-backed summaries that lead with the rule and link to the controlling text. The evaluator preserves the original question set and accepts those summaries when they cite the annotated authority. Regression tests check both off-leash time windows and the owner-control requirement, the heat-season dates, and the difference between indoor and outdoor temperatures. Broader legal correctness and completeness require independent review.

## Deploy

`firebase.json` serves `dist/` through Firebase Hosting with static asset caching and SPA routing. The Search Performance page also has a static HTML entry. Use the Firebase CLI with an account that already has access to the project.

```sh
firebase login
npm run build
firebase deploy --only hosting --project asknownyc
```

## Remaining work

- Expand full text in focused, measurable releases. Add definitions and exceptions from linked sections and label the coverage of each release.
- Verify effective dates and amendments before refreshing the corpus. Record the source version supporting each answer, including cases involving amended and future-effective provisions.
- Grow the evaluation with independently reviewed legal scenarios. Score citation support, required exceptions, appropriate abstention, and answer completeness. Measure retrieval and map performance on real phones.
- Test the complete search, citation, and new-question workflows with screen readers and residents. The current interface includes keyboard navigation, loading announcements, and focus restoration.

## Development history

<details>
<summary>December 1–6, 2026 retrieval and answer updates</summary>

### Status on December 1, 2026

The November 27 snapshot has **1,095 sections with full text** and **5,630 passages**. A separate catalog has **22,637 title and citation records** across the NYC Charter, Administrative Code, and Rules. The full-text selection includes housing, sanitation, waste collection, street use, traffic, parks, noise, local government, consumer and worker protections, and business. Exact citations outside the full-text selection can open the publisher’s version through the catalog. The catalog contains reference metadata and does not supply legal passages.

The snow-clearing and window-guard summaries now come directly from the applicable clauses. The snow summary preserves the overnight pause and the frontage and frozen-pavement exceptions. The window-guard summary preserves the duty to honor a written request and the fire escape and required-exit exceptions. Off-leash hours, overnight apartment heat, park idling, and sidewalk shed permits and renewals also use source-backed summaries. A changed or missing clause withholds its summary. The reply can still show source text and publisher links.

### December 3 retrieval update

Exact citations now bring the requested subdivision to the top when it is separately indexed. When the same number refers to several laws, the reply shows the matching indexed sections and relevant publisher links. The collection panel reports full-text coverage by book. The November 27 snapshot has full text for 1,095 of the 16,694 text-bearing sections in the source indexes. See the [coverage audit and next expansion candidate](docs/b2-corpus.md).

The default remains hybrid search. When the browser reports that Data Saver is on, AskNowNYC uses the keyword index and available rule summaries without downloading MiniLM files for that question. Exact citations use the local catalog and passages without loading the semantic model or building the keyword index. [Device profile](evaluation/pilot/retrieval-device-profile.md)

### December 4 answer update

The reply can ask for a fact that changes which rule applies, such as where a vehicle was idling. Adding that detail runs a fresh search for the current question. When the evidence falls short, the reply can still show relevant sources or say there is too little evidence to answer. A legal citation outside the full-text selection can still lead to the publisher.

Known rules with verified summaries lead with the answer and put a clickable citation beside it. The historical B3 release used Qwen to check some general answers. The current app uses existing verified rules and displays sources for other questions. A verified rule can ask for a missing fact when the cited law makes it relevant. The question then includes a citation that opens and highlights the legal text. A genuine clause can still be incomplete or inapplicable to a particular situation. The [B3 evaluation](evaluation/b3/README.md#source-conditions-and-clarifications) records answer, clarification, and abstention outcomes separately from retrieval.

### December 5 accuracy update

Questions that name a section or subdivision now keep answer evidence within that citation. The reply can withhold an answer when the named text does not resolve the question. Reviewed summaries account for off-leash location exclusions, the conditions that limit overnight heat, and the notice required for a private-driveway tow. Window-guard answers withhold conclusions about explicitly one- or two-unit buildings when the retrieved law concerns multiple dwellings. [Accuracy checks and replay instructions](evaluation/b3/README.md#accuracy-and-continuation-check)

One reviewed follow-up carries a cited condition into the next local search. For the electronics collection fee rule, the app can apply a clear reply to the exact verified clause. If the reader's reply leaves the agreement or eligibility uncertain, the app preserves those conditions or withholds a conclusion. Broader legal coverage still needs independent review.

### December 6 answer update

The app now has source-backed summaries for cash bill denominations, public drinking at permitted events, and the replacement deadline for a defective carbon monoxide detector. Answers can cite the precise paragraph when their highlight is within a single paragraph of a combined passage. The weekend-repair follow-up applies a verified distance to the law’s threshold and withholds a conclusion when the distance is uncertain. [Fresh browser results and replay](evaluation/b3/README.md#december-6-fresh-holdout)

A broader browser evaluation covers everyday questions involving housing notices, parking exceptions, noise, sanitation, and consumer and workplace rules. For reviewed scenarios the app can ask for one controlling fact and attach the exact clause before the reader responds. It checks the supplied detail against the verified rule and withholds conclusions that it cannot verify. [Everyday-question evaluation](evaluation/b3/README.md#everyday-questions-and-exceptions)

</details>
