import { hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';

export const buildingAddressPrompt = 'Which NYC street address should I check for open HPD housing violations?';
export const buildingQuestion = 'Does the building at 101 Post Ave, Manhattan have any open housing violations?';
export const buildingQuestionDraft = 'Does the building at [NYC address] have any open housing violations?';

const recordTopic = /\b(?:(?:open\s+)?(?:housing(?:\s+(?:maintenance\s+)?code)?|hpd)\s+violations?|(?:open|outstanding)\s+violations?|building\s+records)\b/i;
const reportingOrLaw = /\b(?:how (?:do|can|should|would) (?:i|we|you) (?:report|file|clear|fix|correct|dismiss|challenge|remove|pay)|what (?:does|is) (?:the law|a housing violation|an hpd violation)|do(?:es)? .+ count as|can .+ be (?:a violation|fined)|is .+ (?:allowed|legal|illegal|an? (?:hpd |housing )?violation))\b/i;
const otherRecords = /\b(?:dob|oath|construction\s+code|noise|parking|traffic|sanitation)\s+(?:code\s+)?violations?\b/i;
const narrowerQuestion = /\b(?:closed|past|historical|since|last (?:year|month)|class [abci]|rent[ -]stabili[sz](?:ed|ation)|311 complaints?)\b/i;

export type BuildingRecordsContext = { address?: MapLocation; buildingId?: number };

export function isBuildingRecordsQuestion(question: string) {
  return recordTopic.test(question) && !reportingOrLaw.test(question) && !otherRecords.test(question);
}

export function validHpdBuildingId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseBuildingRecordsQuestion(question: string, context: BuildingRecordsContext) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'The HPD building snapshot covers street addresses in New York City.' } as const;
  }
  if (narrowerQuestion.test(question) || otherRecords.test(question)) {
    return { kind: 'unsupported', message: 'This lookup covers the building’s current open HPD records in the dated snapshot. Check HPD Online for other housing records.' } as const;
  }
  if (!context.address) return { kind: 'clarify', missing: 'address', prompt: buildingAddressPrompt } as const;
  return { kind: 'ready', parameters: { address: context.address, buildingId: context.buildingId } } as const;
}
