import { isBroadbandPlanLawQuestion } from '../ai/reviewed-broadband-plan';
import { broadbandProgram, providerPolicyTerms } from '../civic-dictionary/broadband-terms';

// No building-to-provider directory. Keep the replay, clipboard and contact links independent of the input.
export const internetPrivacyQuestion = 'Where can I read the privacy policy that applies to Neighborhood Internet in my building?';
export const internetPrivacyComposer = {
  label: 'Neighborhood Internet privacy',
  submit: 'Find privacy contacts',
  pending: 'Finding contacts…',
  help: 'Find out who to ask for the terms of your home internet service. No address needed.',
};
export const internetPrivacyRequest = 'Who provides Neighborhood Internet in my building? Could you send me the current privacy policy and terms of service for my home connection, including their effective dates?';
export const internetPrivacySources = [
  { label: 'HPD · Neighborhood Internet contact', url: 'https://home4.nyc.gov/site/hpd/services-and-information/broadband-development-projects.page' },
  { label: 'NYC311 · AskNYPL phone number', url: 'https://portal.311.nyc.gov/article/?kanumber=KA-03670' },
];

const privacyDocuments = /\b(?:privacy (?:notices?|statements?|terms)|terms (?:and conditions|of service)|service agreement|user agreement)\b/i;
const requestTerms = /\b(?:read|find|get|see|view|obtain|ask|request|contact|link|copy|where|which)\b/i;

export function isInternetPrivacyQuestion(question: string) {
  const text = question.replace(/\s+/g, ' ').trim();
  if (!broadbandProgram.test(text) || isBroadbandPlanLawQuestion(text) || /\b(?:laws?|statutes?|regulations?|legally)\b|§/i.test(text)) return false;
  return providerPolicyTerms.test(text) || privacyDocuments.test(text)
    || /\b(?:privacy|terms)\b/i.test(text) && (requestTerms.test(text) || /^(?:privacy|terms)[?.!]*$/i.test(text.replace(broadbandProgram, '').trim()));
}

export function isInternetPrivacyDraft(text: string) {
  return isInternetPrivacyQuestion(text) || (broadbandProgram.test(text) && /\b(?:priv|priva|privac|term|polic)$/i.test(text.trim()));
}
