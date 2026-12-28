export const billExample = 'Did the NYC broadband plan bill pass, and when did it become law?';
export const stalledBillExample = 'What happened to Int. 0481-2024?';
export const billsSource = 'https://legistar.council.nyc.gov/Legislation.aspx';
export const billsProvenance = '/council-bills/PROVENANCE.json';
export const councilArchive = 'https://github.com/jehiah/nyc_legislation';
export const betaNYCCouncil = 'https://github.com/BetaNYC/nyc-council-mcp';

const billNumber = /\b(?:int(?:roduction)?\.?\s*(?:(?:no\.?|#)\s*)?|(?:council\s+)?bill\s*(?:(?:no\.?|#)\s*)?)(\d{1,4})(?:\s*-\s*((?:19|20)\d{2}))?(?:\s*-\s*[a-z]\b)?(?!\d)/gi;
const fullFileNumber = /^(\d{1,4})\s*-\s*((?:19|20)\d{2})(?:\s*-\s*[a-z])?[.?!]?$/i;
const localLawNumber = /\blocal law\s*(?:(?:no\.?|#)\s*)?(?:((?:19|20)\d{2})\s*[/\-]\s*(\d{1,4})|(\d{1,4})\s+(?:of|from|in)\s+((?:19|20)\d{2}))\b/gi;
const explicitLawText = /§|\b(?:admin(?:istrative)?\.? code|what (?:does|do) .{0,45} (?:require|prohibit|allow|mean|say)|(?:under|according to) (?:the )?(?:local )?law|what (?:are|were) (?:my|our|a tenant's) rights)\b/i;
const legislativeAction = /\b(?:status|hist(?:ory|orical)|introduced|introduced by|sponsors?|pass(?:ed|age)?|vot(?:e[ds]?|ing)|enact\w*|veto\w*|fil(?:e[ds]?|ing)|laid over|becom(?:e|es|ing) law|became (?:a )?(?:local )?law|what happened|stalled|still pending)\b/i;
const otherJurisdiction = /\b(?:congress(?:ional)?|u\.?s\.? senate|federal bill|senate bill|assembly bill|(?:ny|new york) state (?:senate|assembly|bill|legislature))\b/i;
const cityBill = /\b(?:(?:nyc|city|new york city)\s+(?:council\s+)?(?:bills?|legislation)|(?:council|broadband(?: plan)?|affordable internet(?: information)?)\s+bills?)\b/i;
const publicBillContext = /\b(?:the|that|this|which|a)\b[^.!?]{0,65}\bbill\b/i;
const nonlegislativeBill = /\b(?:my|our|your) (?:\w+ )?bill\b|\b(?:gas|electric(?:ity)?|utility|water) bill\b/i;
const tidy = (value: string) => value.normalize('NFKC').replace(/[–—−]/g, '-').replace(/\s+/g, ' ').trim();

export type BillReference = { kind: 'introduction'; number: number; year?: number }
  | { kind: 'law'; number: number; year: number };

export function billReferences(input: string, selected = false): BillReference[] {
  const text = tidy(input);
  const references: BillReference[] = [];
  for (const [, number, year] of text.matchAll(billNumber)) {
    references.push({ kind: 'introduction', number: Number(number), year: year ? Number(year) : undefined });
  }
  for (const [, firstYear, afterYear, firstNumber, afterNumber] of text.matchAll(localLawNumber)) {
    references.push({ kind: 'law', number: Number(afterYear ?? firstNumber), year: Number(firstYear ?? afterNumber) });
  }
  const bareFull = fullFileNumber.exec(text);
  if (bareFull) references.push({ kind: 'introduction', number: Number(bareFull[1]), year: Number(bareFull[2]) });
  if (selected && /^\d{1,4}[.?!]?$/.test(text)) references.push({ kind: 'introduction', number: Number.parseInt(text, 10) });
  return [...new Map(references.map(ref => [`${ref.kind}/${ref.number}/${ref.year ?? ''}`, ref])).values()];
}

export function isCouncilBillQuestion(input: string) {
  const text = tidy(input);
  if (otherJurisdiction.test(text) || explicitLawText.test(text) || nonlegislativeBill.test(text)) return false;
  const references = billReferences(text);
  if (references.some(ref => ref.kind === 'introduction')) return true;
  if (references.length) return legislativeAction.test(text) || /\b(?:bill history|legislative history|council bill)\b/i.test(text)
    || /^local law\s*(?:no\.?\s*)?(?:\d{4}\s*[/\-]\s*\d+|\d+\s+of\s+\d{4})[.?!]?$/i.test(text);
  return cityBill.test(text) || publicBillContext.test(text) && legislativeAction.test(text);
}

const topicNoise = new Set(('a an the that it this i my me we our you do does did was were is are has had have can could would will should to of about on in at for from with and or when where which who why how what happened ' +
  'please find search track show check look up pull read tell see bill bills legislation legislative intro introduction city council nyc new york law local ' +
  'pass passed passage enacted enactment vote voted voting introduced sponsor sponsors signed sign unsigned veto vetoed filed filing stall stalled laid over committee status history latest current still became become session ' +
  'brooklyn bronx manhattan queens staten island').split(' '));
export function billWords(input: string) {
  return tidy(input).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? [];
}

export function billTopic(input: string) {
  const question = input.replace(/\b(?:becom(?:e|es|ing)|became)\s+(?:a\s+)?law\b/gi, ' ');
  return [...new Set(billWords(question).filter(word => word.length > 1 && !topicNoise.has(word) && !/^\d+$/.test(word)))];
}
