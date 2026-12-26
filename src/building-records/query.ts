import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { canonicalizeCivicServices } from '../civic-dictionary/services';
import { isAfterHoursConstructionQuestion } from '../after-hours/query';
import { isContractTimelineQuestion, parseContractTimelineQuestion } from './contract-timeline';
import type { PermitSourceRecord } from './permit-record';

export const buildingAddressPrompt = 'Which NYC street address should I check for open HPD housing violations?';
export const buildingQuestion = 'Does the building at 101 Post Ave, Manhattan have any open housing violations?';
export const buildingQuestionDraft = 'Does the building at [NYC address] have any open housing violations?';
export const rentAddressPrompt = 'Which NYC street address should I check in the rent-stabilized building lists?';
export const rentQuestionDraft = 'Is the building at [NYC address] on the rent-stabilized building list?';
export const rentQuestion = rentQuestionDraft.replace('[NYC address]', '101 Post Ave, Manhattan');
export const housingDraft = 'Check HPD records, rent stabilization, and tenant rights at [NYC address].';
export const housingExample = housingDraft.replace('[NYC address]', '101 Post Ave, Manhattan');
export const permitDraft = 'Which construction permits were issued for [NYC address]?';
export const permitWorkDraft = 'What happened to the data center work at [NYC address]?';
export const permitExample = permitWorkDraft.replace('[NYC address]', '375 Pearl St, Manhattan');
export const permitAddressPrompt = 'Which NYC street address should I check for construction permits?';

// Only these general questions can carry a building back to the housing tools.
// The law search receives the question alone, never a building's records or address.
export const tenantTopics = [
  { label: 'Winter heat', question: 'How warm does my landlord have to keep my apartment in winter?' },
  { label: 'Hot water', question: 'What is the minimum hot water temperature required in my apartment?' },
  { label: 'Pest inspections', question: 'How often must a landlord inspect a multiple dwelling for pests?' },
  { label: 'Lead paint reports', question: 'Must my landlord give me a copy of a lead paint investigation report?' },
] as const;
export type TenantTopic = typeof tenantTopics[number];
export const isTenantTopic = (question: string) => tenantTopics.some(topic => topic.question === question);
export type HousingDestination = 'hpd' | 'rent' | 'overview' | 'permits' | TenantTopic;
export type ExploreHousing = (destination: HousingDestination, location: MapLocation) => void;

const recordTopic = /\b(?:(?:open\s+)?(?:housing(?:\s+(?:maintenance\s+)?code)?|hpd)\s+violations?|(?:open|outstanding)\s+violations?|(?:hpd\s+)?building\s+records|hpd\s+records?)\b|^hpd[?.!\s]*$/i;
const reportingOrLaw = /\b(?:how (?:do|can|should|would) (?:i|we|you) (?:report|file|clear|fix|correct|dismiss|challenge|remove|pay)|what (?:does|is) (?:the law|a housing violation|an hpd violation)|do(?:es)? .+ count as|can .+ be (?:a violation|fined)|is .+ (?:allowed|legal|illegal|an? (?:hpd |housing )?violation))\b/i;
const otherRecords = /\b(?:dob|oath|construction\s+code|noise|parking|traffic|sanitation)\s+(?:code\s+)?violations?\b/i;
const narrowerQuestion = /\b(?:closed|past|historical|since|last (?:year|month)|class [abci]|311 complaints?)\b/i;

export type BuildingRecordsContext = { address?: MapLocation; buildingId?: number; permitBin?: string; permitRecord?: PermitSourceRecord };

const permitTopic = /\b(?:(?:dob(?: now)?|building|construction|renovation|demolition|plumbing|sprinkler|scaffold(?:ing)?) permits?|(?:construction|building|permit) history|dob (?:now )?(?:work|filings?|jobs?|records?)|construction (?:work|jobs?|filings?)|permits? (?:issued |filed )?(?:at|for) (?:\d|this building|my building)|(?:being|getting) built|[BMQSX]\d{8}-[A-Z]\d-[A-Z]{2})\b/i;
const specificWork = /\b(?:data[-\s]?cent(?:er|re)s?|sprinklers?|scaffold(?:s|ing)?|sidewalk sheds?|solar panels?|plumbing|demolition|boilers?|elevators?|electrical)\b/i;
const buildingFeeSubject = /\b(?:dob|(?:building|construction|demolition|plumbing|sprinkler|scaffold(?:ing)?) permits?)\b/i;
const filingPaymentSubject = /\b(?:permits?|filings?|applications?|fees?)\b/i;
const paymentIntent = /^(?:(?:please|could you|can you|would you)\s+)*pay\b|\b(?:paying|submit(?:ting)? (?:a |the |my )?payments?|mak(?:e|ing) (?:a |the |my )?payments?|payment (?:portal|instructions)|(?:can|could|should|may) (?:i|we|you) pay|(?:how|where)\b[^?!.;]{0,50}\bpay|(?:my|our)\b[^?!.;]{0,45}\b(?:fees? (?:due|i owe)|outstanding balance))\b/i;

export const dobPaymentHelp = {
  prompt: 'Use DOB’s payment instructions for filing or permit fees. AskNowNYC can’t make a payment or check your balance.',
  source: {
    label: 'DOB NOW payment instructions',
    url: 'https://www.nyc.gov/site/buildings/industry/payment-buildfaqs.page',
  },
};

export function isDobPermitPayment(question: string) {
  const text = canonicalizeCivicServices(question.trim(), 'DOB');
  return buildingFeeSubject.test(text) && filingPaymentSubject.test(text) && paymentIntent.test(text);
}

export function isPermitHistoryQuestion(question: string) {
  const text = canonicalizeCivicServices(question, 'DOB');
  if (isDobPermitPayment(question) || isAfterHoursConstructionQuestion(text) || reportingOrLaw.test(text) || otherRecords.test(text)
    || /\b(?:after[- ]hours?|variances?|ahvs?|laws?|rules?|allowed|required|legal|need|apply|park projects?|parking|street events?|outdoor dining|liquor|licensed)\b/i.test(text)) return false;
  return permitTopic.test(text) || /\b(?:what (?:is|was) built|bis permit|construction at|permits? (?:has|does) (?:this|my) building)\b/i.test(text)
    || specificWork.test(text) && /\b(?:permits?|construction|work|project|signed[- ]off|job|filing|status|what happened)\b/i.test(text);
}

const rentTopic = /\brent[\s-]+stabili[sz](?:ed|ation)\b/i;
const rentLegalQuestion = /\b(?:rights?|legal|laws?|window guards?|window fall prevention devices?|evict\w*|increase\w*|renew\w*|qualif\w*|overcharg\w*|deregulat\w*|eligib\w*|(?:what|how) (?:is|does) rent[\s-]+stabili[sz]ation)\b/i;
const rentStatusQuestion = /\b(?:is|are|check|find|look\s*up|listed|registered|registration|list(?:ings?)?|status|whether|do i live)\b/i;

export function isHousingOverviewQuestion(question: string) {
  if (reportingOrLaw.test(question) || otherRecords.test(question)
    || /\b(?:evict\w*|increases?|renew\w*|overcharg\w*|eligib\w*|illegal|sue|laws?)\b/i.test(question)) return false;
  const records = recordTopic.test(question) || /\bhpd\b/i.test(question);
  const rent = rentTopic.test(question);
  const rights = /\b(?:tenant|renter)s?[’']? rights\b/i.test(question);
  return (records && (rent || rights))
    || /\bhousing (?:journey|overview|check)\b/i.test(question)
    || /^(?:what are (?:my |the )?|show (?:me )?(?:my )?)?(?:tenant|renter)s?[’']? rights (?:at|for) (?:\d|\[NYC address\]|(?:this|my|that|the same) (?:building|address)\b)/i.test(question.trim());
}

export function wantsHousingSavedPlace(question: string) {
  return /\b(?:(?:my|that|this|the same) (?:address|building)|here)\b/i.test(question) && isBuildingRecordsQuestion(question);
}

export function isRentStabilizationQuestion(question: string) {
  return rentTopic.test(question) && rentStatusQuestion.test(question) && !rentLegalQuestion.test(question) && !isHousingOverviewQuestion(question);
}

export function isBuildingRecordsQuestion(question: string) {
  const wording = canonicalizeCivicServices(question.trim(), 'HPD', 'DOB');
  return isContractTimelineQuestion(question) || isPermitHistoryQuestion(question) || isHousingOverviewQuestion(question) || isRentStabilizationQuestion(question)
    || recordTopic.test(wording) && !reportingOrLaw.test(wording) && !otherRecords.test(wording);
}

export function validHpdBuildingId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseBuildingRecordsQuestion(question: string, context: BuildingRecordsContext) {
  if (context.permitRecord) return { kind: 'ready', parameters: { lookup: 'shared-permit', record: context.permitRecord } } as const;
  if (isDobPermitPayment(question)) return { kind: 'unsupported', message: dobPaymentHelp.prompt } as const;
  if (isContractTimelineQuestion(question)) return parseContractTimelineQuestion(question, context.address?.label);
  if (isPermitHistoryQuestion(question)) {
    if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'Permit history covers NYC street addresses.' } as const;
    const address = findAddressSpan(question, question.length, true);
    const terms = address ? question.slice(0, address.start) + question.slice(address.end) : question;
    if (/\b(?:19|20)(?!26\b)\d{2}\b|\blast year\b/i.test(terms)) {
      return { kind: 'unsupported', message: 'This snapshot covers construction permits issued from January 1 through December 18, 2026.' } as const;
    }
    if (!context.address) return { kind: 'clarify', missing: 'address', prompt: permitAddressPrompt } as const;
    return { kind: 'ready', parameters: { lookup: 'permits', address: context.address, question: terms, bin: context.permitBin } } as const;
  }
  if (isHousingOverviewQuestion(question)) {
    if (hasOutsideNYCAddress(question)) return { kind: 'unsupported', message: 'The housing overview covers NYC street addresses.' } as const;
    if (narrowerQuestion.test(question)) return { kind: 'unsupported', message: 'This housing overview covers open HPD records and building registrations in the dated snapshots.' } as const;
    return context.address
      ? { kind: 'ready', parameters: { address: context.address, lookup: 'housing', buildingId: context.buildingId } } as const
      : { kind: 'clarify', missing: 'address', prompt: 'Which NYC street address should I check for housing records?' } as const;
  }
  if (isRentStabilizationQuestion(question)) {
    if (hasOutsideNYCAddress(question)) {
      return { kind: 'unsupported', message: 'The published rent-stabilized building lists cover street addresses in New York City.' } as const;
    }
    return context.address
      ? { kind: 'ready', parameters: { address: context.address, lookup: 'rent-stabilization' } } as const
      : { kind: 'clarify', missing: 'address', prompt: rentAddressPrompt } as const;
  }
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'The HPD building snapshot covers street addresses in New York City.' } as const;
  }
  const wording = canonicalizeCivicServices(question, 'DOB', '311');
  if (narrowerQuestion.test(wording) || rentTopic.test(wording) || otherRecords.test(wording)) {
    return { kind: 'unsupported', message: 'This lookup covers the building’s current open HPD records in the dated snapshot. Check HPD Online for other housing records.' } as const;
  }
  if (!context.address) return { kind: 'clarify', missing: 'address', prompt: buildingAddressPrompt } as const;
  return { kind: 'ready', parameters: { address: context.address, buildingId: context.buildingId } } as const;
}
