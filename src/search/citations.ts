export function normalizeCitation(text: string) {
  return text.normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase();
}

export function citations(text: string) {
  return [...normalizeCitation(text).matchAll(/(?<![\w.-])\d+[a-z]*(?:-(?:\d+[a-z]*|[a-z]+))+(?:\.\d+[a-z]*)*|(?:§\s*|\bsections?\s+|\bcharter\s+)(\d+[a-z]*(?:\.\d+[a-z]*)*)(?![\w.-])/g)]
    .map((match) => match[1] ?? match[0]);
}

export function citationQualifier(normalized: string) {
  const rules = /\b(?:rcny|rules of the city)\b/.test(normalized);
  const book = rules ? 'rules' : /\bcharter\b/.test(normalized) ? 'charter'
    : /\badmin(?:istrative)?\.?\s+code\b/.test(normalized) ? 'admin_code' : undefined;
  const title = rules ? normalized.match(/\b(\d+)\s+rcny\b|\brcny\s+title\s+(\d+)\b/) : undefined;
  return { book, title: title?.[1] ?? title?.[2] };
}

export function parseCitationLookup(query: string) {
  const normalized = normalizeCitation(query).trim();
  const match = normalized.match(/^(?:(?:nyc\s+)?(?:charter|(?:\d+\s+)?rcny(?:\s+title\s+\d+)?|rules of the city of new york|admin(?:istrative)?\.?\s+code)\s+)?(?:§+\s*|sections?\s+)?(\d+[a-z]*(?:[-.][a-z\d]+)*)((?:\s*\([a-z\d]+\))*)\.?$/);
  if (!match) return undefined;
  return { section: match[1], subdivision: match[2].replace(/\s+/g, '') || undefined };
}
