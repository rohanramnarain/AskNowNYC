import { hasAddressText, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import assetUrl from './school-funding-2024-25.json.gz?url';

export const schoolFundingReport = 'https://infohub.nyced.org/reports/government-reports/report-on-fair-student-funding/';
export const schoolFundingWorkbook = 'https://infohub.nyced.org/docs/default-source/default-document-library/sy-2024-2025-report.xlsx';
export const schoolPointSource = 'https://data.cityofnewyork.us/d/jfju-ynrr';
export const schoolFundingYear = '2024–25';
export const schoolFundingExample = 'How much Fair Student Funding did P.S. 261 in Brooklyn receive in 2024–25?';
export const schoolFundingNearbyExample = 'Show school funding near [NYC address] in 2024–25.';

const boroughNames = { M: 'Manhattan', X: 'Bronx', K: 'Brooklyn', Q: 'Queens', R: 'Staten Island' } as const;
const fundingTopic = /\b(?:fair student funding|fsf|(?:public )?schools? (?:funding|budgets?|allocations?)|(?:funding|budgets?|allocations?) (?:for|at|near) (?:public )?schools?)\b/i;
const budgetTerms = /\b(?:funding|funded|budgets?|allocations?|allocated)\b/i;
const schoolCode = /\b(?:\d{2})?[kmqxr]\d{3}\b/i;
const schoolLabel = /\b(?:[pimhj]\s*\.?\s*(?:s|h\.?\s*s)\.?\s*|(?:elementary|middle|high|public) school\s+|school\s+(?:no\.?\s*)?#\s*)\d{1,3}\b/i;
const supportedYear = /\b(?:(?:in|for|during)\s+)?(?:2024\s*[-–—/]\s*(?:20)?25|fy\s*2025)\b/gi;
const timeWords = /\b(?:19|20)\d{2}\b|\b(?:current(?:ly)?|today|(?:this|last|next) (?:school |fiscal )?year)\b/i;
const unsupportedMeasure = /\b(?:actual spending|spent|expenditures?|tuition|per (?:pupil|student)|percentage|percent|compare|entire (?:school )?budget|total (?:school )?budget|how many|all schools|citywide|district[- ]wide)\b/i;
const nearPlace = /\b(?:near(?:by)?|around|closest|by my address|within)\b/i;
const stopWords = new Set(('a about an and at borough budget budgets check city code did district fair find for funded funding get give given had has how ' +
  'in is list look me much nyc of on please public received receive receiving school schools show student the to up was were what which year fiscal ' +
  'allocation allocations allocated fsf got amount did has give me its s').split(' '));

type School = {
  dbn: string;
  name: string;
  allocationCents: number | null;
  building: string | null;
  point: MapLocation['point'] | null;
};
type Snapshot = { version: number; schoolYear: string; rows: School[] };
type SchoolFundingRequest = { scope: 'school'; text: string }
  | { scope: 'nearby'; location: MapLocation }
  | { scope: 'unavailable'; message: string };
type SchoolWithDistance = { school: School; miles: number };
export type SchoolFundingResult =
  | { kind: 'school-funding'; school: School; replay: string }
  | { kind: 'school-funding-choices'; schools: School[] }
  | { kind: 'school-funding-nearby'; location: MapLocation; radius: number; matches: SchoolWithDistance[] }
  | { kind: 'school-funding-unavailable'; message: string };

const loadSchools = retryableSnapshot(async () => {
  const data = await readSnapshotJSON(assetUrl) as Snapshot;
  if (data.version !== 1 || data.schoolYear !== schoolFundingYear || !Array.isArray(data.rows)) {
    throw new Error('Unrecognized school funding snapshot.');
  }
  return data.rows.map(school => ({ school, names: normalizeName(school.name).split(' ') }));
});

export const schoolBorough = (school: School) => boroughNames[school.dbn[2] as keyof typeof boroughNames];
export const schoolProfile = (school: School) => `https://www.schools.nyc.gov/schools/${school.dbn.slice(2)}`;
export const schoolFundingQuestion = (school: School) => `How much Fair Student Funding did ${school.dbn} receive in ${schoolFundingYear}?`;

export function isSchoolFundingQuestion(text: string) {
  return fundingTopic.test(text) || budgetTerms.test(text) && (schoolCode.test(text) || schoolLabel.test(text))
    || /^\s*(?:\d{2})?[kmqxr]\d{3}\s*\??\s*$/i.test(text);
}

export function isSchoolFundingDraft(text: string, inNeighborhoodData = false) {
  return isSchoolFundingQuestion(text) || schoolLabel.test(text)
    || /^\s*(?:\d{2})?[kmqxr]\d{2,3}\s*$/i.test(text)
    || inNeighborhoodData && schoolCode.test(text);
}

function withoutYear(text: string) {
  return text.replace(supportedYear, ' ');
}

function normalizeName(text: string) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/\b([pimh])\s*\.\s*s\.?/g, '$1s')
    .replace(/\bj\s*\.\s*h\s*\.\s*s\.?/g, 'jhs')
    .replace(/\b([pimh]s|jhs)(?=\d)/g, '$1 ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b0+(?=\d)/g, '');
}

export function parseSchoolFundingQuestion(text: string, location?: MapLocation): SchoolFundingRequest {
  const spanText = withoutYear(text).trim();
  if (hasOutsideNYCAddress(spanText)) {
    return { scope: 'unavailable', message: 'Enter a New York City address or a NYC public school name or code.' };
  }
  if (timeWords.test(spanText)) {
    return { scope: 'unavailable', message: `The local school funding snapshot covers ${schoolFundingYear} (FY 2025).` };
  }
  if (unsupportedMeasure.test(spanText) && !/\btotal (?:fair student funding|fsf)\b/i.test(spanText)) {
    return { scope: 'unavailable', message: `Ask for one school’s ${schoolFundingYear} Fair Student Funding allocation.` };
  }
  if (nearPlace.test(spanText) && !schoolCode.test(spanText) && !schoolLabel.test(spanText)) {
    return location ? { scope: 'nearby', location }
      : { scope: 'unavailable', message: 'Enter a NYC street address and pick an address suggestion to find nearby public schools.' };
  }
  if (location && !schoolCode.test(spanText) && !schoolLabel.test(spanText) && hasAddressText(spanText)) {
    return { scope: 'nearby', location };
  }
  return { scope: 'school', text: spanText };
}

async function matchSchools(text: string, suggest = false): Promise<School[]> {
  const code = schoolCode.exec(text)?.[0].toUpperCase()
    ?? (suggest ? /^\s*((?:\d{2})?[kmqxr]\d{2})\s*$/i.exec(text)?.[1].toUpperCase() : undefined);
  const borough = Object.values(boroughNames).find(name => new RegExp(`\\b${name}\\b`, 'i').test(text));
  const query = normalizeName(text).replace(/\bstaten island\b/g, ' ');
  const terms = [...new Set(query.split(' ').filter(term =>
    term && !stopWords.has(term) && !Object.values(boroughNames).some(name => name.toLowerCase() === term)))];
  if (!code && !terms.some(term => !['ps', 'is', 'ms', 'hs', 'jhs'].includes(term))) return [];
  const eligible = (await loadSchools()).filter(({ school }) => !borough || schoolBorough(school) === borough);
  if (code) {
    return eligible.filter(({ school }) => school.dbn === code || school.dbn.slice(2) === code
      || suggest && code.length < 4 && school.dbn.slice(2).startsWith(code)).map(({ school }) => school);
  }
  return eligible.flatMap(({ school, names }) => {
    const matches = (term: string) => names.includes(term) || suggest && /^\d+$/.test(term)
      && names.some(word => /^\d+$/.test(word) && word.startsWith(term))
      || suggest && /^[a-z]{2,}$/.test(term) && names.some(word => word.startsWith(term));
    return terms.every(matches) ? [{ school, score: terms.filter(term => names.includes(term)).length }] : [];
  }).sort((a, b) => b.score - a.score || a.school.dbn.localeCompare(b.school.dbn)).map(({ school }) => school);
}

export async function suggestFundingSchools(text: string) {
  const request = parseSchoolFundingQuestion(text);
  if (request.scope !== 'school') return [];
  return (await matchSchools(request.text, true)).slice(0, 5);
}

export async function lookupSchoolFunding(request: SchoolFundingRequest): Promise<SchoolFundingResult> {
  if (request.scope === 'unavailable') return { kind: 'school-funding-unavailable', message: request.message };
  if (request.scope === 'nearby') {
    const matches = (await loadSchools()).flatMap(({ school }) => school.point
      ? [{ school, miles: distanceMiles(request.location.point, school.point) }] : [])
      .filter(({ miles }) => miles <= 2).sort((a, b) => a.miles - b.miles || a.school.dbn.localeCompare(b.school.dbn)).slice(0, 8);
    if (!matches.length) return { kind: 'school-funding-unavailable', message: 'I found no schools with published locations within two miles of that address.' };
    return { kind: 'school-funding-nearby', location: request.location, radius: Math.max(0.3, matches.at(-1)!.miles * 1.12), matches };
  }
  const matches = await matchSchools(request.text);
  const [school] = matches;
  if (!school) {
    return { kind: 'school-funding-unavailable', message: 'Enter a NYC public school name or code, or search for school funding near a NYC street address.' };
  }
  if (matches.length > 1) return { kind: 'school-funding-choices', schools: matches };
  return { kind: 'school-funding', school, replay: schoolFundingQuestion(school) };
}
