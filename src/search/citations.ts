const formalRulesName = 'rules of the city of new york';
const formalTitlePrefix = 'title\\s+\\d+\\s+of the\\s+';
export const citationAuthorityPattern = `(?:charter|(?:\\d+\\s+)?rcny(?:\\s+title\\s+\\d+)?|(?:${formalTitlePrefix})?${formalRulesName}|admin(?:istrative)?\\.?\\s+code)`;

const rulesTitle = new RegExp(`\\b(?:(\\d+)\\s+rcny|rcny\\s+title\\s+(\\d+)|title\\s+(\\d+)\\s+of the\\s+${formalRulesName})\\b`);
const exactLookup = new RegExp(`^(?:(?:nyc\\s+)?${citationAuthorityPattern}\\s+)?(?:§+\\s*|sections?\\s+)?(\\d+[a-z]*(?:[-.][a-z\\d]+)*)((?:\\s*\\([a-z\\d]+\\))*)\\.?$`);
const textOfReference = '(?:the\\s+)?(?:full\\s+|exact\\s+|original\\s+)*(?:legal\\s+)?(?:text|wording|language)\\s+(?:of|for|from|in)\\s+';
const requestedText = new RegExp(`^(?:please\\s+|(?:where\\s+)?(?:can|could|would|may)\\s+(?:i|we|you)\\s+)*(?:read|see|view|open|quote|show|display|pull up|look up|give|get)(?:\\s+me)?\\s+(?:${textOfReference})?(?:the\\s+)?`, 'i');
const statedTextRequest = new RegExp(String.raw`^i(?:\s+(?:need|want|would like|am looking for)|['’](?:d like|m looking for))\s+(?:to\s+(?:read|see|view|open)\s+)?${textOfReference}(?:the\s+)?`, 'i');
const repeatTextRequest = /^\s*[.!?]?\s*(?:(?:can|could|would) (?:you|i|we) (?:please )?(?:show|open|read|see|view|quote|pull up|look up) (?:me )?(?:it|that|the (?:original )?text)(?: for me)?[.?!]*)?\s*$/i;
const askWhatItSays = new RegExp(`^what\\s+(?:does\\s+)?(?:${textOfReference})?(?:the\\s+)?`, 'i');
const askForWording = new RegExp(`^(?:what is|what['’]s)\\s+${textOfReference}(?:the\\s+)?`, 'i');
const saying = /^\s+(?:(?:actually|exactly|literally|explicitly)\s+)?(?:says?|states?|reads?)\b/i;
const referencePattern = String.raw`(?:(?:nyc\s+)?${citationAuthorityPattern}\s+(?:§+\s*|section\s+)?|§+\s*)\d+[a-z]*(?:[-.][a-z\d]+)*(?:\s*\([a-z\d]+\))*(?![-\w(])`;
const qualifiedReference = new RegExp(`^${referencePattern}`, 'i');
const additionalReference = new RegExp(`(?:§+\\s*\\d|\\b${citationAuthorityPattern}\\s+(?:section\\s+)?\\d|\\bsections?\\s+\\d|\\band\\s+\\d+[a-z]*(?:[-.]\\w+)*\\b)`, 'i');
const introducedReference = new RegExp(String.raw`^([^.!?]*?\b(?:cit(?:es?|ed)|mention(?:s|ed)?|referenc(?:es?|ed)|refers? to|referred to)\s+)(${referencePattern})\s*\.\s+(.+)$`, 'i');
const introducedTextTarget = /^(?:it|that|(?:(?:complete|full|exact|original|entire)\s+)*(?:text|section|subsection|wording|language))(?:\s+for me)?[.?!]*$/i;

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

// An explicit request can name a source inside a longer question. Preserve its qualifier and subdivision.
export function requestedCitationQuery(query: string) {
  const text = normalizeCitation(query).trim();
  const existing = requestedText.exec(text);
  const stated = existing ? undefined : statedTextRequest.exec(text);
  const target = text.slice((existing ?? stated)?.[0].length ?? 0);
  const wording = askForWording.exec(target);
  const sayingQuestion = wording ? undefined : askWhatItSays.exec(target);
  if (!existing && !stated && !wording && !sayingQuestion) {
    // A reference introduced in one sentence can be the subject of the next.
    const introduction = introducedReference.exec(text);
    if (!introduction) return;
    const [, lead, reference, request] = introduction;
    const opening = requestedText.exec(request);
    if (opening && !additionalReference.test(lead) && introducedTextTarget.test(request.slice(opening[0].length))) return reference;
    return;
  }
  const tail = target.slice((wording ?? sayingQuestion)?.[0].length ?? 0);
  const reference = qualifiedReference.exec(tail)?.[0];
  if (!reference) return;
  const rest = tail.slice(reference.length);
  if ((sayingQuestion && !saying.test(rest)) || (stated && !repeatTextRequest.test(rest))
    || /^\s*\(/.test(rest) || additionalReference.test(rest)) return;
  return reference;
}
