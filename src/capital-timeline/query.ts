import { capitalTokens } from '../capital-funding/query';

export const timelineExample = 'How did the planned commitments for capital budget line P D018 change?';
export const timelineLibraryExample = 'When does the City plan to commit capital funding for McKinley Park Library?';
export const timelineAddressDraft = 'Find capital project funding timelines near [NYC address].';
export const timelineDataset = 'https://data.cityofnewyork.us/d/2cmn-uidm';
export const timelinePlanningSource = 'https://data.cityofnewyork.us/d/fi59-268w';
export const timelineProvenance = '/capital-timeline/PROVENANCE.json';
export const timelineReleases = [20260512, 20260928] as const;
export const mckinleyProjectId = '038LBM27MPOH';
export const mckinleyFundingId = '2027-i-lb-cc0719-lb-d104';

const explicitBudgetLine = /\bbudget line\s+([A-Z]{1,2}[- ]?[A-Z]{0,2}\d[A-Z0-9]{2,5})\b/i;
const shorthandBudgetLine = /\b([A-Z]{1,2}(?:[- ]?[A-Z]{1,2}|-)\d[A-Z0-9]{2,5})\b/gi;
const fundingTopic = /\b(?:capital (?:budget|funding|project|plans?)|budget line|(?:project|library|renovation) funding|OMB)\b/i;
const timelineTopic = /\b(?:(?:planned |capital )commitments?|(?:plan(?:s|ned)? to|when .{0,40}) commit|funding timelines?|commitment plans?|capital plans?)\b/i;
const siteFunding = /\bfunding (?:for|at|near)\b[^.?!]{0,65}\b(?:library|park|project|playground)\b/i;
const revisionTopic = /\b(?:when|timing|schedule|move(?:d)?|chang(?:e|ed)|push(?:ed)? back|shift(?:ed)?|timeline|between|compar(?:e|ed))\b/i;
const actualPayment = /\b(?:actual(?:ly)? (?:spent|paid)|actual spend(?:ing)?|payment history|money spent|how much (?:was )?(?:spent|paid))\b/i;
const boroughMention = /\b(?:in|near|across|within) (?:the )?(Bronx|Brooklyn|Manhattan|Queens|Staten Island)\b/gi;
const boroughNames = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'] as const;
export type TimelineBorough = typeof boroughNames[number];

const timelineWords = new Set(('actual are as ask back been before budgetline changed citywide commit commitment commitments committed compare comparison ' +
  'date dates executive find has historic historical how last later lined line may money move moved nearby now office omb overdue period plan planned plans ' +
  'previous pushed release releases renovation revise revised schedule september since timeline timelines timing tracked when work would years fiscal').split(' '));

export function normalizeTimelineLine(value: string) {
  return value.toUpperCase().replace(/[-\s]+/g, '');
}

export function timelineLineReference(value: string) {
  const exact = explicitBudgetLine.exec(value)?.[1] ?? /^[A-Z]{1,2}[- ]?[A-Z]{0,2}\d[A-Z0-9]{2,5}$/i.exec(value.trim())?.[0];
  const candidates = exact ? [exact] : [...value.matchAll(shorthandBudgetLine)].map(match => match[1]);
  return candidates.map(normalizeTimelineLine).find(code => !/^(?:FY|CY)\d{2,4}$/.test(code));
}

export function isCapitalTimelineQuestion(question: string) {
  if (actualPayment.test(question)) return false;
  const hasLine = Boolean(timelineLineReference(question));
  return (timelineTopic.test(question) && (hasLine || fundingTopic.test(question) || /\b(?:library|capital|project)\b/i.test(question))) ||
    (fundingTopic.test(question) || siteFunding.test(question)) && revisionTopic.test(question) &&
    (hasLine || /\b(?:changed|move[ds]?|push(?:ed)? back|timeline|timing|when .{0,40}funding)\b/i.test(question));
}

export function timelineProjectReference(value: string) {
  return /\b\d{3}[A-Z][A-Z0-9&_.\/-]{2,25}\b/i.exec(value)?.[0].toUpperCase();
}

export function timelineBoroughs(value: string): TimelineBorough[] {
  return [...value.matchAll(boroughMention)].flatMap(match => {
    const borough = boroughNames.find(name => name.toLowerCase() === match[1].toLowerCase());
    return borough ? [borough] : [];
  });
}

export function timelineSearchTerms(value: string) {
  return capitalTokens(value.replace(boroughMention, ' ').replace(/\b(?:FY\s*)?(?:20\d{2}|\d{2})\b/gi, ' '))
    .filter(word => !timelineWords.has(word));
}

export function displayTimelineLine(code: string, agency = '') {
  return agency && code.startsWith(agency) ? agency + ' ' + code.slice(agency.length) : code;
}
