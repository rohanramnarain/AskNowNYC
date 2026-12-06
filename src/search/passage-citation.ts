/**
 * A chunk can contain multiple siblings while carrying the first one's label.
 * Use the shared parent unless the exact highlighted quote stays within one sibling.
 */
export function passageCitationSubdivision({ subdivision, text }: { subdivision?: string; text: string }, quote?: string) {
  const suffix = /\((i|\d+)\)$/.exec(subdivision ?? '');
  const nested = /\((\d+)\)\(([a-z])\)$/.exec(subdivision ?? '');
  const boundary = suffix ?? nested;
  if (!subdivision || !boundary) return subdivision;
  const first = suffix?.[1];
  const parent = subdivision.slice(0, -boundary[0].length);
  const siblings = first === 'i' && /^\(i\)\s/.test(text)
    ? [...text.matchAll(/(?<=\.\s)\((ii|iii|iv|v)\)\s+[A-Z]/g)]
    : first && text.startsWith(first + '. ')
      ? [...text.matchAll(/(?<=;\s)(\d+)\.\s+[A-Z]/g)].filter(match => Number(match[1]) > Number(first))
      : nested && text.startsWith(`(${nested[2]}) `)
        ? [...text.matchAll(/(?<=[.;]\s)(\d+)\.\s+[A-Z]/g)].filter((match, index) => Number(match[1]) === Number(nested[1]) + index + 1)
        : [];
  if (!siblings.length) return subdivision;
  const start = quote && text.indexOf(quote);
  if (typeof start !== 'number' || start < 0 || !quote || start !== text.lastIndexOf(quote)) return parent || undefined;
  const end = start + quote.length;
  if (siblings.some(({ index }) => index > start && index < end)) return parent || undefined;
  const sibling = siblings.reverse().find(({ index }) => index <= start);
  return sibling ? `${parent}(${sibling[1]})` : subdivision;
}
