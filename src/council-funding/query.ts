import { findAddressSpan, hasAddressText, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { civicAgencyLabel, completeCivicTerm, matchCivicTerms, normalizeCivicTerm } from '../civic-dictionary';
import { hasNumberedCommunityBoardOrDistrict as communityBoard } from '../locations/community-districts';

export const councilSchedule = 'https://council.nyc.gov/budget/schedule-c/';
export const councilSchedulePdf = 'https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/06/Fiscal-2027-Schedule-C-Final-3.pdf';
export const councilFundingProvenance = `${import.meta.env?.BASE_URL ?? '/'}council-funding/PROVENANCE.json`;
export const councilFundingDraft = 'What tenant services did the Council member for [NYC address] fund in FY2027?';
export const councilFundingExample = councilFundingDraft.replace('[NYC address]', '360 Adams St, Brooklyn');
export const councilFundingPlacePrompt = 'Which NYC Council district, Council member, or street address should I check?';

const schedule = /\bschedule\s+c\b|\bdiscretionary (?:funding|awards?|grants?|allocations?|designations?)\b/i;
const awardWords = /\b(?:fund(?:ing|ed|s)?|awards?|grants?|allocat(?:e[ds]?|ions?)|designat(?:e[ds]?|ions?))\b/i;
const councilWords = /\b(?:council\s*(?:member|district|person|funding|awards?|grants?)|city council)\b/i;
const nonCouncil = /\b(?:IRS|tax (?:returns?|forms?)|form 1040|federal tax|self[- ]employ(?:ed|ment))\b/i;
const unsupported = /\b(?:already paid|disburs\w*|actual (?:payments?|spending)|how (?:do|can) .*apply|application deadline|capital (?:projects?|funding|budgets?))\b/i;
const districtPattern = /\b(?:city\s+)?council\s+(?:district|dist\.?)\s*#?\s*(\d{1,2})\b/gi;
const shortDistrictPattern = /(?<!community )\bdistrict\s*#?\s*(\d{1,2})\b/gi;
const yearPattern = /\b(?:fy\s*|fiscal year\s*)((?:19|20)\d{2}|\d{2})\b|\b((?:19|20)\d{2})\b/gi;
const topics = [
  { label: 'tenant services', pattern: /\b(?:tenant|eviction|housing court|anti[- ]displacement)\w*\b/i },
  { label: 'food assistance', pattern: /\b(?:food|pantr(?:y|ies)|meals?|hunger|nutrition)\b/i },
  { label: 'youth programs', pattern: /\b(?:youth|after[- ]school|teens?|young people)\b/i },
  { label: 'arts and culture', pattern: /\b(?:arts?|cultur\w*|dance|theat(?:er|re)|music)\b/i },
  { label: 'senior services', pattern: /\b(?:seniors?|older (?:adults?|new yorkers)|aging)\b/i },
] as const;
export type FundingTopic = typeof topics[number]['label'];
export type CouncilFundingQuery = {
  district?: number; location?: MapLocation; agency?: string; topic?: FundingTopic;
};

function withoutAddress(question: string) {
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  return span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
}

function readDistricts(words: string) {
  const matches = [...words.matchAll(districtPattern)];
  if (!matches.length && !communityBoard(words)) matches.push(...words.matchAll(shortDistrictPattern));
  return [...new Set(matches.map(([, number]) => Number(number)))];
}

function readYears(words: string) {
  return [...new Set([...words.matchAll(yearPattern)].map(([, year, bare]) => Number(year?.length === 2 ? `20${year}` : year ?? bare)))];
}

function readTopics(words: string) {
  return topics.filter(({ pattern }) => pattern.test(words)).map(({ label }) => label);
}

export function isCouncilFundingQuestion(question: string) {
  if (nonCouncil.test(question)) return false;
  if (schedule.test(question)) return true;
  if (!awardWords.test(question)) return false;
  if (councilWords.test(question)) return true;
  return !communityBoard(question) && !!matchCivicTerms(withoutAddress(question)).members.length;
}

export function councilFundingQuestion(district: number | undefined, year = 2027, topic?: FundingTopic, agency?: string, label?: string) {
  const place = label ? ` for ${label}` : district ? ` for Council District ${district}` : ' near [NYC address]';
  return `Show FY${year} Schedule C awards${place}${topic ? ` for ${topic}` : ''}${agency ? ` through ${agency}` : ''}.`;
}

export function councilFundingSuggestions(question: string, selected: boolean) {
  if (nonCouncil.test(question) || unsupported.test(question)) return [];
  const words = withoutAddress(question);
  const awards = awardWords.test(words) && !communityBoard(words);
  const tail = words.trim().replace(new RegExp(`${awardWords.source}[.!?]*$`, 'i'), '').trim();
  const matches = completeCivicTerm(tail).filter(match => match.kind === 'member' || tail === words.trim());
  const routed = isCouncilFundingQuestion(question);
  if (!(selected || routed || awards && matches.some(match => match.kind === 'member')
    || /\bschedule\s+c?\b|\bdiscretionary\b/i.test(question))) return [];
  const parsed = matchCivicTerms(words);
  const districts = readDistricts(words);
  const years = readYears(words);
  const requestedTopics = readTopics(parsed.remaining);
  const [district] = districts;
  const [year = 2027] = years;
  const [topic] = requestedTopics;
  if (districts.length > 1 || years.length > 1 || requestedTopics.length > 1 || parsed.agencies.length > 1
    || district && parsed.members.length && !parsed.members.some(member => member.id === district)) return [];
  const [agency] = parsed.agencies;
  const [member] = parsed.members;
  const candidates = matches.length ? matches : parsed.members;
  const options = candidates.filter(match => match.kind !== 'member' || !district || match.id === district).map(match => {
    const id = match.kind === 'member' ? match.id : district ?? (parsed.members.length === 1 ? member.id : undefined);
    const code = match.kind === 'agency' ? match.id : parsed.agencies.length === 1 ? agency.id : undefined;
    return {
      question: councilFundingQuestion(id, year, topic, code),
      label: match.kind === 'member' ? `${match.label} · Council District ${match.id} · FY${year} awards`
        : `${match.label} (${match.id}) · FY${year} Council awards`,
    };
  }).filter(option => normalizeCivicTerm(option.question) !== normalizeCivicTerm(question));
  if (options.length) return options;
  if (!routed || communityBoard(words) || question.length > 160 || hasAddressText(question)) return [];
  const original = normalizeCivicTerm(question);
  const completion = councilFundingQuestion(district ?? (parsed.members.length === 1 ? member.id : undefined), year, topic,
    parsed.agencies.length === 1 ? agency.id : undefined);
  return original === normalizeCivicTerm(completion) ? [] : [{ question: completion }];
}

export function parseCouncilFundingQuestion(question: string, location?: MapLocation) {
  const words = withoutAddress(question);
  if (hasOutsideNYCAddress(question) || nonCouncil.test(words) || unsupported.test(words)) return {
    kind: 'unsupported', message: 'This lookup covers adopted FY2027 NYC Council Schedule C designations by Council district.',
  } as const;
  const years = readYears(words);
  if (years.some(year => year !== 2027)) return {
    kind: 'unsupported', message: 'The local Schedule C snapshot covers FY2027.',
  } as const;
  const entities = matchCivicTerms(words);
  const districts = readDistricts(words);
  const [district] = districts;
  const clarify = (prompt: string) => ({ kind: 'clarify', missing: 'district', prompt } as const);
  if (districts.length > 1 || district !== undefined && (district < 1 || district > 51)) {
    return clarify('Which one NYC Council district should I check? Enter a district from 1 to 51.');
  }
  if (!district && communityBoard(words)) {
    return clarify('Which City Council district should I check? Enter its number, Council member, or a NYC street address.');
  }
  if (!district && entities.members.length > 1) {
    return clarify(`Which Council member did you mean? ${entities.members.map(member =>
      `${member.label} (District ${member.id})`).join(' or ')}.`);
  }
  if (district && entities.members.length && !entities.members.some(member => member.id === district)) {
    return clarify('The Council member and district point to different places. Which one should I check?');
  }
  const agencyIds = entities.agencies.map(agency => agency.id);
  const combined = /\bdss\s*[/&]\s*hra\b|\bhra\s*[/&]\s*dss\b/i.test(words);
  const agency = combined && agencyIds.length === 2 && agencyIds.includes('DSS') && agencyIds.includes('HRA')
    ? 'DSS/HRA' : agencyIds[0];
  if (agencyIds.length > 1 && agency !== 'DSS/HRA') return {
    kind: 'clarify', missing: 'agency', prompt: `Which one agency should I check? ${agencyIds.map(id => civicAgencyLabel(id)).join(' or ')}.`,
  } as const;
  const requestedTopics = readTopics(entities.remaining);
  if (requestedTopics.length > 1) return {
    kind: 'clarify', missing: 'topic', prompt: `Which one purpose should I check? ${requestedTopics.join(' or ')}.`,
  } as const;
  if (!location && hasAddressText(question)) return clarify('Choose a matching NYC address or enter a Council district.');
  const memberDistrict = entities.members[0]?.id;
  if (!location && !district && !memberDistrict) return clarify(councilFundingPlacePrompt);
  return { kind: 'ready', parameters: {
    district: district ?? memberDistrict, location, agency, topic: requestedTopics[0],
  } } as const satisfies { kind: 'ready'; parameters: CouncilFundingQuery };
}

export function matchesFundingTopic(text: string, topic: FundingTopic) {
  return topics.some(item => item.label === topic && item.pattern.test(text));
}
