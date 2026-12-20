// Local aliases for the City plan and its enacted law. Program names are context for the law question.
export const broadbandPlanName = /\b(?:(?:broadband|(?:home )?internet)(?: (?:master|preliminary|strategic|affordability(?: and adoption)?))?|get online nyc(?:[’']s)?) plans?\b/i;
export const broadbandPlanLaw = /\b(?:broadband|internet) (?:law|regulations?)\b|\b23-314\b|\b(?:local law|ll)\s*(?:no\.\s*)?(?:153\s*(?:of\s*|[/–-]\s*|\(\s*|\s+)2025\b|2025\s*[/–-]\s*153\b)/i;
export const broadbandProgram = /\b(?:neighborhood internet|liberty link)\b/i;
export const cityBroadbandContext = /\b(?:nyc|new york city|the city|oti|office of technology and innovation|internet master plans?|internet affordability and adoption plans?|preliminary (?:internet|broadband) plans?)\b/i;
export const internetProviderTerms = /\b(?:providers?|isps?)\b/i;
export const providerPolicyTerms = /\b(?:(?:usage|data|privacy|(?:isps?|providers?)(?:[’']s?)?) polic(?:y|ies)|terms of (?:use|service))\b/i;
