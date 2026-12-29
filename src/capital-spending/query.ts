import { capitalTokens } from '../capital-funding/query';

export const spendingProjectDataset = 'https://data.cityofnewyork.us/d/fb86-vt7u';
export const spendingFiscalDataset = 'https://data.cityofnewyork.us/d/gyhf-rsr3';
export const spendingProvenance = '/capital-spending/PROVENANCE.json';
export const mckinleySpendingQuestion = 'How much has NYC spent on the McKinley Park Library overhaul?';
export const bronxSpendingQuestion = 'How much did the City spend on the Bronx Library project in FY2026?';
export const spendingAddressDraft = 'How much has the City spent on capital projects near [NYC address]?';

const spending = /\b(?:spend(?:ing)?|spent|paid|payments?|disburs\w*|expenditures?|liquidations?)\b/i;
const capitalScope = /\b(?:capital (?:projects?|work|funding|budgets?|spending|expenditures?|improvements?)|FMS(?: ID| project)?|project [A-Z0-9-]*\d[A-Z0-9-]*|[A-Z]{1,4}\d{1,5}-\d{2,6})\b/i;
const projectType = /\b(?:librar(?:y|ies)|parks?|playgrounds?|schools?|bridges?|sewers?|recreation centers?|renovat\w*|overhaul\w*|reconstruct\w*)\b/i;
const capitalAction = /\b(?:project|renovat\w*|construction|reconstruct\w*|overhaul\w*|upgrade\w*|improvement\w*)\b/i;
const cityPayer = /\b(?:NYC|city(?: of new york)?)\b/i;
const planning = /\b(?:plan(?:s|ned|ning)? to (?:spend|pay)|planned (?:spending|expenditures?|payments?)|projected (?:spending|expenditures?)|will (?:the city|NYC) (?:spend|pay))\b/i;
const irrelevant = /\b(?:lease payments?|CT\d[- ]|contract (?:timeline|history|id)|operating (?:budget|expenditures?)|per (?:student|pupil))\b/i;
const fiscalYear = /\b(?:FY\s*|fiscal year\s+)(20\d{2}|\d{2})\b|\b(?:in|during|for)\s+(20\d{2})\b/gi;
const borough = /\b(?:in|within|across)\s+(?:the\s+)?(Bronx|Brooklyn|Manhattan|Queens|Staten Island)\b/gi;
const numberToken = /[A-Z0-9][A-Z0-9&/-]*(?=[^A-Z0-9&/-]|$)/gi;
const exactRequest = /\b(?:FMS(?:\s+(?:project|id))?|project\s+id)\s+(?:([A-Z0-9]{2,8})\s*\/\s*)?(?:["“]([A-Z0-9][A-Z0-9 &/-]{1,16})["”]|([A-Z0-9][A-Z0-9&/-]*))/i;
const bareId = /^[A-Z0-9][A-Z0-9&/-]{2,16}$/;
const extraWords = new Set(('actual actually amount any areas around check costs currently date did disbursed expenditure expenditures fiscal ' +
  'including latest local nearby out paid pay payment payments please public recorded related report ' +
  'said so spend spending spent through total toward up vs').split(' '));

export function isCapitalSpendingQuestion(text: string) {
  return spending.test(text) && !planning.test(text) && !irrelevant.test(text) &&
    (capitalScope.test(text) || projectType.test(text) && (capitalAction.test(text) || cityPayer.test(text)));
}

export function spendingTerms(text: string) {
  return capitalTokens(text).filter(word => !extraWords.has(word));
}

export function readSpendingQuery(text: string) {
  const periods = [...text.matchAll(fiscalYear)].map(match => Number(match[1] ?? match[2]));
  const years = [...new Set(periods.map(value => value < 100 ? 2000 + value : value))];
  const withoutYear = text.replace(fiscalYear, ' ');
  const boroughs = [...withoutYear.matchAll(borough)].map(match => match[1].toLowerCase());
  const topic = withoutYear.replace(borough, ' ');
  const explicit = exactRequest.exec(topic);
  const unqualified = explicit?.[2] ?? explicit?.[3];
  const reference = unqualified && !/^(?:spending|budget|records?|details?|for)$/i.test(unqualified)
    ? { agency: explicit?.[1]?.toUpperCase(), id: unqualified.toUpperCase() } : undefined;
  const ids = bareId.test(topic.trim()) ? [topic.trim()] :
    (topic.match(numberToken) ?? []).filter(token => /\d/.test(token)).map(token => token.toUpperCase());
  return { years, boroughs, reference, terms: spendingTerms(topic),
    ids };
}
