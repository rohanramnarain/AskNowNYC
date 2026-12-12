/**
 * A chunk can contain multiple siblings while carrying the first one's label.
 * Use the shared parent unless the exact highlighted quote stays within one sibling.
 */
export function passageCitationSubdivision({ subdivision, text }: { subdivision?: string; text: string }, quote?: string) {
  if (subdivision) {
    const marker = /\((\d+)\)\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)$/.exec(subdivision);
    if (marker && text.startsWith(subdivision.slice(subdivision.lastIndexOf('(')) + ' ')) {
      const siblings = [...text.matchAll(/(?<=[.;]\s)\((\d+)\)\s+[A-Z]/g)]
        .filter((item, index) => Number(item[1]) === Number(marker[1]) + index + 1);
      if (siblings.length) {
        const parent = subdivision.slice(0, -marker[0].length);
        const offset = quote ? text.indexOf(quote) : -1;
        if (offset < 0 || !quote || offset !== text.lastIndexOf(quote)
          || siblings.some(item => item.index > offset && item.index < offset + quote.length)) return parent || undefined;
        const sibling = siblings.reverse().find(item => item.index <= offset);
        return sibling ? `${parent}(${sibling[1]})` : subdivision;
      }
    }

    const letter = /\(([a-z])\)$/.exec(subdivision)?.[1];
    if (letter && text.startsWith(letter + '. ')) {
      const siblings = [...text.matchAll(/(?<=[.;]\s)([a-z])\.\s+(?=(?:\d+\.\s+)?[A-Z])/g)]
        .filter((item, index) => item[1].charCodeAt(0) === letter.charCodeAt(0) + index + 1);
      if (siblings.length) {
        const parent = subdivision.slice(0, -3);
        const offset = quote ? text.indexOf(quote) : -1;
        if (offset < 0 || !quote || offset !== text.lastIndexOf(quote)
          || siblings.some(item => item.index > offset && item.index < offset + quote.length)) return parent || undefined;
        const sibling = siblings.reverse().find(item => item.index <= offset);
        return sibling ? `${parent}(${sibling[1]})` : subdivision;
      }
    }
  }
  if (quote && text.indexOf(quote) === text.lastIndexOf(quote)) {
    const offset = text.indexOf(quote);
    const end = offset + quote.length;
    // Resolve child numbers only after ruling out a later lettered sibling.
    if (/^\([a-z]\)$/.test(subdivision ?? '')) {
      const numbered = [...text.matchAll(/(?<=[.:]\s)\((\d+)\)\s+(?=[A-Z])|(?<=[.:]\s)(\d+)\.\s+(?=[A-Z])/g)];
      if ((numbered[0]?.[1] ?? numbered[0]?.[2]) === '1') {
        const paragraph = numbered.find((marker, index) => marker.index <= offset && (numbered[index + 1]?.index ?? text.length) >= end);
        if (paragraph) return `${subdivision}(${paragraph[1] ?? paragraph[2]})`;
      }
    }

    if ((!subdivision || /^\(\d+\)$/.test(subdivision)) && /^(?:a\. |\d+\. \(a\) )/.test(text)) {
      const next = /(?<=\.\s)(?:b\. |\(b\) )(?=[A-Z])/.exec(text);
      if (offset >= 0 && end <= (next?.index ?? text.length)) return `${subdivision ?? ''}(a)`;
    }
  }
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
