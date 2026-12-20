import { hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { canonicalizeCivicServices } from '../civic-dictionary/services';

export const buildingAddressPrompt = 'Which NYC street address should I check for open HPD housing violations?';
export const buildingQuestion = 'Does the building at 101 Post Ave, Manhattan have any open housing violations?';
export const buildingQuestionDraft = 'Does the building at [NYC address] have any open housing violations?';
export const rentAddressPrompt = 'Which NYC street address should I check in the rent-stabilized building lists?';
export const rentQuestionDraft = 'Is the building at [NYC address] on the rent-stabilized building list?';
export const rentQuestion = rentQuestionDraft.replace('[NYC address]', '101 Post Ave, Manhattan');
export const housingDraft = 'Check HPD records, rent stabilization, and tenant rights at [NYC address].';
export const housingExample = housingDraft.replace('[NYC address]', '101 Post Ave, Manhattan');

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
export type HousingDestination = 'hpd' | 'rent' | 'overview' | TenantTopic;
export type ExploreHousing = (destination: HousingDestination, location: MapLocation) => void;

const recordTopic = /\b(?:(?:open\s+)?(?:housing(?:\s+(?:maintenance\s+)?code)?|hpd)\s+violations?|(?:open|outstanding)\s+violations?|(?:hpd\s+)?building\s+records|hpd\s+records?)\b|^hpd[?.!\s]*$/i;
const reportingOrLaw = /\b(?:how (?:do|can|should|would) (?:i|we|you) (?:report|file|clear|fix|correct|dismiss|challenge|remove|pay)|what (?:does|is) (?:the law|a housing violation|an hpd violation)|do(?:es)? .+ count as|can .+ be (?:a violation|fined)|is .+ (?:allowed|legal|illegal|an? (?:hpd |housing )?violation))\b/i;
const otherRecords = /\b(?:dob|oath|construction\s+code|noise|parking|traffic|sanitation)\s+(?:code\s+)?violations?\b/i;
const narrowerQuestion = /\b(?:closed|past|historical|since|last (?:year|month)|class [abci]|311 complaints?)\b/i;

export type BuildingRecordsContext = { address?: MapLocation; buildingId?: number };

const rentTopic = /\brent[\s-]+stabili[sz](?:ed|ation)\b/i;
const rentLegalQuestion = /\b(?:rights?|legal|laws?|window guards?|window fall prevention devices?|evict\w*|increase\w*|renew\w*|qualif\w*|overcharg\w*|deregulat\w*|eligib\w*|(?:what|how) (?:is|does) rent[\s-]+stabili[sz]ation)\b/i;
const rentStatusQuestion = /\b(?:is|are|check|find|look\s*up|listed|registered|registration|list|status|whether|do i live)\b/i;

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
  return isHousingOverviewQuestion(question) || isRentStabilizationQuestion(question)
    || recordTopic.test(wording) && !reportingOrLaw.test(wording) && !otherRecords.test(wording);
}

export function validHpdBuildingId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseBuildingRecordsQuestion(question: string, context: BuildingRecordsContext) {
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
