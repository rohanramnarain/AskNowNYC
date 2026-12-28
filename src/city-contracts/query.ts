export const contractsExample = 'When are bids due for Queens tree planting bid 84627B0037?';
export const contractsTopicExample = 'Find City bids for tree planting in Queens.';
export const contractsExtensionExample = 'Was City bid 004202700003 extended?';
export const contractsProvenance = '/city-contracts/PROVENANCE.json';
export const passportSearch = 'https://www.nyc.gov/businessopportunities';
export const cityRecordTool = 'https://github.com/BetaNYC/nyc-record-mcp';

export const contractBoroughs = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'] as const;
export type ContractBorough = typeof contractBoroughs[number];

const portal = /\b(?:city record|crol|passport|procurement navigator)\b/i;
const procurement = /\b(?:bids?|bidding|solicitations?|rf[pxqis]|procurement|contract opportunities)\b/i;
const city = /\b(?:nyc|new york city|city|nyc parks|dcas|dot|dep|ddc|hpd|nycha|mocs|dpr|manhattan|bronx|brooklyn|queens|staten island)\b/i;
const completedBidKey = /\b\d{5}[a-z]\d{4}\b/i;
const labeledKey = /\b(?:e[ -]?pin|pin|bid|rfx|rfq|solicitation|(?:city record\s+)?notice)(?:\s+(?:id|no\.|number))?\s*[:#]?\s*([a-z0-9][a-z0-9/-]{3,40})(?![a-z0-9/-])/gi;
const bareKey = /^[a-z0-9][a-z0-9/-]{3,40}$/i;

export function contractKeys(input: string, selected = false) {
  const text = input.trim().replace(/[.?!]+$/, '');
  const keys = [...text.matchAll(labeledKey)].map(match => match[1]).filter(key => /\d/.test(key));
  keys.push(...[...text.matchAll(/\b\d{5}[a-z]\d{4}\b/gi)].map(match => match[0]));
  if ((selected || /^\d{11}$/.test(text)) && bareKey.test(text) && /\d/.test(text)) keys.push(text);
  return [...new Set(keys.map(key => key.toUpperCase()))];
}

export function isCityContractQuestion(question: string) {
  if (/§|\b(?:administrative code|procurement (?:law|rules?)|what (?:is|does) (?:an? )?(?:epin|rfp|rfq) (?:mean|stand for)|federal|congressional)\b/i.test(question)) return false;
  return completedBidKey.test(question) || /^(?:e[ -]?pin|pin)\s*#?\s*[a-z0-9/-]*\d[a-z0-9/-]*[?.!]*$/i.test(question.trim())
    || /^\d{11}[?.!]*$/.test(question.trim())
    || procurement.test(question) && (portal.test(question) || city.test(question) || contractKeys(question).length > 0)
    || portal.test(question) && /\b(?:invitations? to bid|bidding opportunities)\b/i.test(question);
}

const stopWords = new Set(('a an any are as at be by can check city close closes closed come contract contracts could date deadline deadlines did do does due ' +
  'extension extended find for from give happening has have i id in is it list look me my new no notice number nyc of on open opening opportunities opportunity or ' +
  'passport pin please posted published rfi rfp rfq rfx record see show solicitation solicitations submission submissions tell that the there they to up upcoming was were what when ' +
  'where which who will with york and bid bids bidding canceled cancelled cancellation correction amendment still accepting requests proposal proposals procurement crol ' +
  'now currently citywide across all five borough boroughs past previous old historical expired').split(' '));

const aliases = /\b(?:dcas|dpr|ddc|dep|dot|hpd|nycha|acs|dohmh)\b/gi;
const agencies: Record<string, string> = {
  dcas: 'citywide administrative services', dpr: 'parks recreation', ddc: 'design construction',
  dep: 'environmental protection', dot: 'transportation', hpd: 'housing preservation development',
  nycha: 'housing authority', acs: 'administration children services', dohmh: 'health mental hygiene',
};

export const boroughPattern = /\b(?:manhattan|bronx|brooklyn|queens|staten island)\b/gi;
export const contractWords = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? [];

export function contractSearch(question: string) {
  const boroughs = contractBoroughs.filter(borough => [...question.matchAll(boroughPattern)]
    .some(match => match[0].toLowerCase() === borough.toLowerCase()));
  const terms = [...new Set(contractWords(question.replace(aliases, value => agencies[value.toLowerCase()])
    .replace(boroughPattern, ' ')).filter(word => !stopWords.has(word)))];
  return { boroughs, terms,
    upcoming: /\b(?:open (?:city )?(?:bids?|solicitations?|contract opportunities)|still open|open now|upcoming|accepting (?:bids|responses|proposals)|currently (?:open|accepting))\b/i.test(question),
    change: /\b(?:cancel(?:l)?(?:ed|ation))\b/i.test(question) ? 'cancelled' as const
      : /\b(?:extension|extended|amend(?:ed|ment)|correction)\b/i.test(question) ? 'revision' as const : undefined,
  };
}
