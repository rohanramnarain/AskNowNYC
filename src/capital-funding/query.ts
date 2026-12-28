import { communityBoroughPattern } from '../locations/community-districts';

export const capitalBudgetSource = 'https://council.nyc.gov/budget/fy2027/';
export const capitalDataset = 'https://data.cityofnewyork.us/d/t474-a92g';
export const capitalProvenance = '/capital-funding/PROVENANCE.json';
export const capitalExample = 'How much FY2027 capital funding did the Council adopt for McKinley Park Library?';
export const capitalAddressDraft = 'What FY2027 City capital funding is listed at [NYC address]?';
export const capitalBoroughExample = 'Find FY2027 Council capital funding for libraries in Queens.';

const capitalTopic = /\bcapital(?:\s+project)?\s+(?:fund(?:s|ing|ed)?|budget|allocations?|additions?|appropriations?)\b/i;
const budgetAction = /\b(?:fund(?:s|ing|ed)?|budget(?:ed)?|allocat\w*|appropriat\w*|adopt(?:ed)?|put\s+toward|spen[dt]|paid)\b/i;
const renovationTopic = /\b(?:renovat\w*|upgrad\w*|reconstruct\w*|capital\s+projects?)\b/i;
const reportedSpending = /\b(?:spent|spend(?:ing)?|payments?|paid|disburs\w*|cost overruns?)\b/i;
const councilSubId = /\b(?:([a-z]{1,3})\s+)?(cc\d{4})\b/i;
const printedPrefixes = new Set('AG CS E ED F HA HD HL HN HO HR HW LB LN LQ P PO PV PW'.split(' '));
const fiscalYear = /\b(?:fiscal(?:\s+year)?\s+|f\.?\s*y\.?\s*['’]?)(20\d{2}|\d{2})(?!\d)|\b(20\d{2})\b/i;
const boroughFilter = new RegExp(`\\b(?:(?:in|within|across) ${communityBoroughPattern}\\b|(?:in |for )?${communityBoroughPattern}\\b` +
  `(?=\\s*(?:$|[?.!,;]|(?:city |council )?capital\\b)))`, 'gi');

export const capitalBoroughs = { K: 'Brooklyn', M: 'Manhattan', X: 'Bronx', Q: 'Queens', R: 'Staten Island', C: 'Citywide', A: 'Borough unconfirmed' } as const;
export type CapitalBorough = keyof typeof capitalBoroughs;

const boringWords = new Set(('a about across adopt adopted adoption allocation allocations addition additions an and any appropriation ' +
  'are at available budget budgeted by capital city citywide council did do does dollars explore find for from fund funded funding funds ' +
  'gave get given go had has have how i id in is listed list locate me million money much near of on project projects public ' +
  'put records receive received reported search see set show sub that the their this to toward towards was went were what which with year nyc').split(' '));

export function normalizeCapitalText(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function capitalTokens(text: string) {
  return normalizeCapitalText(text).split(' ').filter(word => word.length >= 2 && !boringWords.has(word))
    .map(word => word === 'libraries' ? 'library' : /^renovat/.test(word) ? 'renovation' : word);
}

export function capitalSubId(text: string) {
  const match = councilSubId.exec(text);
  if (match) {
    const prefix = match[1]?.toUpperCase();
    const code = match[2].toUpperCase();
    return { code, full: prefix && printedPrefixes.has(prefix) ? `${prefix} ${code}` : undefined };
  }
}

export function isCapitalFundingQuestion(text: string) {
  return capitalTopic.test(text) || Boolean(capitalSubId(text)) ||
    /\blibrar(?:y|ies)\b/i.test(text) && budgetAction.test(text) && renovationTopic.test(text);
}

export function readCapitalFilters(question: string) {
  const preferredYear = fiscalYear.exec(question);
  const year = preferredYear ? Number(preferredYear[1] ?? preferredYear[2]) : 2027;
  const undated = question.replace(fiscalYear, ' ');
  const boroughs = [...undated.matchAll(boroughFilter)].flatMap(match => {
    const name = (match[1] ?? match[2]).toLowerCase().replace(/^the /, '');
    return (Object.keys(capitalBoroughs) as CapitalBorough[]).filter(code => capitalBoroughs[code].toLowerCase() === name);
  });
  const topic = undated.replace(boroughFilter, ' ')
    .replace(/\b(?:bpl|nypl|qpl)\b/gi, acronym => ({
      bpl: 'Brooklyn Public Library', nypl: 'New York Public Library', qpl: 'Queens Borough Pub Lib',
    })[acronym.toLowerCase()]!);
  return { year: year < 100 ? 2000 + year : year, boroughs, terms: capitalTokens(topic),
    subId: capitalSubId(question), spending: reportedSpending.test(question) };
}
