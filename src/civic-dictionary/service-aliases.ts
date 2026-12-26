// AskNowNYC wording variants. Each parser still checks the requested subject, filter, and place.
export const linkKioskTerms = /\blink(?:\s*nyc|[\s-]+kiosks?)\b/i;
export const statenIslandRailwayTerms = /\b(?:staten island railway|sir(?!\s*[,!]))\b/i;
const cityRecordName = String.raw`(?:city record(?: online)?|crol)`;
const hearingNoticeAttribution = String.raw`(?:(?:(?:is|are|was|were)\s+)?(?:published|listed|posted|announced|reported|appeared|appear)\s+)?(?:in|on|by|from)`;
export const cityRecordHearingTerms = new RegExp(String.raw`\b(?:${cityRecordName}\s+(?:public\s+)?hearings?|hearings?\s+${hearingNoticeAttribution}\s+(?:the\s+)?${cityRecordName})\b`, 'i');
export const parksAgencyTerms = /\b(?:dpr|department of parks(?: and recreation)?)\b/i;
export const sanitationAgencyTerms = /\b(?:dsny|department of sanitation)\b/i;
export const organicsTerms = /\b(?:organics|food scraps?|compost(?:ing)?)\b/i;
export const publicComputerAliases = /\b(?:library|public) (?:pc|desktop)s?\b/i;
export const foodPantryTerms = /\b(?:(?:food\s+)?pantr(?:y|ies)|food banks?|free groceries)\b/i;
export const snapProgramTerms = /\b(?:snap|food stamps?|supplemental nutrition assistance program)\b/i;
