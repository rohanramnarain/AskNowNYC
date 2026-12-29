import { annualExample, decemberExample, isAccountabilityQuestion, reversalExample, trackerIndex, trackerProvenance, trackerSource } from '../accountability/query';
import { isOpenStreetsQuestion, openStreetsAddressPrompt, openStreetsCenterlines, openStreetsDatePrompt, openStreetsDraft, openStreetsExample, openStreetsSource } from '../open-streets/query';
import { isFreeWifiQuestion, wifiAddressPrompt, wifiDataset, wifiDraft, wifiExample, wifiLocator } from '../free-wifi/query';
import { abcEats, isRestaurantQuestion, restaurantDataset, restaurantDraft, restaurantExample, restaurantNameExample, restaurantPrompt } from '../restaurants/query';
import { crashAddressPrompt, crashDataset, crashDraft, crashExample, crashQuestion, isTrafficCrashQuestion } from '../traffic-crashes/query';
import { isRestroomQuestion, restroomAddressPrompt, restroomDataset, restroomDraft, restroomExample, restroomLocator, restroomQuestion } from '../restrooms/query';
import { depGardenMap, isRainGardenQuestion, rainGardenAddressPrompt, rainGardenData, rainGardenDraft, rainGardenExample, rainGardenQuestion } from '../rain-gardens/query';
import { computerAddressPrompt, computerDataset, computerDraft, computerExample, computerQuestion, isPublicComputerQuestion } from '../public-computers/query';
import { isParkProjectQuestion, parkProjectAddressPrompt, parkProjectDataset, parkProjectDraft, parkProjectExample, parkProjectQuestion, parkProjectTracker } from '../park-projects/query';
import { christmasPickupExample, isTrashPickupQuestion, officialPickupLookup, pickupAddressPrompt, pickupDataset, pickupDraft, pickupExample } from '../trash-pickup/query';
import { isAlternateParkingQuestion, parkingAddressPrompt, parkingBlockExample, parkingCalendar, parkingDatePrompt,
  parkingDraft, parkingHolidayExample, parkingSigns } from '../alternate-parking/query';
import { isPublicSeatingQuestion, seatingAddressPrompt, seatingDataset, seatingDraft, seatingExample,
  seatingMap, seatingProvenance, seatingQuestion } from '../public-seating/query';

import { cityRecordDataset, cityRecordSite, hearingsDatePrompt, hearingsDraft, hearingsExample, hearingsPlacePrompt, isPublicHearingsQuestion } from '../public-hearings/query';
import { timepointExample, timepointSource } from '../bus-performance/timepoint-query';
import { b41Explorer, busExample, busMonthlyExample, busRoutePrompt, busSpeedSource, isBusPerformanceQuestion } from '../bus-performance/query';
import { civicDictionarySource } from '../civic-dictionary';
import { councilFundingDraft, councilFundingExample, councilFundingPlacePrompt, councilSchedule, isCouncilFundingQuestion } from '../council-funding/query';
import { capitalAddressDraft, capitalBoroughExample, capitalBudgetSource, capitalDataset, capitalExample, capitalProvenance,
  isCapitalFundingQuestion } from '../capital-funding/query';
import { isCapitalTimelineQuestion, timelineAddressDraft, timelineDataset, timelineExample, timelineLibraryExample,
  timelinePlanningSource, timelineProvenance } from '../capital-timeline/query';
import { bronxSpendingQuestion, isCapitalSpendingQuestion, mckinleySpendingQuestion, spendingAddressDraft,
  spendingFiscalDataset, spendingProjectDataset, spendingProvenance } from '../capital-spending/query';

import { betaNYCCouncil, billExample, billsProvenance, billsSource, isCouncilBillQuestion, stalledBillExample } from '../council-bills/query';
import { cityRecordTool, contractsExample, contractsExtensionExample, contractsProvenance, contractsTopicExample,
  isCityContractQuestion, passportSearch } from '../city-contracts/query';
import { awardsAgencyExample, awardsExample, awardsNewBidExample, awardsProvenance, isCityAwardQuestion } from '../city-awards/query';

export const snapshotMapTools = {
  'capital-spending': {
    id: 'operations.capital_spending', area: 'capital-spending', label: 'See what the City has spent on a capital project', guideLabel: 'Capital project spending',
    coverage: 'September 2026 NYC Capital Projects Dashboard records across all five boroughs, with maps where a location is available.',
    sources: [{ label: 'City project budget and spending', url: spendingProjectDataset }, { label: 'City spending by fiscal year', url: spendingFiscalDataset }],
    currency: { label: 'Capital spending snapshot', url: spendingProvenance },
    requiredFacts: [{ fact: 'Capital project, street address, or public FMS project ID', prompt: 'Which capital project, NYC address, or public FMS ID should I check?' }],
    resultKind: 'capital-spending', examples: [mckinleySpendingQuestion, bronxSpendingQuestion],
    suggestions: [
      { question: mckinleySpendingQuestion, keywords: 'McKinley Park Library BPL LBM27MPOH overhaul reported spending' },
      { question: bronxSpendingQuestion, keywords: 'NYPL Bronx Library DCAS E21-0006 FY2026 project spending' },
      { question: spendingAddressDraft, keywords: 'reported spending capital projects near address map' },
    ],
    alternatePhrasings: ['Show FY2026 capital spending on FMS project DCAS / E21-0006.'],
    shareDraft: mckinleySpendingQuestion, shareNeedsAddress: false, matches: isCapitalSpendingQuestion,
    composer: {
      label: 'Capital project spending', submit: 'Check project spending', pending: 'Checking the City’s spending snapshot…',
      examplesLabel: 'Suggested capital spending questions', placeholder: mckinleySpendingQuestion,
      help: 'Search reported spending by project, public FMS ID or NYC address.',
    },
    loadError: 'The capital spending data couldn’t load. Connect once to download the public snapshot.',
  },
  'capital-timeline': {
    id: 'omb.capital_timeline', area: 'capital-timeline', label: 'Track a capital project’s funding timeline', guideLabel: 'Capital funding timeline',
    coverage: 'Two 2026 OMB capital plans across all five boroughs, with a City Planning project directory and published locations.',
    sources: [{ label: 'OMB Capital Commitment Plan', url: timelineDataset }, { label: 'City Planning project directory', url: timelinePlanningSource }],
    currency: { label: 'Capital timeline snapshot', url: timelineProvenance },
    requiredFacts: [{ fact: 'Capital project, street address, or budget line', prompt: 'Which project, NYC address, or budget line should I check?' }],
    resultKind: 'capital-timeline', examples: [timelineExample, timelineLibraryExample],
    suggestions: [
      { question: timelineExample, keywords: 'OMB capital commitment plan funding timeline P D018 May September changes' },
      { question: timelineLibraryExample, keywords: 'McKinley Park Library capital funding timeline planned commitments renovation' },
      { question: timelineAddressDraft, keywords: 'find nearby projects capital funding timeline street address map' },
    ],
    alternatePhrasings: ['Compare capital commitment plans for P D018.'],
    shareDraft: timelineExample, shareNeedsAddress: false, matches: isCapitalTimelineQuestion,
    composer: {
      label: 'Track a capital project’s funding timeline', submit: 'Compare capital plans', pending: 'Checking two OMB capital plans…',
      examplesLabel: 'Suggested capital timeline questions', placeholder: timelineExample,
      help: 'Compare planned commitments by budget line or find a capital project by name or NYC address.',
    },
    loadError: 'The capital timeline snapshots couldn’t load. Connect once to download the public data.',
  },
  'capital-funding': {
    id: 'council.capital_funding', area: 'capital-funding', label: 'Find City capital funding', guideLabel: 'City capital funding',
    coverage: 'FY2027 Council capital additions across all five boroughs, with pins for verified sites.',
    sources: [{ label: 'Council adopted budget', url: capitalBudgetSource }, { label: 'NYC Open Data', url: capitalDataset }],
    currency: { label: 'Council capital funding snapshot', url: capitalProvenance },
    requiredFacts: [{ fact: 'Project, borough, agency, sponsor, Council Sub ID, or verified street address',
      prompt: 'Which capital project, agency, or area should I check?' }],
    resultKind: 'capital-funding', examples: [capitalExample, capitalBoroughExample],
    suggestions: [
      { question: capitalExample, keywords: 'McKinley Park Library renovation BPL Brooklyn LB CC0719' },
      { question: capitalAddressDraft, keywords: 'city capital funding street address capital budget capital project location' },
      { question: capitalBoroughExample, keywords: 'Queens Borough Public Library capital funding' },
    ],
    alternatePhrasings: ['Show City capital funding record LB CC0719.'],
    shareDraft: capitalExample, shareNeedsAddress: false, matches: isCapitalFundingQuestion,
    composer: {
      label: 'Find City capital funding', submit: 'Find capital funding', pending: 'Checking the Council capital budget…',
      examplesLabel: 'Suggested City capital funding questions', placeholder: capitalExample,
      help: 'Search by project name, borough, agency, sponsor, or Council Sub ID. Try a street address for a verified project site.',
    },
    loadError: 'The Council capital funding snapshot couldn’t load. Connect once to download the catalog.',
  },
  'city-contracts': {
    id: 'dcas.contract_opportunities', area: 'city-contracts', label: 'Find City contract opportunities', guideLabel: 'City contract opportunities',
    coverage: 'City Record solicitation notices across NYC, with borough filters for verified work areas.',
    sources: [{ label: 'City Record Open Data', url: cityRecordDataset }, { label: 'PASSPort', url: passportSearch },
      { label: 'BetaNYC City Record tool', url: cityRecordTool }],
    currency: { label: 'City Record solicitation snapshot', url: contractsProvenance },
    requiredFacts: [{ fact: 'Bid number, notice ID, agency, or topic', prompt: 'Which City bid or topic should I check?' }],
    resultKind: 'city-contracts', examples: [contractsExample, contractsTopicExample, contractsExtensionExample],
    suggestions: [
      { question: contractsExample, keywords: '84627B0037 Queens parks tree planting city bid procurement PASSPort CROL deadline' },
      { question: contractsTopicExample, keywords: 'city bids contracts tenders solicitation find Queens tree planting Parks agency' },
      { question: contractsExtensionExample, keywords: '004202700003 bid extension campaign finance stakeholder mapping change revised deadline' },
    ],
    alternatePhrasings: ['Was City bid 85726B0064 cancelled?'],
    shareDraft: contractsExample, shareNeedsAddress: false, matches: isCityContractQuestion,
    composer: {
      label: 'Find City contract opportunities', submit: 'Find City bids', pending: 'Checking local City Record notices…',
      examplesLabel: 'Suggested City contract questions', placeholder: contractsExample,
      help: 'Search the City Record snapshot by topic, agency, borough, or bid number.',
    },
    loadError: 'The City Record snapshot couldn’t load. Connect once to download the catalog.',
  },
  'city-awards': {
    id: 'dcas.contract_awards', area: 'city-awards', label: 'See who won a City contract', guideLabel: 'City contract awards',
    coverage: '2026 City Record award and intent notices, with borough filters for reviewed work areas.',
    sources: [{ label: 'City Record Open Data', url: cityRecordDataset }, { label: 'BetaNYC City Record tool', url: cityRecordTool }],
    currency: { label: 'City Record awards snapshot', url: awardsProvenance },
    requiredFacts: [{ fact: 'Bid number, award notice ID, vendor, or topic', prompt: 'Which bid, vendor, or topic should I check?' }],
    resultKind: 'city-awards', examples: [awardsExample, awardsNewBidExample, awardsAgencyExample],
    suggestions: [
      { question: awardsExample, keywords: 'QG-724M 84625B0151 Queens park tree planting contract award winner vendor Dragonetti' },
      { question: awardsNewBidExample, keywords: '84627B0037 QG-326M Queens street tree planting contract awarded winner' },
      { question: awardsAgencyExample, keywords: 'DPR NYC Parks procurement published contract awards tree planting' },
    ],
    alternatePhrasings: ['Show City Record award notice 20260402009.'],
    shareDraft: awardsExample, shareNeedsAddress: false, matches: isCityAwardQuestion,
    composer: {
      label: 'City contract awards', submit: 'Check City awards', pending: 'Checking local City Record awards…',
      examplesLabel: 'Suggested City contract award questions', placeholder: awardsExample,
      help: 'Search published awards by bid number, vendor, agency, or project.',
    },
    loadError: 'The City Record awards snapshot couldn’t load. Connect once to download the catalog.',
  },
  'council-bills': {
    id: 'council.bill_tracker', area: 'council-bills', label: 'Track a City Council bill', guideLabel: 'City Council bills',
    coverage: 'NYC Council introductions from 2024–2026, with citywide coverage and a dated action history.',
    sources: [{ label: 'Council legislation search', url: billsSource }, { label: 'BetaNYC Council MCP', url: betaNYCCouncil }],
    currency: { label: 'Council bill snapshot provenance', url: billsProvenance },
    requiredFacts: [{ fact: 'Bill number, Local Law number, or topic', prompt: 'Which bill should I check?' }],
    resultKind: 'council-bills', examples: [billExample, stalledBillExample],
    suggestions: [
      { question: billExample, keywords: 'int 1122 2024 local law 153 2025 council bill status broadband internet master plan vote enactment' },
      { question: stalledBillExample, keywords: 'int 0481 2024 affordable internet information council bill committee filed laid over stalled' },
    ],
    alternatePhrasings: ['Show the legislative history of Int. 1122-2024.'],
    shareDraft: billExample, shareNeedsAddress: false, matches: isCouncilBillQuestion,
    composer: {
      label: 'Track a City Council bill', submit: 'Find bill history', pending: 'Checking the local Council bill catalog…',
      examplesLabel: 'Suggested City Council bill questions', placeholder: billExample,
      help: 'Search by bill number, Local Law number, or topic. The citywide snapshot covers 2024–2026 introductions and needs no address.',
    },
    loadError: 'The Council bill catalog couldn’t load. Connect once to download the citywide snapshot.',
  },
  'bus-performance': {
    id: 'mta.bus_performance', area: 'bus-performance', label: 'Bus performance', guideLabel: 'bus performance',
    coverage: 'Published monthly route speeds and MTA timepoint travel times across all five boroughs.',
    sources: [{ label: 'MTA monthly bus speeds', url: busSpeedSource }, { label: 'MTA timepoint data', url: timepointSource }, { label: 'B41 Busway Explorer', url: b41Explorer }],
    currency: { label: 'MTA route snapshot provenance', url: '/bus-performance/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC bus route', prompt: busRoutePrompt }],
    resultKind: 'bus-monthly', examples: [busMonthlyExample, timepointExample, busExample],
    suggestions: [
      { question: busExample, keywords: 'b41 flatbush busway bus lanes travel time faster historical comparison' },
      { question: busMonthlyExample, keywords: 'mta route speed sbs express bus monthly miles per hour weekday' },
      { question: timepointExample, keywords: 'timepoints stop to stop measured segment travel minutes' },
    ],
    alternatePhrasings: ['How fast was the SIM1 bus in November 2026?'],
    shareDraft: busExample, shareNeedsAddress: false, matches: isBusPerformanceQuestion,
    composer: {
      label: 'Compare bus performance', submit: 'Compare bus speeds', pending: 'Checking local bus records…',
      examplesLabel: 'Suggested bus questions', placeholder: busMonthlyExample,
      help: 'Compare monthly MTA bus speeds by route or ask about travel time between published timepoints.',
    },
    loadError: 'The local bus snapshot couldn’t load.',
  },
  'public-seating': {
    id: 'dot.public_seating', area: 'public-seating', label: 'Find a place to sit', guideLabel: 'public seating',
    coverage: 'NYC DOT’s public seating inventory and published installation records across all five boroughs.',
    sources: [{ label: 'NYC Open Data Seating Locations', url: seatingDataset }, { label: 'DOT seating map', url: seatingMap }],
    currency: { label: 'Public seating snapshot provenance', url: seatingProvenance },
    requiredFacts: [{ fact: 'NYC street address', prompt: seatingAddressPrompt }],
    resultKind: 'public-seating', examples: [seatingExample],
    suggestions: [
      { question: seatingDraft, keywords: 'public seating seat benches nearby closest place to sit down sidewalk' },
      { question: seatingQuestion('[NYC address]', true), keywords: 'backed benches back rest backrest public seating sidewalk' },
    ],
    alternatePhrasings: ['Find public benches near 360 Adams St, Brooklyn.'],
    shareDraft: seatingDraft, shareNeedsAddress: true, matches: isPublicSeatingQuestion,
    composer: {
      label: 'Search public seating', submit: 'Find seating', pending: 'Checking the local seating inventory…',
      examplesLabel: 'Suggested seating questions', placeholder: seatingExample,
      help: 'Find DOT-listed public seating within half a mile of an NYC address. Filter for benches with a back.',
    },
    loadError: 'The local public seating snapshot couldn’t load.',
  },
  'alternate-parking': {
    id: 'dot.alternate_parking', area: 'alternate-parking', label: 'Alternate-side parking', guideLabel: 'alternate-side parking',
    coverage: 'Scheduled 2026–27 citywide suspensions and selected verified street-cleaning signs.',
    sources: [{ label: 'NYC DOT suspension calendar', url: parkingCalendar }, { label: 'NYC Open Data signs', url: parkingSigns }],
    currency: { label: 'Alternate-side parking snapshot provenance', url: '/alternate-parking/PROVENANCE.json' },
    requiredFacts: [{ fact: 'Date for a citywide suspension', prompt: parkingDatePrompt },
      { fact: 'NYC street address or block for posted hours', prompt: parkingAddressPrompt }],
    resultKind: 'parking-block', examples: [parkingBlockExample, parkingHolidayExample],
    suggestions: [
      { question: parkingDraft, keywords: 'asp alternate side parking street sweeping curb hours' },
      { question: 'Is alternate-side parking suspended on Christmas Day 2026?', keywords: 'asp holiday suspension calendar' },
      { question: 'Is alternate-side parking suspended today?', keywords: 'asp current status in effect today' },
    ],
    alternatePhrasings: ['Show street sweeping hours near 175 Pacific St, Brooklyn.'],
    shareDraft: parkingDraft, shareNeedsAddress: false, matches: isAlternateParkingQuestion,
    composer: {
      label: 'Check alternate-side parking', submit: 'Check parking', pending: 'Checking the local parking snapshot…',
      examplesLabel: 'Suggested alternate-side parking questions', placeholder: 'Is alternate-side parking suspended today?',
      help: 'Check a suspension date or see published street-cleaning signs for an NYC block.',
    },
    loadError: 'The local alternate-side parking snapshot couldn’t load.',
  },
  'council-funding': {
    id: 'council.schedule_c', area: 'council-funding', label: 'Council funding in your district', guideLabel: 'Council funding',
    coverage: 'Adopted FY2027 Schedule C designations listed under district Council members across all 51 districts.',
    sources: [{ label: 'NYC Council Schedule C', url: councilSchedule }, { label: 'BetaNYC Civic Dictionary', url: civicDictionarySource }],
    currency: { label: 'Council funding snapshot provenance', url: '/council-funding/PROVENANCE.json' },
    requiredFacts: [{ fact: 'Council district, member, or NYC street address', prompt: councilFundingPlacePrompt }],
    resultKind: 'council-funding', examples: [councilFundingExample],
    suggestions: [{ question: councilFundingDraft, keywords: 'district council grant discretionary award Schedule C FY27 budget nonprofit tenant services' }],
    alternatePhrasings: ['Show Lincoln Restler’s FY27 Schedule C awards for tenant services.'],
    shareDraft: councilFundingDraft, shareNeedsAddress: false, matches: isCouncilFundingQuestion,
    composer: {
      label: 'Search Council funding', submit: 'Find Council awards', pending: 'Checking local Council funding records…',
      examplesLabel: 'Suggested Council funding question', placeholder: 'Ask about FY2027 Schedule C awards by address, district, or Council member.',
      help: 'Look up adopted FY2027 awards by NYC address, Council district, or Council member.',
    },
    loadError: 'The local Council funding snapshot couldn’t load.',
  },
  accountability: {
    id: 'rabrc.accountability', area: 'accountability', label: 'Government accountability', guideLabel: 'report waivers and advisory board reviews',
    coverage: 'Selected citywide report and advisory board reviews from 2012 through December 2026.',
    sources: [{ label: 'NYC commission records', url: trackerSource }, { label: 'BetaNYC report index', url: trackerIndex }],
    currency: { label: 'Government accountability snapshot provenance', url: trackerProvenance },
    requiredFacts: [{ fact: 'Record or date', prompt: 'Which report, agency, advisory board or meeting date should I check?' }],
    resultKind: 'accountability', examples: [decemberExample, reversalExample, annualExample],
    suggestions: [
      { question: decemberExample, keywords: 'RABRC government accountability tracker proposals reports advisory board review commission meeting agenda' },
      { question: reversalExample, keywords: 'RABRC NYPD response times reporting waiver reversal operational time analysis government accountability' },
      { question: annualExample, keywords: 'RABRC waiver complaint service request types' },
      { question: 'Which advisory boards did the RABRC review?', keywords: 'committee waivers' },
      { question: 'Which NYPD reports did the RABRC consider?', keywords: 'police reporting requirements' },
      { question: 'What did the RABRC propose for Jamaica Bay in December 2026?', keywords: 'watershed plan' },
    ],
    alternatePhrasings: ['Did NYC try to stop reporting 911 response times?'],
    shareDraft: decemberExample, shareNeedsAddress: false, matches: isAccountabilityQuestion,
    composer: {
      label: 'NYC Government Accountability Tracker', submit: 'Check records', pending: 'Checking commission records…',
      examplesLabel: 'Suggested accountability questions', placeholder: decemberExample,
      help: 'Search by report, agency, advisory board, date or legal citation. No address needed.',
    },
    loadError: 'The commission records couldn’t load. Connect once to download the citywide snapshot.',
  },
  'public-hearings': {
    id: 'dcas.public_hearings', area: 'public-hearings', label: 'Public hearings', guideLabel: 'public hearings',
    coverage: 'Selected City Record public hearing notices and verified venues across all five boroughs.',
    sources: [{ label: 'City Record Online', url: cityRecordSite }, { label: 'NYC Open Data', url: cityRecordDataset }],
    currency: { label: 'Public hearings snapshot provenance', url: '/public-hearings/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address or borough', prompt: hearingsPlacePrompt }, { fact: 'Calendar date', prompt: hearingsDatePrompt }],
    resultKind: 'public-hearings', examples: [hearingsExample],
    suggestions: [{ question: hearingsDraft, keywords: 'city record online CROL find public hearing land use ulurp meeting date' }],
    alternatePhrasings: ['Find land-use hearings in Brooklyn on Dec 9, 2026.'],
    shareDraft: hearingsDraft, shareNeedsAddress: false, matches: isPublicHearingsQuestion,
    composer: {
      label: 'Search public hearing notices', submit: 'Find public hearings', pending: 'Checking City Record notices…',
      examplesLabel: 'Suggested public hearing question', placeholder: 'Ask about public hearings near an address or in a borough on a date.',
      help: 'Find published hearing notices and see verified venues on the map.',
    },
    loadError: 'The City Record snapshot couldn’t load.',
  },
  'trash-pickup': {
    id: 'dsny.trash_pickup', area: 'trash-pickup', label: 'Trash and recycling pickup', guideLabel: 'trash and recycling pickup',
    coverage: 'Published DSNY trash and recycling schedules and confirmed holiday changes across all five boroughs.',
    sources: [{ label: 'DSNY Frequencies', url: pickupDataset }, { label: 'Official DSNY address lookup', url: officialPickupLookup }],
    currency: { label: 'DSNY snapshot provenance', url: '/trash-pickup/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address for weekly pickup', prompt: pickupAddressPrompt }],
    resultKind: 'trash-pickup', examples: [pickupExample, christmasPickupExample],
    suggestions: [
      { question: pickupDraft, keywords: 'trash garbage refuse recycling pickup collection schedule days sanitation DSNY' },
      { question: christmasPickupExample, keywords: 'trash garbage recycling holiday exception Friday collection Christmas' },
    ],
    alternatePhrasings: ['What day does DSNY collect garbage at 360 Adams St, Brooklyn?'],
    shareDraft: pickupDraft, shareNeedsAddress: false, matches: isTrashPickupQuestion,
    composer: {
      label: 'Check trash and recycling pickup', submit: 'Check pickup', pending: 'Checking the local DSNY schedule…',
      examplesLabel: 'Suggested pickup questions', placeholder: pickupExample,
      help: 'See regular pickup days by NYC address and confirmed holiday changes.',
    },
    loadError: 'The local DSNY pickup snapshot couldn’t load.',
  },
  'park-projects': {
    id: 'parks.capital_projects', area: 'park-projects', label: 'Park projects', guideLabel: 'park projects',
    coverage: 'Published NYC Parks capital project phases, estimated dates, and mapped sites in all five boroughs.',
    sources: [{ label: 'NYC Parks Capital Project Tracker', url: parkProjectTracker }, { label: 'NYC Open Data', url: parkProjectDataset }],
    currency: { label: 'Park project snapshot provenance', url: '/park-projects/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: parkProjectAddressPrompt }],
    resultKind: 'park-projects', examples: [parkProjectExample],
    suggestions: [
      { question: parkProjectDraft, keywords: 'parks DPR playground reconstruction capital renovations repairs construction ongoing' },
      { question: parkProjectQuestion('[NYC address]', 'upcoming'), keywords: 'planned design procurement neighborhood park building work' },
      { question: parkProjectQuestion('[NYC address]', 'completed'), keywords: 'finished completed park projects renovation' },
    ],
    alternatePhrasings: ['Find park renovations under construction near 360 Adams St, Brooklyn.'],
    shareDraft: parkProjectDraft, shareNeedsAddress: true, matches: isParkProjectQuestion,
    composer: {
      label: 'Search park projects', submit: 'Find park projects', pending: 'Checking the Parks project tracker…',
      examplesLabel: 'Suggested park project question', placeholder: parkProjectExample,
      help: 'Find mapped park projects within half a mile, with published phases and completion estimates.',
    },
    loadError: 'The NYC Parks project snapshot couldn’t load.',
  },
  'public-computers': {
    id: 'oti.public_computers', area: 'public-computers', label: 'Find a public computer', guideLabel: 'public computer sites',
    coverage: 'City-listed public computer centers and published weekly hours across all five boroughs.',
    sources: [{ label: 'NYC Open Data Citywide Public Computer Centers', url: computerDataset }],
    currency: { label: 'Public computer snapshot provenance', url: '/public-computers/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: computerAddressPrompt }],
    resultKind: 'public-computers', examples: [computerExample],
    suggestions: [
      { question: computerDraft, keywords: 'find public computer computers desktop laptop library PC internet access' },
      { question: computerQuestion('[NYC address]', false, 'Saturday'), keywords: 'saturday weekend public computer hours library PC use' },
      { question: computerQuestion('[NYC address]', true), keywords: 'wheelchair accessible ada public computer library' },
    ],
    alternatePhrasings: ['Find a nearby library with public computers near 360 Adams St, Brooklyn.'],
    shareDraft: computerDraft, shareNeedsAddress: true, matches: isPublicComputerQuestion,
    composer: {
      label: 'Search public computer sites', submit: 'Find a public computer', pending: 'Checking public computer sites…',
      examplesLabel: 'Suggested public computer question', placeholder: computerExample,
      help: 'Find City-listed public computer sites within one mile, with published hours and access details.',
    },
    loadError: 'The City’s public computer snapshot couldn’t load.',
  },
  'rain-gardens': {
    id: 'dep.rain_gardens', area: 'rain-gardens', label: 'Rain gardens near you', guideLabel: 'rain gardens',
    coverage: 'DEP-listed rain gardens and right-of-way bioswales across all five boroughs.',
    sources: [{ label: 'DEP Green Infrastructure Point Layer', url: rainGardenData }, { label: 'DEP Green Infrastructure Program Map', url: depGardenMap }],
    currency: { label: 'Rain garden snapshot provenance', url: '/rain-gardens/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: rainGardenAddressPrompt }],
    resultKind: 'rain-gardens', examples: [rainGardenExample],
    suggestions: [
      { question: rainGardenDraft, keywords: 'bioswales green infrastructure nearby closest constructed' },
      { question: rainGardenQuestion('[NYC address]', 'upcoming'), keywords: 'rain gardens planned under construction bioswales' },
    ],
    alternatePhrasings: ['Show bioswales near 360 Adams St, Brooklyn.'],
    shareDraft: rainGardenDraft, shareNeedsAddress: true, matches: isRainGardenQuestion,
    composer: {
      label: 'Search rain gardens', submit: 'Find rain gardens', pending: 'Checking the DEP inventory…', examplesLabel: 'Suggested rain garden question',
      placeholder: rainGardenExample, help: 'Find DEP-listed rain gardens and bioswales within half a mile of a NYC address.',
    },
    loadError: 'The DEP rain garden snapshot couldn’t load.',
  },
  'free-wifi': {
    id: 'linknyc.nearby', area: 'free-wifi', label: 'Find free Wi-Fi', guideLabel: 'free Wi-Fi',
    coverage: 'Dated LinkNYC kiosk and Wi-Fi status reports in all five boroughs.',
    sources: [{ label: 'NYC Open Data', url: wifiDataset }, { label: 'LinkNYC locator', url: wifiLocator }],
    currency: { label: 'LinkNYC snapshot provenance', url: '/free-wifi/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: wifiAddressPrompt }],
    resultKind: 'wifi', examples: [wifiExample],
    suggestions: [
      { question: wifiDraft, keywords: 'wireless public internet hotspot LinkNYC' },
      { question: 'Show LinkNYC kiosks near [NYC address].', keywords: 'wifi free wi-fi connect internet Link kiosk' },
    ],
    alternatePhrasings: ['Show LinkNYC kiosks near 360 Adams St, Brooklyn.'],
    shareDraft: wifiDraft, shareNeedsAddress: true, matches: isFreeWifiQuestion,
    composer: {
      label: 'Search LinkNYC kiosks', submit: 'Find Wi-Fi', pending: 'Checking LinkNYC…', examplesLabel: 'Suggested free Wi-Fi question',
      placeholder: wifiExample, help: 'Find nearby LinkNYC kiosks using the City’s latest downloaded Wi-Fi reports.',
    },
    loadError: 'The LinkNYC snapshot couldn’t load.',
  },
  restaurants: {
    id: 'health.restaurant_grades', area: 'restaurants', label: 'Restaurant inspection grades', guideLabel: 'restaurant inspection grades',
    coverage: 'NYC Health restaurant inspection grades and dated notices across the five boroughs.',
    sources: [{ label: 'NYC Open Data inspection feed', url: restaurantDataset }, { label: 'NYC Health ABCEats', url: abcEats }],
    currency: { label: 'Restaurant inspection snapshot provenance', url: '/restaurants/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address or restaurant name', prompt: restaurantPrompt }],
    resultKind: 'restaurants', examples: [restaurantExample, restaurantNameExample],
    suggestions: [
      { question: restaurantDraft, keywords: 'dining health inspection letter grade ABCEats' },
      { question: 'Which restaurants near [NYC address] have a pending grade?', keywords: 'restaurant grade pending inspection' },
      { question: restaurantNameExample, keywords: 'restaurant name health inspection grade ABCEats' },
    ],
    alternatePhrasings: ['Find restaurants with a pending grade near 360 Adams St, Brooklyn.'],
    shareDraft: restaurantDraft, shareNeedsAddress: false, matches: isRestaurantQuestion,
    composer: {
      label: 'Search restaurant inspection grades', submit: 'Find restaurant grades', pending: 'Checking inspection grades…',
      examplesLabel: 'Suggested restaurant inspection questions', placeholder: 'Enter a restaurant name or ask about grades near an address.',
      help: 'Search by restaurant name or NYC street address. Results use a dated NYC Health snapshot.',
    },
    loadError: 'The NYC Health restaurant snapshot couldn’t load.',
  },
  'open-streets': {
    id: 'dot.open_streets', area: 'open-streets', label: 'Find Open Streets', guideLabel: 'Open Streets',
    coverage: 'Published NYC DOT Open Streets schedules and mapped blocks across all five boroughs.',
    sources: [{ label: 'NYC DOT locations and hours', url: openStreetsSource }, { label: 'NYC Planning LION', url: openStreetsCenterlines }],
    currency: { label: 'Open Streets snapshot provenance', url: '/open-streets/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: openStreetsAddressPrompt }, { fact: 'Calendar date', prompt: openStreetsDatePrompt }],
    resultKind: 'open-streets', examples: [openStreetsExample],
    suggestions: [{ question: openStreetsDraft, keywords: 'car free streets open streets scheduled road closures hours' }],
    alternatePhrasings: ['Find car-free streets near 360 Adams St, Brooklyn, on Dec 18, 2026.'],
    shareDraft: openStreetsDraft, shareNeedsAddress: true, matches: isOpenStreetsQuestion,
    composer: {
      label: 'Search Open Streets schedules', submit: 'Find Open Streets', pending: 'Checking DOT schedules…',
      examplesLabel: 'Suggested Open Streets question', placeholder: 'Ask about Open Streets near an address on a date.',
      help: 'See nearby blocks, published hours, and closure types for a date you choose.',
    },
    loadError: 'The NYC DOT Open Streets snapshot couldn’t load.',
  },
  'traffic-crashes': {
    id: 'nypd.traffic_crashes', area: 'traffic-crashes', label: 'Traffic crashes near you', guideLabel: 'traffic crashes',
    coverage: 'Reported 2025 motor vehicle crashes with cyclist or pedestrian injuries and usable coordinates in all five boroughs.',
    sources: [{ label: 'NYPD crash data on NYC Open Data', url: crashDataset }],
    currency: { label: 'Traffic crash snapshot provenance', url: '/traffic-crashes/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: crashAddressPrompt }],
    resultKind: 'traffic-crashes', examples: [crashExample],
    suggestions: [
      { question: crashQuestion('[NYC address]', 'cyclist'), keywords: 'cyclist bike bicycle crashes collisions injury hit traffic' },
      { question: crashQuestion('[NYC address]', 'pedestrian'), keywords: 'pedestrian walking crashes collisions injury hit traffic' },
      { question: crashDraft, keywords: 'traffic crashes motor vehicle collisions' },
    ],
    alternatePhrasings: ['Show pedestrian injury crashes near 360 Adams St, Brooklyn, in 2025.'],
    shareDraft: crashDraft, shareNeedsAddress: true, matches: isTrafficCrashQuestion,
    composer: {
      label: 'Search traffic crashes', submit: 'Find traffic crashes', pending: 'Checking crash reports…',
      examplesLabel: 'Suggested traffic crash questions', placeholder: 'Ask about cyclist or pedestrian injuries near an address in 2025.',
      help: 'Find mapped NYPD reports with cyclist or pedestrian injuries within half a mile of an address.',
    },
    loadError: 'The NYPD traffic crash snapshot couldn’t load.',
  },
  restrooms: {
    id: 'operations.public_restrooms', area: 'restrooms', label: 'Find public restrooms', guideLabel: 'public restrooms',
    coverage: 'Published public restroom locations, schedules, and accessibility details in all five boroughs.',
    sources: [{ label: 'NYC Open Data Public Restrooms', url: restroomDataset }, { label: 'NYC311 restroom directory', url: restroomLocator }],
    currency: { label: 'Public restroom snapshot provenance', url: '/restrooms/PROVENANCE.json' },
    requiredFacts: [{ fact: 'NYC street address', prompt: restroomAddressPrompt }],
    resultKind: 'restrooms', examples: [restroomExample],
    suggestions: [
      { question: restroomDraft, keywords: 'where nearest closest bathroom public toilet comfort station' },
      { question: restroomQuestion('[NYC address]', { wheelchair: true, changing: false }), keywords: 'where accessible ADA wheelchair bathroom public toilets' },
      { question: restroomQuestion('[NYC address]', { wheelchair: false, changing: true }), keywords: 'bathrooms public baby changing tables stations' },
      { question: restroomQuestion('[NYC address]', { wheelchair: false, changing: false }, true), keywords: 'bathroom open now nearest schedule hours' },
    ],
    alternatePhrasings: ['Find public bathrooms with changing tables near 360 Adams St, Brooklyn.'],
    shareDraft: restroomDraft, shareNeedsAddress: true, matches: isRestroomQuestion,
    composer: {
      label: 'Search public restrooms', submit: 'Find restrooms', pending: 'Checking public restrooms…',
      examplesLabel: 'Suggested restroom questions', placeholder: 'Where’s the nearest public restroom?',
      help: 'Find City-listed public restrooms within half a mile of a NYC street address. Filter for wheelchair access or a changing table.',
    },
    loadError: 'The City’s public restroom snapshot couldn’t load.',
  },
} as const;

export type SnapshotMapArea = keyof typeof snapshotMapTools;
export type SnapshotMapTool = (typeof snapshotMapTools)[SnapshotMapArea];

export function getSnapshotMapTool(area: unknown): SnapshotMapTool | undefined {
  return isSnapshotMapArea(area) ? snapshotMapTools[area] : undefined;
}

export function isSnapshotMapArea(area: unknown): area is SnapshotMapArea {
  return typeof area === 'string' && Object.hasOwn(snapshotMapTools, area);
}
