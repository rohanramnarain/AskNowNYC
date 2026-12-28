import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import { communityBoroughPattern, hasNumberedCommunityBoardOrDistrict, parseCommunityDistrictDetail, parseCommunityDistricts } from '../locations/community-districts';
import { withoutCommunityNeighborhood } from '../locations/neighborhoods';
import type { CommunityBudgetContext, CommunityBudgetQuery } from './types';

const financialTerms = /\b(?:budget(?:ing|s)?|spend(?:ing|s)?|spent|expenditures?|outlays?|allocated|appropriat(?:e|ed|ions?))\b/i;
const boardTerms = /\b(?:community\s+(?:boards?|districts?)|(?:same|my|our|this|that)\s+(?:board|district)|board\s+budget)\b/i;
const namedBoard = new RegExp(`\\b${communityBoroughPattern}\\s+(?:district|board|c\\.?[db]\\.?)\\s*#?\\d`, 'i');
const laws = /§|\b(?:charter|(?:nyc\s+)?administrative code|rcny|(?:city|local|nyc|state|federal) law|what law|what (?:does|do) (?:the )?law|what (?:is|are) the rules?|legally|is it legal)\b/i;
const budgetProcedure = /^(?:what (?:is|are) a community board budget\b|(?:how (?:does|do|can)|when (?:must|does|do)|what are)\b.*\b(?:approve|adopt|prepare|submit|votes?|duties|responsibilities|public hearing|powers|requirements)\b)/i;
const unsupportedScope = /\b(?:modified|spend\w*|spent|expenditure\w*|outlays?|disburs\w*|checkbook|proposed|preliminary|compare|comparison|difference|change|versus|vs\.?|average|percent\w*|trend|per (?:person|resident|capita)|across|all boards|citywide|borough[- ]wide|city council|council district|school district|calendar|quarter)\b/i;
const yearRange = /\b\d{4}\s*[-/]\s*(?:fy\s*)?\d{2,4}\b/i;
const fiscalYear = /\b(?:fy[ -]*|fiscal[ -]+year\s+)(\d{4})\b(?![-/.]\d)/gi;
const unqualifiedYear = /\b(\d{4})\b(?![-/.]\d)/gi;
const boardRemainder = new RegExp(`\\b${communityBoroughPattern}\\b`, 'gi');
const missingYearPhrase = /\b(?:this|last|next|current|previous|coming)\s+(?:fiscal\s+)?year\b/gi;
const budgetWords = /\b(?:show|tell|give|find|check|look|up|can|could|would|please|let|me|you|what|how(?: (?:big|large))?|much|was|were|did|does|is|had|has|have|receive|received|get|got|total|(?:expense )?budget|adopted|original|approved|allocat(?:e|ed|ion)|appropriat(?:e|ed|ion)|for|of|in|at|near|around|on|during|to|from|by|as|the|an?|community|board|district|cd|cb|nyc|new york city|year|fiscal|breakdown)\b/gi;
const unsupported = { kind: 'unsupported' as const, message: 'This lookup covers the adopted budget for one NYC community board and one fiscal year.' };

function normalize(text: string) {
  return text.trim().replace(/[‐‑‒–—]/g, '-').replace(/\s+/g, ' ');
}

export function isCommunityBudgetQuestion(question: string) {
  const text = normalize(question);
  return !laws.test(text) && !budgetProcedure.test(text) && financialTerms.test(text)
    && (boardTerms.test(text) || namedBoard.test(text) || hasNumberedCommunityBoardOrDistrict(text));
}

function yearsIn(text: string) {
  const values = new Set<number>();
  const removeYear = (_: string, year: string) => { values.add(Number(year)); return ' '; };
  const rest = text.replace(fiscalYear, removeYear).replace(unqualifiedYear, removeYear);
  return { values, rest };
}

function detailYear(value: string) {
  const match = /^(?:(?:fy[ -]*|fiscal[ -]+year\s+))?(\d{4})\s*[?.!]?$/.exec(normalize(value).toLowerCase());
  return match ? Number(match[1]) : undefined;
}

export function parseCommunityBudgetQuestion(question: string, { districtId, detail }: CommunityBudgetContext = {}): CommunityBudgetQuery {
  const text = normalize(question);
  if (hasOutsideNYCAddress(text)) return { kind: 'unsupported', message: 'The budget snapshot covers NYC community boards.' };
  if (!isCommunityBudgetQuestion(text) || text.length > 500 || unsupportedScope.test(text) || yearRange.test(text)) return unsupported;
  const address = findAddressSpan(text, text.length, true);
  const withoutAddress = address ? text.slice(0, address.start) + ' ' + text.slice(address.end) : text;
  const boards = parseCommunityDistricts(withoutAddress, districtId, true);
  const years = yearsIn(boards.rest);
  if (boards.values.size > 1 || years.values.size > 1 || address && boards.values.size) return unsupported;

  const scope = !boards.values.size ? withoutCommunityNeighborhood(years.rest) : years.rest;
  const otherWords = scope.replace(/\bwhat['’]s\b/gi, 'what is').replace(/['’]s\b/gi, '').replace(/[’']/g, '')
    .replace(missingYearPhrase, '').replace(budgetWords, '');
  const withoutBorough = otherWords.replace(boardRemainder, '');
  if (withoutBorough.replace(/[,.?!#()\s]/g, '') || (boards.values.size && withoutBorough !== otherWords)) return unsupported;

  const boardId = !boards.incomplete && boards.values.values().next().value
    || (detail?.board && parseCommunityDistrictDetail(normalize(detail.board), districtId, true));
  if (!boardId) return { kind: 'clarify', missing: 'board', prompt: 'Which NYC community board? Include the borough and board number, such as Brooklyn Community Board 4.' };
  const fiscalYear = years.values.values().next().value ?? (detail?.year && detailYear(detail.year));
  if (!fiscalYear) return { kind: 'clarify', missing: 'year', prompt: 'Which fiscal year should I look up? For example, FY2027.' };
  return { kind: 'ready', parameters: { boardId, fiscalYear } };
}
