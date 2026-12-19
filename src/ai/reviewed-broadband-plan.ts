import type { EvidencePassage } from './grounding';
import { reviewedInsufficient, reviewMatchingClauses, type ReviewedRule } from './reviewed-evidence';

const broadbandPlan = /\b(?:broadband|internet)(?: (?:master|preliminary|strategic))? plans?\b/i;
const broadbandLaw = /\b(?:broadband|internet) (?:law|regulations?)\b|\b23-314\b/i;
const legalIntent = /\b(?:law|rules?|legal|mandat\w*|must|required?|requires?|(?:have|has|need) to|disclos\w*|tell|includ\w*|ban\w*|prohibit\w*|privacy|polic(?:y|ies))\b/i;
const cityPlan = /\b(?:nyc|new york city|the city|internet master plans?|preliminary (?:internet|broadband) plans?)\b/i;
const providerPolicies = /\b(?:(?:usage|data|privacy) polic(?:y|ies)|terms of (?:use|service))\b/i;
const disclosure = /\b(?:disclos\w*|tell|includ\w*|list|publish\w*|report\w*|explain\w*|describe\w*)\b/i;
const restrictionQuestion = /\b(?:surveillance|spy|spying|browsing history|secondary (?:uses?|purposes?))\b|\b23-314\s*\((a|h)\)\s*(?:,\s*(?:and\s+)?|and\s+)(?:§\s*23-314\s*)?\((?!\1\))[ah]\)/i;
const providerPractice = /\b(?:my|our|this|that) (?:(?:internet (?:service )?)?provider|isp) (?:actually )?(?:keeps?|retains?|stores?|records?|shares?|sells?|logs?|tracks?|collects?|transfers?|analy[sz]es?|sp(?:y|ies)|monitors?)\b/i;
const practiceQualifier = /\b(?:actually|in practice)\b/i;
const providers = /\b(?:providers?|isps?)\b/i;
const ban = /\b(?:ban\w*|prohibit\w*)\b/i;

export function isBroadbandPlanLawQuestion(question: string) {
  return broadbandLaw.test(question) || broadbandPlan.test(question) && (legalIntent.test(question) || restrictionQuestion.test(question));
}

const disclosureRule: ReviewedRule = {
  topic: [providerPolicies, disclosure],
  clauses: [
    {
      citation: '§ 23-314',
      excerpt: /^9\. Information about the availability of broadband internet, including the types of internet connections, available speeds, and usage policies of each internet service provider;/,
      summary: 'NYC’s preliminary broadband plan must include information about each internet provider’s usage policies.',
    },
    {
      citation: '§ 23-314',
      excerpt: /^e\. No later than May 1, 2027, the department shall post on its website an internet master plan, including the recommendations as set forth in paragraphs 1 through 13 of subdivision b, and consideration of the feedback received on the preliminary internet master plan\./,
      summary: 'The internet master plan must include the same usage-policy item. To verify what your provider actually keeps or shares, you’d need separate evidence about that provider.',
    },
  ],
};

const restrictionRule: ReviewedRule = {
  topic: [restrictionQuestion],
  clauses: [
    {
      citation: '§ 23-314',
      excerpt: /^h\. None of the plans posted pursuant to subdivisions b, e, or g, shall consider, facilitate, or otherwise promote the use of broadband internet connections for any secondary purpose, by any agency that is not connected to the provision of such internet service to homes\./,
      summary: 'This section limits what NYC’s preliminary, master, and updated broadband plans can support. The plans cannot consider, facilitate, or promote secondary uses of broadband connections by agencies uninvolved in providing home internet. It creates no blanket citywide surveillance ban.',
    },
    {
      citation: '§ 23-314',
      excerpt: /Secondary purpose\. The term “secondary purpose” means the use of broadband internet service, or network infrastructure, for purposes other than providing home broadband internet, and includes video surveillance or data surveillance, and collection, retention, transfer, or analysis of user data including browsing history, application usage, and personal information\./,
      summary: 'A secondary purpose is a use of broadband service or network infrastructure beyond providing home internet. The definition includes video and data surveillance and collecting, keeping, sharing, or analyzing user data.',
    },
  ],
};

export function reviewedBroadbandPlan(question: string, passages: readonly EvidencePassage[]) {
  if (!isBroadbandPlanLawQuestion(question)) return;
  if (providerPractice.test(question) || practiceQualifier.test(question) && providers.test(question)) return reviewedInsufficient;
  if (!cityPlan.test(question) && !broadbandLaw.test(question)) return;
  if (restrictionQuestion.test(question)) {
    if (providerPolicies.test(question) && disclosure.test(question)) return reviewedInsufficient;
    const clauses = passages.filter(({ subdivision }) => subdivision === '(h)' || subdivision === '(a)');
    return reviewMatchingClauses(question, clauses, [restrictionRule]) ?? reviewedInsufficient;
  }
  if (ban.test(question)) return reviewedInsufficient;
  const clauses = passages.filter(({ subdivision }) => subdivision === '(b)(9)' || subdivision === '(e)');
  return reviewMatchingClauses(question, clauses, [disclosureRule]);
}
