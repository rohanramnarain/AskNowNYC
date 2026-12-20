import { hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { canonicalizeCivicServices } from '../civic-dictionary/services';

export const buildingAddressPrompt = 'Which NYC street address should I check for open HPD housing violations?';
export const buildingQuestion = 'Does the building at 101 Post Ave, Manhattan have any open housing violations?';
export const buildingQuestionDraft = 'Does the building at [NYC address] have any open housing violations?';
export const rentAddressPrompt = 'Which NYC street address should I check in the rent-stabilized building lists?';
export const rentQuestionDraft = 'Is the building at [NYC address] on the rent-stabilized building list?';
export const rentQuestion = rentQuestionDraft.replace('[NYC address]', '101 Post Ave, Manhattan');

const recordTopic = /\b(?:(?:open\s+)?(?:housing(?:\s+(?:maintenance\s+)?code)?|hpd)\s+violations?|(?:open|outstanding)\s+violations?|(?:hpd\s+)?building\s+records|hpd\s+records?)\b|^hpd[?.!\s]*$/i;
const reportingOrLaw = /\b(?:how (?:do|can|should|would) (?:i|we|you) (?:report|file|clear|fix|correct|dismiss|challenge|remove|pay)|what (?:does|is) (?:the law|a housing violation|an hpd violation)|do(?:es)? .+ count as|can .+ be (?:a violation|fined)|is .+ (?:allowed|legal|illegal|an? (?:hpd |housing )?violation))\b/i;
const otherRecords = /\b(?:dob|oath|construction\s+code|noise|parking|traffic|sanitation)\s+(?:code\s+)?violations?\b/i;
const narrowerQuestion = /\b(?:closed|past|historical|since|last (?:year|month)|class [abci]|rent[ -]stabili[sz](?:ed|ation)|311 complaints?)\b/i;

export type BuildingRecordsContext = { address?: MapLocation; buildingId?: number };

const rentTopic = /\brent[\s-]+stabili[sz](?:ed|ation)\b/i;
const rentLegalQuestion = /\b(?:rights?|legal|laws?|window guards?|window fall prevention devices?|evict\w*|increase\w*|renew\w*|qualif\w*|overcharg\w*|deregulat\w*|eligib\w*|(?:what|how) (?:is|does) rent[\s-]+stabili[sz]ation)\b/i;
const rentStatusQuestion = /\b(?:is|are|check|find|look\s*up|listed|registered|registration|list|status|whether|do i live)\b/i;

export function isRentStabilizationQuestion(question: string) {
  return rentTopic.test(question) && rentStatusQuestion.test(question) && !rentLegalQuestion.test(question);
}

export function isBuildingRecordsQuestion(question: string) {
  const wording = canonicalizeCivicServices(question.trim(), 'HPD', 'DOB');
  return isRentStabilizationQuestion(question)
    || recordTopic.test(wording) && !reportingOrLaw.test(wording) && !otherRecords.test(wording);
}

export function validHpdBuildingId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseBuildingRecordsQuestion(question: string, context: BuildingRecordsContext) {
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
  if (narrowerQuestion.test(wording) || otherRecords.test(wording)) {
    return { kind: 'unsupported', message: 'This lookup covers the building’s current open HPD records in the dated snapshot. Check HPD Online for other housing records.' } as const;
  }
  if (!context.address) return { kind: 'clarify', missing: 'address', prompt: buildingAddressPrompt } as const;
  return { kind: 'ready', parameters: { address: context.address, buildingId: context.buildingId } } as const;
}
