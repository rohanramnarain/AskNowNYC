import { foodPantryTerms, snapProgramTerms } from '../civic-dictionary/service-aliases';

export type FoodLanguage = 'en' | 'es';

export const englishPantry = foodPantryTerms;
export const spanishPantry = /\b(?:despensas?(?: de alimentos)?|bancos? de alimentos|comida gratis|alimentos gratis)\b/iu;
const application = /\b(?:apply|applying|application|enroll|sign up)\b/i;
const spanishApplication = /\b(?:solicit\p{L}*|postul\p{L}*|pedir|tramitar|inscrib\p{L}*)(?!\p{L})/iu;
const assistance = /\b(?:help|ayuda|orientaci[oó]n)\b/iu;
const legal = /\b(?:laws?|rules?|regulations?|licenses?|permits?|ley(?:es)?|reglamentos?|licencias?|permisos?)\b/iu;
const separator = /\s*(?:[?;.!]+\s*|[, ]+(?:and|y|also|tambi[eé]n|adem[aá]s)\s+(?:(?:also|tambi[eé]n|adem[aá]s)\s+)?|,\s*)(?=[¿¡]?\s*(?:how|where|what|which|can|help|apply|find|show|tell me|c[oó]mo|d[oó]nde|qu[eé]|puedo|ayuda|orientaci[oó]n|solicitar|pedir|busca|encuentra|d[ií]me|expl[ií]came|me puedes (?:decir|explicar)|puedes (?:decirme|explicarme)|(?:quisiera|quiero) (?:saber|ayuda|orientaci[oó]n))(?!\p{L}))/iu;

export function hasFoodAssistanceClause(question: string) {
  const [, ...following] = question.split(separator);
  return following.some(clause => assistance.test(clause) || application.test(clause) || spanishApplication.test(clause));
}

export function foodSnapHandoff(question: string) {
  if (!snapProgramTerms.test(question) || legal.test(question)) return;
  const clauses = question.split(separator);
  const snapClause = clauses.find(clause => snapProgramTerms.test(clause) && (application.test(clause) || spanishApplication.test(clause)));
  if (!snapClause) return;
  const pantry = clauses.filter(clause => clause !== snapClause).join(' ').trim();
  if (!englishPantry.test(pantry) && !spanishPantry.test(pantry)) return;
  const language: FoodLanguage = spanishPantry.test(pantry) || spanishApplication.test(snapClause) ? 'es' : 'en';
  return { pantry, language };
}

const program = '/programs/supplemental-nutrition-assistance-program-snap/';
export const snapGuides: Record<FoodLanguage, string> = {
  en: 'https://access.nyc.gov' + program,
  es: 'https://access.nyc.gov/es' + program,
};

export const snapQuestionEnding: Record<FoodLanguage, string> = {
  en: ', and how do I apply for SNAP?',
  es: ' y cómo solicito SNAP?',
};

export function snapPantryExample(address: string, language: FoodLanguage) {
  return (language === 'es' ? `¿Qué despensas de alimentos cerca de ${address} atienden los sábados`
    : `Which food pantries near ${address} serve on Saturdays`) + snapQuestionEnding[language];
}
