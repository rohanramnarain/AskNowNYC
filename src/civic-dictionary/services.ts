import terms from './terms.json';

export type CivicService = keyof typeof terms.services;

// These punctuation and everyday variants are maintained by AskNowNYC.
const variants: Record<CivicService, readonly string[]> = {
  HPD: ['housing preservation and development'],
  DOB: ['buildings department'],
  '311': ['nyc 311', '3-1-1'],
  CB: ['community board', 'c.b.'],
};

function matchService(code: CivicService) {
  const names = [code, terms.services[code][0], ...variants[code]].sort((a, b) => b.length - a.length);
  const pattern = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\s+')).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu');
}

const codes = Object.keys(terms.services) as CivicService[];
const patterns = new Map(codes.map(code => [code, matchService(code)]));

// Use on a working copy for matching. The original question is kept for display and submission.
export function canonicalizeCivicServices(text: string, ...selected: CivicService[]) {
  for (const code of selected.length ? selected : codes) text = text.replace(patterns.get(code)!, code);
  return text;
}
