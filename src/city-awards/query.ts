import { contractKeys, contractSearch } from '../city-contracts/query';

export const awardsProvenance = '/city-awards/PROVENANCE.json';
export const awardsExample = 'Who won the QG-724M Queens park tree-planting bid, and for how much?';
export const awardsNewBidExample = 'Has Queens tree planting bid 84627B0037 been awarded?';
export const awardsAgencyExample = 'Show NYC Parks contract awards for tree planting.';

const awardLanguage = /\b(?:awards?|awarded|awardees?|winning bidders?|who (?:won|got|received))\b/i;
const procurementLanguage = /\b(?:city record|crol|nyc parks|dpr|dcas|ddc|vendor|contracts?|bids?|tenders?|solicitations?|procurement|passport)\b/i;
const otherUse = /§|\b(?:administrative code|procurement (?:law|rules?)|schedule c|council funding|discretionary (?:funding|award)|grants?|federal|registered (?:city )?contracts?|checkbook|actually paid|actually spent)\b/i;
const ignored = new Set('award awards awarded awardee awardees winner winning won received got amount much intent intents correction cancelled canceled cancellation'.split(' '));
const parkAgency = /\b(?:NYC Parks|Parks Department|DPR)\b/gi;

export function awardProjectCodes(text: string) {
  return [...new Set((text.toUpperCase().match(/\b[A-Z]{1,5}-\d{2,4}[A-Z]\b/g) ?? []))];
}

export function awardKeys(text: string) {
  const codes = awardProjectCodes(text);
  return [...new Set([...contractKeys(text, true), ...(text.match(/\b\d{11}\b/g) ?? []),
    ...(text.toUpperCase().match(/\b\d{5}[A-Z]\d{7}(?:R\d{3})?\b/g) ?? [])])].filter(key => !codes.includes(key));
}

export function isCityAwardQuestion(text: string) {
  return !otherUse.test(text) && awardLanguage.test(text) &&
    (procurementLanguage.test(text) || awardKeys(text).length > 0 || awardProjectCodes(text).length > 0);
}

export function isBareAwardKey(text: string) {
  return /^(?:(?:e[ -]?pin|pin)\s*#?\s*)?[a-z0-9][a-z0-9/-]*[?.!]*$/i.test(text.trim())
    && (awardKeys(text).length > 0 || awardProjectCodes(text).length > 0);
}

export function parseAwardSearch(text: string) {
  const filters = contractSearch(text.replace(parkAgency, 'Parks Recreation').replace(/\btree[- ]planting\b/gi, 'tree planting'));
  return { keys: awardKeys(text), projectCodes: awardProjectCodes(text), boroughs: filters.boroughs,
    terms: filters.terms.filter(term => !ignored.has(term)),
    kind: /\b(?:intent(?:s)? to award|intend(?:s|ed)? to award|proposed awards?)\b/i.test(text) ? 'intent' as const
      : /\b(?:cancel(?:l)?(?:ed|ation)|rescinded)\b/i.test(text) ? 'cancelled' as const : 'award' as const };
}
