import { broadbandPlanLaw, broadbandPlanName, broadbandProgram, cityBroadbandContext, internetProviderTerms, providerPolicyTerms } from '../civic-dictionary/broadband-terms';
import type { EvidencePassage } from './grounding';
import { reviewedInsufficient, reviewMatchingClauses, type ReviewedRule } from './reviewed-evidence';

const legalIntent = /\b(?:law|rules?|legal|mandat\w*|must|required?|requires?|(?:have|has|need) to|disclos\w*|tell|includ\w*|ban\w*|prohibit\w*|privacy|polic(?:y|ies))\b/i;
const disclosure = /\b(?:disclos\w*|tell|say|includ\w*|list|publish\w*|report\w*|explain\w*|describe\w*|must|required?|requires?)\b/i;
const programPlan = /\b(?:plans?|law|statute)\b/i;
const restrictionQuestion = /\b(?:surveillance|spy|spying|browsing history|secondary (?:uses?|purposes?))\b|\b23-314\s*\((a|h)\)\s*(?:,\s*(?:and\s+)?|and\s+)(?:§\s*23-314\s*)?\((?!\1\))[ah]\)/i;
const providerPractice = /\b(?:my|our|this|that) (?:(?:internet (?:service )?)?provider|isp) (?:actually )?(?:keeps?|retains?|stores?|records?|shares?|sells?|logs?|tracks?|collects?|transfers?|analy[sz]es?|sp(?:y|ies)|monitors?)\b/i;
const practiceQualifier = /\b(?:actually|in practice)\b/i;
const ban = /\b(?:ban\w*|prohibit\w*)\b/i;
const programRestrictionDraft = /^(?:liberty link|neighborhood internet)\s+(?:surveillance|secondary (?:uses?|purposes?))[?.!]*$/i;
const compoundQuestion = /\n|\b(?:and|or)\s+(?:can|do|how|what|when|where|who|why|is|are|does|would)\b/i;

export const broadbandDisclosureQuestion = 'What must NYC’s broadband plan disclose about providers’ usage policies?';
export const broadbandRestrictionQuestion = 'Does NYC’s broadband plan law ban all City surveillance?';

export function isBroadbandPlanLawQuestion(question: string) {
  return broadbandPlanLaw.test(question) || programRestrictionDraft.test(question)
    || (broadbandPlanName.test(question) || broadbandProgram.test(question) && programPlan.test(question))
    && (legalIntent.test(question) || restrictionQuestion.test(question));
}

function asksAboutProviderPractice(question: string) {
  return providerPractice.test(question) || practiceQualifier.test(question) && internetProviderTerms.test(question);
}

export function broadbandPlanAnswerTopic(question: string) {
  const program = broadbandProgram.test(question);
  if (!isBroadbandPlanLawQuestion(question)
    || !(broadbandPlanLaw.test(question) || cityBroadbandContext.test(question) || program)
    || asksAboutProviderPractice(question)
    || compoundQuestion.test(question)) return;
  const restricts = restrictionQuestion.test(question);
  const discloses = providerPolicyTerms.test(question) && (broadbandPlanLaw.test(question) || disclosure.test(question));
  if (restricts && !discloses) return 'restriction';
  if (discloses && !restricts && !ban.test(question)) return 'disclosure';
}

const disclosureRule: ReviewedRule = {
  topic: [providerPolicyTerms],
  clauses: [
    {
      citation: '§ 23-314',
      excerpt: /^9\. Information about the availability of broadband internet, including the types of internet connections, available speeds, and usage policies of each internet service provider;/,
      summary: 'NYC’s preliminary broadband plan must include information about each internet provider’s usage policies.',
    },
    {
      citation: '§ 23-314',
      excerpt: /^e\. No later than May 1, 2027, the department shall post on its website an internet master plan, including the recommendations as set forth in paragraphs 1 through 13 of subdivision b, and consideration of the feedback received on the preliminary internet master plan\./,
      summary: 'The final internet master plan must also describe each provider’s usage policies.',
    },
  ],
  scopeNote: 'Neither provision tells you what your provider actually logs, keeps, or shares.',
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
  const topic = broadbandPlanAnswerTopic(question);
  if (topic === 'restriction') {
    const clauses = passages.filter(({ subdivision }) => subdivision === '(h)' || subdivision === '(a)');
    return reviewMatchingClauses(question, clauses, [restrictionRule]) ?? reviewedInsufficient;
  }
  if (topic === 'disclosure') {
    const clauses = passages.filter(({ subdivision }) => subdivision === '(b)(9)' || subdivision === '(e)');
    return reviewMatchingClauses(question, clauses, [disclosureRule]);
  }
  if (asksAboutProviderPractice(question) || restrictionQuestion.test(question) || ban.test(question)) return reviewedInsufficient;
}
