import { billsProvenance } from './council-bills/query';
import { contractsProvenance } from './city-contracts/query';
import { awardsProvenance } from './city-awards/query';
import { trackerProvenance } from './accountability/query';
import { useState } from 'react';
import { clearPublicDownloads } from './search/public-cache';
import type { CorpusMetadata } from './search/types';
import { usesBundledSnapshots } from './platform';

export function CoverageDetails({ metadata, base = '/' }: { metadata?: CorpusMetadata; base?: string }) {
  return (
    <>
      <p>The full-text collection covers selected parts of the NYC Charter, Administrative Code, and Rules of the City of New York. Topics include tenant rights, parking and traffic, sanitation, worker rights, parks, noise, city government, and business. The snapshot may omit relevant laws, amendments, definitions, and exceptions.</p>
      {metadata && <p>{metadata.sectionCount.toLocaleString('en-US')} sections with full text across {metadata.passageCount.toLocaleString('en-US')} passages. Snapshot dated <time dateTime={metadata.versionDate}>{metadata.versionDate}</time>. Index version <code>{metadata.version}</code>.</p>}
      {metadata?.catalogCount ? <p>A separate catalog links to {metadata.catalogCount.toLocaleString('en-US')} sections and headings at the publisher, including entries outside the full-text collection.</p> : null}
      {metadata && <ul className="corpus-list">{metadata.corpora.map(corpus => <li key={corpus.id}>
        <strong>{corpus.name}</strong> · {corpus.selectedSections.toLocaleString('en-US')}{corpus.eligibleSections === undefined ? '' : ` of ${corpus.eligibleSections.toLocaleString('en-US')}`} sections with full text. {corpus.currentThrough.replace(/,$/, '.')}
      </li>)}</ul>}
      <p>BetaNYC converted the publisher’s XML and derived citations from headings. The conversion can flatten tables and paragraphs. AskNowNYC independently selected and split the text for search. BetaNYC licenses its software under MIT. Its data-use notices link to the Code Library for terms on the underlying publications. <a href="https://github.com/BetaNYC/nyc-charter-laws-rules" target="_blank" rel="noreferrer">BetaNYC</a> · <a href="https://codelibrary.amlegal.com/codes/newyorkcity/latest/overview" target="_blank" rel="noreferrer">American Legal Publishing</a></p>
      <p><a href={`${base}data/BETANYC-DATA-SOURCES.json`} target="_blank" rel="noreferrer">Upstream provenance and data-use notices</a> · <a href={`${base}data/BETANYC-LICENSE.txt`} target="_blank" rel="noreferrer">Upstream software license</a></p>
    </>
  );
}

function DownloadSettings() {
  const [status, setStatus] = useState('');
  async function clear() {
    setStatus('Clearing…');
    try {
      await clearPublicDownloads();
      setStatus('Saved downloads cleared. Your watchlist is unchanged.');
    } catch {
      setStatus('This browser couldn’t clear all saved downloads. Your watchlist is unchanged.');
    }
  }

  return <>
    <p>AskNowNYC saves public downloads for reuse when your browser allows it. Clearing them keeps your watchlist, current results and the browser’s own web cache. You may need to download files again.</p>
    <button className="text-button" type="button" disabled={status === 'Clearing…'} onClick={clear}>Clear saved downloads</button>
    <p role="status">{status}</p>
  </>;
}

export function AboutDetails({ metadata, benchmarkHref, base = '/' }: { metadata?: CorpusMetadata; benchmarkHref: string; base?: string }) {
  return (
    <div className="about-details">
      <h3>On-device law search</h3>
      <p>Search for NYC laws by question or citation. Reviewed rules can give a short answer with a link to the exact clause, or ask for a fact the rule depends on. If the app can’t verify an answer, it shows any related laws it finds.</p>

      <h3>What we tested</h3>
      <p>The retrieval benchmark checks whether search finds the expected law. Our separate answer checks passed 40 everyday law phrasings, 22 tenant-rights cases, and 36 parking, sanitation, and worker-rights cases on the final builds. The last suite included 24 direct answers, six follow-ups that resolved with the missing fact, and six cases where the app correctly withheld a conclusion. These developer-authored checks cover a sample of questions. <a href={benchmarkHref}>Retrieval benchmark questions and scores</a></p>

      <h3>Corpus and coverage</h3>
      <CoverageDetails metadata={metadata} base={base} />

      <h3>Privacy and downloads</h3>
      {usesBundledSnapshots()
        ? <p>Questions, follow-up details, and addresses stay on this iPhone. The guest app has no accounts, analytics, or question history. It includes public snapshots for offline lookups. Some publisher data and source links need a connection.</p>
        : <p>Questions, follow-up details, and addresses stay in your browser. AskNowNYC has no accounts, analytics, or question history. It downloads public files to search and display laws, maps, and other datasets. Opening a source link takes you to the publisher.</p>}
      <DownloadSettings />
      <p>Follow a building to save its public building ID and dated permit or HPD details in this browser’s IndexedDB. The ID can identify the building. Anyone using this browser profile can see your watchlist. Open My watchlist to unfollow a building or clear the list. Clearing site data or ending a private session can erase it. Watchlists don’t sync, send alerts or travel with shared links.</p>
      <p>Share builds a result link in your browser. Recipients can read the included question and run it against the current snapshots. You choose whether a link includes an exact location.</p>

      <h3>Neighborhood activity</h3>
      <p>Find mapped liquor and cannabis records, outdoor dining, and permitted street events around an address in six districts covered by BetaNYC’s Street License and Activity Map. Citywide, a separate NYC Open Data snapshot adds active DCWP premises licenses and issued DOT outdoor dining licenses. Check the linked records for current status. <a href="https://slam.beta.nyc/about/" target="_blank" rel="noreferrer">BetaNYC’s SLAM coverage</a> · <a href={`${base}neighborhood/CITY-LICENSES-PROVENANCE.json`} target="_blank" rel="noreferrer">Citywide license data</a></p>

      <h3>After-hours construction</h3>
      <p>Choose After-hours construction under Around your block to look up issued DOB NOW permit windows by address and date. The browser searches a dated citywide snapshot. Check DOB for current status. <a href="https://www.nyc.gov/assets/buildings/html/active-after-hour-variance.html" target="_blank" rel="noreferrer">DOB live variance map</a> · <a href={`${base}after-hours/PROVENANCE.json`} target="_blank" rel="noreferrer">Permit snapshot coverage</a></p>

      <h3>Stormwater flooding</h3>
      <p>Check the City’s modeled stormwater depth bands around a street address in any borough. The browser downloads one citywide snapshot and performs the lookup locally. The map describes a rainfall scenario, and some areas were excluded from the model. <a href={`${base}stormwater/PROVENANCE.json`} target="_blank" rel="noreferrer">Stormwater snapshot coverage</a></p>

      <h3>Find free Wi-Fi</h3>
      <p>Find nearby LinkNYC kiosks in all five boroughs using a dated NYC Office of Technology and Innovation snapshot. The lookup runs in your browser and shows when Wi-Fi was last reported up. <a href="https://link.nyc/find-a-link.html" target="_blank" rel="noreferrer">LinkNYC locator</a> · <a href={`${base}free-wifi/PROVENANCE.json`} target="_blank" rel="noreferrer">LinkNYC snapshot coverage</a> · <a href="https://www.beta.nyc/featured-tools/wifi/" target="_blank" rel="noreferrer">BetaNYC’s Wi-Fi map</a></p>

      <h3>Find step-free stations</h3>
      <p>Find nearby subway or Staten Island Railway stations in all five boroughs. The browser filters a dated MTA snapshot by line and direction, then maps the results. Distances are straight-line estimates to the station. Check the MTA for current elevator status. <a href="https://www.mta.info/accessibility/stations" target="_blank" rel="noreferrer">MTA accessible station guide</a> · <a href={`${base}step-free/PROVENANCE.json`} target="_blank" rel="noreferrer">MTA snapshot coverage</a> · <a href="https://github.com/BetaNYC/mta-mcp" target="_blank" rel="noreferrer">BetaNYC’s MTA tool</a></p>

      <h3>Open Streets</h3>
      <p>Find nearby Open Streets by address and date. See published closure hours, school-day conditions, and mapped blocks across all five boroughs. <a href="https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml#locations" target="_blank" rel="noreferrer">NYC DOT locations and hours</a> · <a href={`${base}open-streets/PROVENANCE.json`} target="_blank" rel="noreferrer">Open Streets snapshot coverage</a></p>
      <h3>City Council bill tracker</h3>
      <p>Look up citywide Council introductions from 2024–2026 and read the actions behind the bill’s status. A dated catalog downloads once and searches on your device. Shared links carry only the public matter ID. <a href={billsProvenance} target="_blank" rel="noreferrer">Coverage and provenance</a></p>
      <h3>City contract opportunities</h3>
      <p>Search City Record solicitation notices across NYC by bid ID, topic, or agency. Borough filters use verified work areas. The browser searches a dated snapshot and shares only the public notice ID. Check PASSPort or the issuing agency for current status. <a href={contractsProvenance} target="_blank" rel="noreferrer">Coverage and provenance</a></p>
      <h3>City contract awards</h3>
      <p>Look up who won a City bid and the amount listed in the City Record. The browser searches a 2026 snapshot of award and intent notices and connects verified awards to their bids. Borough filters use reviewed work areas. <a href={awardsProvenance} target="_blank" rel="noreferrer">Coverage and provenance</a></p>
      <h3>NYC Government Accountability Tracker</h3>
      <p>Look up proposals to change City reports or advisory boards. AskNowNYC adapted <a href="https://github.com/BetaNYC/hearings-transcripts" target="_blank" rel="noreferrer">NYC hearing and meeting transcripts</a> © 2026 BetaNYC, a project of the Fund for the City of New York, under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. We reorganized the index and added agenda summaries and Council actions. Machine transcripts and speaker labels are unofficial. City records and testimony have separate terms. <a href={trackerProvenance} target="_blank" rel="noreferrer">Sources and coverage</a></p>
      <h3>Public hearings</h3>
      <p>Look up published hearing notices by NYC address or borough and date. The browser searches a dated City Record snapshot and maps verified venues. Check the official notice for participation details and schedule changes. <a href="https://a856-cityrecord.nyc.gov/Section" target="_blank" rel="noreferrer">City Record Online</a> · <a href={`${base}public-hearings/PROVENANCE.json`} target="_blank" rel="noreferrer">Hearing snapshot coverage</a></p>
      <h3>Council funding in your district</h3>
      <p>Find adopted FY2027 Council designations by address, district, or member. The browser uses an on-device selection from BetaNYC’s NYC Civic Dictionary to recognize agency names, older acronyms, and Council member spellings. <a href="https://github.com/BetaNYC/hearings-transcripts/tree/main/lexicon/civic-dictionary" target="_blank" rel="noreferrer">BetaNYC Civic Dictionary · CC BY 4.0</a> · <a href={`${base}council-funding/PROVENANCE.json`} target="_blank" rel="noreferrer">Award and terminology sources</a></p>
      <h3>City capital funding</h3>
      <p>Look up FY2027 Council capital additions across all five boroughs. Results link to the budget page for the record and map independently verified sites. The figures show budgeted funding. AskNowNYC adapts the checked table from <a href="https://github.com/BetaNYC/New-York-City-Budget" target="_blank" rel="noreferrer">BetaNYC’s NYC Budget project</a>. <a href={`${base}capital-funding/PROVENANCE.json`} target="_blank" rel="noreferrer">Sources and coverage</a> · <a href={`${base}capital-funding/BETANYC-LICENSE.txt`} target="_blank" rel="noreferrer">BetaNYC license</a></p>
      <h3>Capital funding timelines</h3>
      <p>Compare the May and September 2026 OMB capital plans by budget line and find projects in the City Planning directory. The reply cites adopted Council funding separately from planned commitments and identifies verified sites or published map points. <a href={`${base}capital-timeline/PROVENANCE.json`} target="_blank" rel="noreferrer">Sources and coverage</a></p>
      <h3>Capital project spending</h3>
      <p>Look up the City’s reported capital spending by project, public ID, or NYC address. Results use the September 2026 dashboard and show the underlying financial data date. Maps use verified sites or published Planning points. <a href={`${base}capital-spending/PROVENANCE.json`} target="_blank" rel="noreferrer">Sources and coverage</a></p>
      <h3>Traffic crashes near you</h3>
      <p>Find 2025 NYPD reports of cyclist or pedestrian injuries within half a mile of an address in any borough. The browser searches a dated snapshot and groups crashes recorded at the same map point. <a href="https://data.cityofnewyork.us/d/h9gi-nx95" target="_blank" rel="noreferrer">NYPD collision reports</a> · <a href={`${base}traffic-crashes/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>

      <h3>Find public restrooms</h3>
      <p>Find City-listed public restrooms near an address in any borough. The browser filters for published wheelchair access and changing tables and shows the source schedule. Check the facility for current availability. <a href="https://data.cityofnewyork.us/d/i7jb-7jku" target="_blank" rel="noreferrer">NYC Open Data Public Restrooms</a> · <a href={`${base}restrooms/PROVENANCE.json`} target="_blank" rel="noreferrer">Restroom snapshot coverage</a></p>

      <h3>Find a public computer</h3>
      <p>Find City-listed computer centers near a NYC street address. Results show published hours, reported wheelchair access, and operator links for entry and fees. The browser searches a dated inventory of fixed sites in all five boroughs. <a href="https://data.cityofnewyork.us/d/sejx-2gn3" target="_blank" rel="noreferrer">NYC Open Data computer centers</a> · <a href={`${base}public-computers/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>
      <h3>Find a place to sit</h3>
      <p>Search DOT-listed public seating across all five boroughs and filter for benches with a back. The browser ranks nearby points by straight-line distance and labels seats whose type or installation is unverified. Inspired by <a href="https://www.beta.nyc/mapping-for-equity/" target="_blank" rel="noreferrer">BetaNYC’s Mapping for Equity</a>. <a href="https://data.cityofnewyork.us/d/esmy-s8q5" target="_blank" rel="noreferrer">NYC Open Data Seating Locations</a> · <a href={`${base}public-seating/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>

      <h3>Park projects</h3>
      <p>Find nearby NYC Parks projects in any borough and see the published phase and completion estimate. The browser searches a dated snapshot and maps project sites within half a mile. <a href="https://data.cityofnewyork.us/d/4hcv-tc5r" target="_blank" rel="noreferrer">NYC Parks Capital Project Tracker</a> · <a href={`${base}park-projects/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>

      <h3>Trash and recycling pickup</h3>
      <p>Check regular DSNY pickup days by street address and see confirmed holiday changes. The browser uses public street-side route data from all five boroughs. For an unclear route or the latest schedule, check the official DSNY lookup. <a href="https://www.nyc.gov/assets/dsny/forms/collection-schedule" target="_blank" rel="noreferrer">DSNY address lookup</a> · <a href={`${base}trash-pickup/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>

      <h3>Alternate-side parking</h3>
      <p>Check scheduled citywide suspensions or look up published street-cleaning signs by block. Sign coverage is limited, especially on Staten Island. Check the posted signs and NYC311 for changes. <a href="https://portal.311.nyc.gov/article/?kanumber=KA-01011" target="_blank" rel="noreferrer">NYC311 status and guidance</a> · <a href={`${base}alternate-parking/PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot coverage</a></p>

      <h3>Restaurant inspection grades</h3>
      <p>Find restaurants by public name or near an address in any borough. The browser searches a dated NYC Health snapshot and shows published grades and inspection dates, including recorded pending grades, closures, and reopenings. Records with validated coordinates appear on the map. <a href="https://a816-health.nyc.gov/ABCEatsRestaurants/" target="_blank" rel="noreferrer">NYC Health’s ABCEats</a> · <a href={`${base}restaurants/PROVENANCE.json`} target="_blank" rel="noreferrer">Restaurant snapshot coverage</a></p>

      <h3>Building records</h3>
      <p>Check open housing records for one building using dated NYC HPD data. Address matching and counts run in your browser. Open HPD Online to check for updates. <a href={`${base}building-records/PROVENANCE.json`} target="_blank" rel="noreferrer">HPD snapshot coverage</a> · <a href="https://www.beta.nyc/featured-tools/tenants-map/" target="_blank" rel="noreferrer">BetaNYC Tenants Map</a></p>
      <p>Search 2026 construction permits by address or type of work. Sharing sends an editable question unless you choose to reveal the exact permit and its building. The browser compares available citywide DOB snapshots on this device. Older permits and some permit classes are outside the snapshot. <a href={`${base}permit-history/PROVENANCE.json`} target="_blank" rel="noreferrer">Permit history coverage</a></p>
      <p>Look up a building in the Rent Guidelines Board’s published rent-stabilized building lists. Ask HCR about an individual apartment. <a href={`${base}rent-stabilization/PROVENANCE.json`} target="_blank" rel="noreferrer">Registration snapshot coverage</a></p>
      <p>The contract timeline covers the HRA office lease at 375 Pearl St, Manhattan. It compares two dated Checkbook views and the payments under the original contract ID. The lookup uses a fixed download and runs in your browser.</p>

      <h3>District maps</h3>
      <p>Look up an address or district and switch among five mapped layers covering boroughs, community districts, City Council districts, police precincts, and school districts. School district boundaries describe administrative areas. Use the linked official sources for boundary decisions and school assignments. <a href={`${base}boundaries/PROVENANCE.json`} target="_blank" rel="noreferrer">Boundary sources</a> · <a href="https://boundaries.beta.nyc/" target="_blank" rel="noreferrer">BetaNYC’s Boundaries Map</a></p>

      <h3>Outdoor heat</h3>
      <p>Compare a neighborhood’s outdoor heat exposure with the citywide average. Temperature questions can also show modeled 3 p.m. air temperatures in °F for sampled summer afternoons from 2013 to 2023. Those readings are historical neighborhood estimates. The browser downloads the same public data for every location. <a href="https://urbanheat.nyc/" target="_blank" rel="noreferrer">NYC Urban Heat Portal</a> · <a href={`${base}urban-heat/PROVENANCE.json`} target="_blank" rel="noreferrer">Heat data and methods</a></p>

      <h3>Neighborhood data and job training</h3>
      <p>Compare all-ages NYC poverty rates across all five boroughs and citywide from 2019 through 2024. The Atlas excluded 2020 for data quality. The snapshot also includes the 2024 threshold for two adults and two children. An address can select a borough on your device. Workforce1 opens on Jobs NYC. <a href="https://povertyatlas.nyc.gov/data-tool" target="_blank" rel="noreferrer">NYC Poverty Atlas</a> · <a href="https://www.nyc.gov/employment/programs/workforce1" target="_blank" rel="noreferrer">Jobs NYC Workforce1</a></p>
      <p>Compare 2024 household broadband subscriptions across 55 NYC Census survey areas and citywide. Estimates include wired broadband or a cellular data plan. The address lookup and map run in your browser. <a href="https://equity.nyc.gov/domains/empowered-residents-and-neighborhoods/broadband-access-wired-or-mobile-access" target="_blank" rel="noreferrer">EquityNYC broadband</a> · <a href="https://www.census.gov/programs-surveys/acs/microdata/access.2024.html" target="_blank" rel="noreferrer">U.S. Census Bureau · 2024 ACS data</a></p>
      <p>See full-time and part-time job placement shares for six industries among clients age 25 and older in the Workforce Data Portal study, from Q1 2017 through Q2 2025. <a href="https://workforcedata.nyc.gov/en/data-stories/industry-placements" target="_blank" rel="noreferrer">Workforce Data Portal · Industry placements</a></p>
      <p>Look up a NYC public school’s 2024–25 Fair Student Funding allocation by name, code, or nearby address. <a href="https://infohub.nyced.org/reports/government-reports/report-on-fair-student-funding/" target="_blank" rel="noreferrer">NYC Public Schools · Fair Student Funding reports</a></p>

      <h3>District 311 counts</h3>
      <p>Look up monthly 311 service request counts for all 59 community districts from January 2020 through November 2026. Counts use the month each request was created. Multiple requests can describe the same underlying problem. <a href="https://www.beta.nyc/boardstat/glossary.html" target="_blank" rel="noreferrer">BoardStat definitions</a> · <a href={`${base}boardstat/PROVENANCE.json`} target="_blank" rel="noreferrer">311 snapshot coverage</a></p>

      <h3>Community board budgets</h3>
      <p>Look up the adopted expense budget for any of the 59 community boards for fiscal years 2017 through 2027. The result shows the breakdown available for that board and fiscal year and links to the source. <a href="https://betanyc.github.io/New-York-City-Budget/agencies/boards.html" target="_blank" rel="noreferrer">BetaNYC’s Community Board Budget Explorer</a> · <a href={`${base}community-budget/PROVENANCE.json`} target="_blank" rel="noreferrer">Budget snapshot coverage</a></p>

      <h3>BikeStat summonses</h3>
      <p>Look up reported NYPD moving-violation summonses by NYC address, neighborhood, or community district. BikeStat shows totals for the whole district and maps the reported issuing blocks or corners for a calendar month or year. The local snapshot spans January 2018 through September 2026, with shorter coverage for newer vehicle categories. <a href="https://bikestat.beta.nyc/" target="_blank" rel="noreferrer">BetaNYC BikeStat</a> · <a href="https://www.nyc.gov/site/communityboards/about/the-boroughs.page" target="_blank" rel="noreferrer">NYC community board neighborhood listings</a> · <a href={`${base}bikestat/PROVENANCE.json`} target="_blank" rel="noreferrer">BikeStat data and coverage</a></p>

      <h3>Find food near you</h3>
      <p>Find listed food pantries and community kitchens near a NYC address or in a community district. The directory uses BetaNYC’s Foodscape release and published NYC HRA records from all five boroughs. Check published schedules with the site before visiting. The same directory and map files load for every search. <a href="https://finder.nyc.gov/foodhelp/?mView=map" target="_blank" rel="noreferrer">Food Help NYC</a> · <a href={`${base}foodscape/PROVENANCE.json`} target="_blank" rel="noreferrer">Food directory data and coverage</a></p>

      <h3>Street trees</h3>
      <p>Explore NYC Parks street-tree records within 500 feet of an address in any of the five boroughs. The browser separates confirmed trees from newer plantings using two dated Parks datasets. The first lookup downloads the same 5.41 MB citywide file for every address. <a href="https://www.beta.nyc/featured-tools/district-33-street-tree-stewardship/" target="_blank" rel="noreferrer">District 33 Street Tree Stewardship Map</a> · <a href={`${base}street-trees/PROVENANCE.json`} target="_blank" rel="noreferrer">Tree data and coverage</a></p>

      <h3>Playgrounds</h3>
      <p>Find NYC Parks playgrounds by address or mapped neighborhood in any of the five boroughs. Search within a named area or near its approximate center. Filter for published wheelchair access, public restrooms, and inclusive play features. Distances are straight-line estimates. The browser uses citywide snapshots for each lookup. Inspired by <a href="https://playgrounds.beta.nyc/" target="_blank" rel="noreferrer">BetaNYC’s Playground Search</a>. <a href="https://www.nycgovparks.org/facilities/playgrounds" target="_blank" rel="noreferrer">NYC Parks directory</a> · <a href="https://data.cityofnewyork.us/d/buk3-3qpr" target="_blank" rel="noreferrer">Parks sites on NYC Open Data</a> · <a href={`${base}playgrounds/PROVENANCE.json`} target="_blank" rel="noreferrer">Playground snapshot coverage</a></p>

      <h3>Address suggestions</h3>
      <p>Suggestions can appear as you type a street address inside a question. The first address lookup downloads a 2.67 MB citywide NYC AddressPoint index. Matching runs in your browser. New, alternate, or interpolated addresses may be missing. Postal locality aliases use GeoNames data under CC BY 4.0. <a href={`${base}addresses/manifest.json`} target="_blank" rel="noreferrer">NYC AddressPoint source and coverage</a> · <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>

      <h3>Legal notice</h3>
      <p>AskNowNYC is an independent experimental prototype. It does not provide legal advice and is not an official NYC service. Check the linked legal publication for the full, current text before relying on a rule.</p>
    </div>
  );
}
