// Codes often spell out quantities. Normalize them for comparison without modifying the source text.
const units = 'zero one two three four five six seven eight nine'.split(' ');
const teens = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const ordinals = 'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ');
const values = new Map<string, number>();
[...units, ...teens].forEach((name, i) => values.set(name, i));
ordinals.forEach((name, i) => values.set(name, i));
tens.forEach((name, i) => {
  values.set(name, (i + 2) * 10);
  values.set(name.replace(/y$/, 'ieth'), (i + 2) * 10);
});
const words = [...values.keys()].join('|');
const smallNumber = '(?:' + tens.join('|') + ')[ -](?:' + [...units, ...ordinals.slice(0, 10)].join('|') + ')|(?:' + words + ')';
const numberPattern = new RegExp('\\b(' + smallNumber + ')\\b', 'gi');
const hundreds = '(?:' + units.slice(1).join('|') + ') hundred(?:[ -](?:and )?(?:' + smallNumber + '))?';

function digits(expression: string) {
  return String(expression.toLowerCase().split(/[ -]/).reduce((sum, word) => sum + values.get(word)!, 0));
}

function normalizeSpelledNumbers(value: string) {
  return value.replace(numberPattern, digits)
    .replace(/\b(\d+) hundred(?:[ -](?:and )?(\d{1,2})\b)?/gi, (_match, hundreds, rest) => String(Number(hundreds) * 100 + Number(rest ?? 0)));
}

const months = 'January|February|March|April|May|June|July|August|September|October|November|December';
const measured = new RegExp('\\b(' + months + ')\\s+(' + smallNumber + ')\\b|\\b(' + hundreds + '|' + smallNumber + ')(?=\\s+(?:degrees?\\b|[ap]\\.?m\\b|minutes?\\b|hours?\\b|days?\\b|weeks?\\b|months?\\b|years?\\b|dollars?\\b))', 'gi');

export function readingCopy(source: string) {
  return source.replace(measured, (_match, month: string, date: string, value: string) =>
    month ? month + ' ' + digits(date) : normalizeSpelledNumbers(value));
}

function numericText(text: string) {
  return normalizeSpelledNumbers(text.toLowerCase())
    .replace(/\b(\d+) thousand(?:[ -](?:and )?(\d{1,3})\b)?/g, (_m, a, b) => String(Number(a) * 1000 + Number(b ?? 0)))
    .replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(/\bnoon\b/g, '12 p.m.').replace(/\bmidnight\b/g, '12 a.m.')
    .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1');
}

function quantities(text: string) {
  return numericText(text).replace(/\b(\d{1,2}):00(?=\s*[ap]\.?m)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];
}

export function quantitiesSupported(claim: string, source: string) {
  const available = new Set(quantities(source));
  return quantities(claim).every(quantity => available.has(quantity));
}

const measureNumber = '(-?\\d+(?:\\.\\d+)?)';
const measureUnit = /\b((?:second|minute|hour|day|week|month|year|dollar|foot|inch|mile|meter|metre|pound|gallon|percent)s?|feet|inches)\b/;
const namedMeasures = new RegExp('(?<![\\w.])' + measureNumber + '[\\s-]+' + measureUnit.source, 'g');
const onDate = new RegExp('\\b(' + months + ')\\s+(\\d{1,2})\\b', 'gi');

function measures(value: string) {
  const text = numericText(value.normalize('NFKC').replace(/\u2212/g, '-'));
  const measureNames: Record<string, string> = { feet: 'foot', inche: 'inch', metre: 'meter' };
  const units = [...text.matchAll(namedMeasures)].map(([, amount, unit]) => {
    const singular = unit.replace(/s$/, '');
    return `${Number(amount)}:${measureNames[singular] ?? singular}`;
  });
  for (const [, dollars] of text.matchAll(/\$\s*(-?\d+(?:\.\d+)?)/g)) units.push(`${Number(dollars)}:dollar`);
  for (const [, percent] of text.matchAll(/(?<![\w.])(-?\d+(?:\.\d+)?)\s*%/g)) units.push(`${Number(percent)}:percent`);
  for (const [, degrees, symbolScale, wordScale, shortScale] of text.matchAll(/(?<![\w.])(-?\d+(?:\.\d+)?)\s*(?:°(?:\s*(fahrenheit|celsius|[fc])\b)?|degrees?\b(?:\s+(fahrenheit|celsius)\b)?|([fc])\b)/g)) {
    const scale = symbolScale ?? wordScale ?? shortScale;
    units.push(`${Number(degrees)}:deg${scale ? scale[0] : ''}`);
  }
  for (const [, hour, minutes, meridiem] of text.matchAll(/\b(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?|ante meridian|post meridian)(?![\p{L}])/gu)) {
    units.push(`${Number(hour)}:${minutes ?? '00'}:${meridiem[0]}m`);
  }
  for (const [, month, day] of text.matchAll(onDate)) units.push(`${month}:${Number(day)}`);
  return units;
}

export function measurementsSupported(claim: string, source: string) {
  const available = new Set(measures(source));
  return measures(claim).every(unit => available.has(unit) || (unit.endsWith(':deg') && (available.has(`${unit}f`) || available.has(`${unit}c`))));
}

const timeSpan = '(\\d+(?:\\.\\d+)?)\\s+(minute|hour|day|week|month|year)s?\\b';
const upperLimit = new RegExp('\\b(?:up to|no (?:more|longer) than|at most|maximum(?: of)?|(?:may|can) (?:last|stay up|remain) for)\\s+' + timeSpan, 'gi');
const statedTerm = new RegExp('\\b(?:issued for a period of(?: up to)?|expires? (?:after|in)|may (?:last|remain) for|shall not (?:last|remain)(?: for)? more than|shall not exceed|no person shall[^.]*?to idle for longer than)\\s+' + timeSpan, 'gi');

export function durationLimitsSupported(text: string, source: string) {
  const limits = [...readingCopy(text).matchAll(upperLimit)];
  if (!limits.length) return true;
  const terms = [...readingCopy(source).matchAll(statedTerm)];
  // Time thresholds in penalty brackets do not confer permission to remain for that duration.
  const describesPermit = /\bpermits?\b/i.test(text);
  const permitSource = /\bpermits?\b/i.test(source);
  return limits.every(([, amount, unit]) => terms.some(term => term[1] === amount && term[2].toLowerCase() === unit.toLowerCase()
    && (describesPermit || !permitSource || /^no person shall/i.test(term[0]))));
}
