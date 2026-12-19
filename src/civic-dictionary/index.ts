import terms from './terms.json';

export const civicDictionarySource = 'https://github.com/BetaNYC/hearings-transcripts/tree/main/lexicon/civic-dictionary';
export const normalizeCivicTerm = (value: string) => value.normalize('NFKD').toLowerCase()
  .replace(/\p{M}|['’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

type Agency = { kind: 'agency'; id: string; label: string; alias: string };
type Member = { kind: 'member'; id: number; label: string; alias: string };
type CivicTerm = Agency | Member;
type IndexedTerm = CivicTerm & { words: string[] };

export const councilMembers = (terms.members as [number, string, string[]][]).map(([id, label, variants]) => ({ id, label, variants }));
const agencies = (terms.agencies as [string, string, string, string][]).flatMap(([abbr, label, id]) =>
  [...new Set([abbr, label, id])].map(alias => ({ kind: 'agency' as const, id, label, alias })));
const members = councilMembers.flatMap(({ id, label, variants }) => {
  const words = label.split(' ');
  const surname = id === 10 ? 'De La Rosa' : words.at(-1)!;
  return [label, ...variants, surname, `${label[0]}. ${surname}`]
    .map(alias => ({ kind: 'member' as const, id, label, alias }));
});
const termsByFirstWord = new Map<string, IndexedTerm[]>();
for (const entry of [...agencies, ...members]) {
  const words = normalizeCivicTerm(entry.alias).split(' ');
  const bucket = termsByFirstWord.get(words[0]) ?? [];
  bucket.push({ ...entry, words });
  termsByFirstWord.set(words[0], bucket);
}
// When used as ordinary words these surnames do not identify a Council member.
const commonSurnames = new Set(['won', 'banks', 'nurse', 'speaker', 'feliz']);

function unique<T extends CivicTerm>(entries: readonly T[]) {
  return [...new Map(entries.map(entry => [`${entry.kind}:${entry.id}`, entry])).values()];
}

export function matchCivicTerms(text: string) {
  const words = normalizeCivicTerm(text).split(' ');
  const found: CivicTerm[] = [];
  const remaining: string[] = [];
  for (let index = 0; index < words.length; index++) {
    const candidates = (termsByFirstWord.get(words[index]) ?? []).filter(entry =>
      entry.words.every((word, offset) => word === words[index + offset])
      // Match a possessive surname without consuming a following word, e.g. Restler's.
      || entry.kind === 'member' && entry.words.every((word, offset) =>
        words[index + offset] === word || offset === entry.words.length - 1 && words[index + offset] === word + 's'));
    if (!candidates.length) {
      const possessive = words[index].replace(/s$/, '');
      candidates.push(...(termsByFirstWord.get(possessive) ?? []).filter(entry => entry.kind === 'member' && entry.words.length === 1));
    }
    const usable = candidates.filter(entry => entry.kind !== 'member' || entry.words.length > 1
      || !commonSurnames.has(entry.words[0]) || words[index] === entry.words[0] + 's'
      || /\b(?:council\s*(?:member|person)|cm|member)\s*$/.test(words.slice(0, index).join(' ')));
    const length = Math.max(0, ...usable.map(entry => entry.words.length));
    if (!length) {
      remaining.push(words[index]);
      continue;
    }
    found.push(...usable.filter(entry => entry.words.length === length));
    index += length - 1;
  }
  return {
    agencies: unique(found.filter((term): term is Agency => term.kind === 'agency')),
    members: unique(found.filter((term): term is Member => term.kind === 'member')),
    remaining: remaining.join(' '),
  };
}

export function completeCivicTerm(text: string) {
  const input = normalizeCivicTerm(text);
  const words = input.split(' ');
  // Prefix suggestions are scoped by the caller to a supported feature.
  for (let count = Math.min(words.length, 5); count > 0; count--) {
    const prefix = words.slice(-count).join(' ');
    if (prefix.length < 3 || commonSurnames.has(prefix)) continue;
    const matches = unique([...members, ...agencies].filter(entry => normalizeCivicTerm(entry.alias).startsWith(prefix)));
    if (matches.length) return matches.slice(0, 5);
  }
  return [];
}

export function civicAgencyLabel(code: string) {
  return agencies.find(item => item.id === code)?.label ?? code;
}

export const councilMemberDistrictQuestion = /\b(?:which|what)\s+(?:city\s+)?(?:council\s+)?district\s+does\b/i;

export function completeCouncilDistrictMember(question: string) {
  if (!councilMemberDistrictQuestion.test(question)) return [];
  const name = question.replace(/\s+(?:represent|serve)\b[?.!\s]*$/i, '');
  return completeCivicTerm(name).filter((term): term is Member => term.kind === 'member');
}
