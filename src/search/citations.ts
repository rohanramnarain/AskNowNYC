const formalRulesName = 'rules of the city of new york';
const formalTitlePrefix = 'title\\s+\\d+\\s+of the\\s+';
export const citationAuthorityPattern = `(?:charter|(?:\\d+\\s+)?rcny(?:\\s+title\\s+\\d+)?|(?:${formalTitlePrefix})?${formalRulesName}|admin(?:istrative)?\\.?\\s+code)`;

const rulesTitle = new RegExp(`\\b(?:(\\d+)\\s+rcny|rcny\\s+title\\s+(\\d+)|title\\s+(\\d+)\\s+of the\\s+${formalRulesName})\\b`);
const exactLookup = new RegExp(`^(?:(?:nyc\\s+)?${citationAuthorityPattern}\\s+)?(?:§+\\s*|sections?\\s+)?(\\d+[a-z]*(?:[-.][a-z\\d]+)*)((?:\\s*\\([a-z\\d]+\\))*)\\.?$`);

export function normalizeCitation(text: string) {
  return text.normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase()
    .replace(/\br\.\s*c\.\s*n\.\s*y\b\.?/g, 'rcny');
}

export function citations(text: string) {
  return [...normalizeCitation(text).matchAll(/(?<![\w.-])\d+[a-z]*(?:-(?:\d+[a-z]*|[a-z]+))+(?:\.\d+[a-z]*)*|(?:§\s*|\bsections?\s+|\bcharter\s+)(\d+[a-z]*(?:\.\d+[a-z]*)*)(?![\w.-])/g)]
    .map((match) => match[1] ?? match[0]);
}

export function citationQualifier(normalized: string) {
  const rules = /\b(?:rcny|rules of the city)\b/.test(normalized);
  const book = rules ? 'rules' : /\bcharter\b/.test(normalized) ? 'charter'
    : /\badmin(?:istrative)?\.?\s+code\b/.test(normalized) ? 'admin_code' : undefined;
  const title = rules ? normalized.match(rulesTitle) : undefined;
  return { book, title: title?.[1] ?? title?.[2] ?? title?.[3] };
}

export function parseCitationLookup(query: string) {
  const normalized = normalizeCitation(query).trim();
  const match = normalized.match(exactLookup);
  if (!match) return undefined;
  return { section: match[1], subdivision: match[2].replace(/\s+/g, '') || undefined };
}

export function isCitationLookup(query: string) {
  return Boolean(parseCitationLookup(query));
}
