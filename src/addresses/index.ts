import type { AddressMatch } from './types';
import { zipsForPostalLocality } from './postal-localities';

const boroughs = ['', 'Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const streetAbbreviations: Record<string, string> = {
  alley: 'aly', avenue: 'ave', boulevard: 'blvd', circle: 'cir', concourse: 'conc', court: 'ct', drive: 'dr', highway: 'hwy',
  lane: 'ln', parkway: 'pkwy', place: 'pl', plaza: 'plz', road: 'rd', square: 'sq', street: 'st', terrace: 'ter',
  east: 'e', west: 'w', north: 'n', south: 's', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw',
};
const ordinalWords: Record<string, string> = {
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9',
  tenth: '10', eleventh: '11', twelfth: '12',
};
const tokenExpansions = Object.fromEntries(Object.entries(streetAbbreviations).map(([name, abbreviation]) => [abbreviation, name]));

function tokens(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}|[’']/gu, '').replace(/[^a-z0-9 -]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

export function streetTokens(value: string) {
  const words = tokens(value);
  return words.map((word, i) => {
    const numericStreet = /^(?:street|st|avenue|ave)$/i.test(words[i + 1] ?? '');
    return (numericStreet ? ordinalWords[word] : undefined) ?? streetAbbreviations[word] ?? word.replace(/^(\d+)(?:st|nd|rd|th)$/, '$1');
  });
}

interface Group {
  street: string;
  words: string[];
  borough: string;
  start: number;
  end: number;
}

export interface AddressIndex {
  text: string;
  groups: Group[];
}

// Street groups keep the million-plus address rows in one compact working string.
export function parseAddressIndex(text: string): AddressIndex {
  const groups: Group[] = [];
  for (const header of text.matchAll(/^\t([^\t\r\n]+)\t([1-5])\r?$/gm)) {
    const previous = groups.at(-1);
    if (previous) previous.end = header.index;
    const street = header[1];
    groups.push({ street, words: streetTokens(street), borough: boroughs[Number(header[2])],
      start: header.index + header[0].length + 1, end: text.length });
  }
  if (!groups.length) throw new Error('The local address index has no street data.');
  return { text, groups };
}

function parseAddressText(text: string) {
  const match = /^\s*(\d{1,6}[a-z]?(?:[-–]\d{1,6}[a-z]?)?)\s+(.+)$/iu.exec(text.trim());
  if (!match) return;
  const house = match[1].toUpperCase().replace('–', '-');
  const [first, ...suffix] = match[2].split(',');
  const zip = /\b(\d{5})(?:-\d{4})?\s*$/.exec(match[2])?.[1];
  const stripZip = (value: string) => value.replace(/\b\d{5}(?:-\d{4})?\s*$/, '');
  let street = stripZip(first).trim();
  let borough = tokens(stripZip(suffix.join(' ')).replace(/\bN\.Y\.?(?=\s|$)/gi, 'NY')).join(' ').replace(/^the\s+/, '');
  borough = borough.replace(/\s+(?:new york|ny)$/, '');
  if (/^(?:nyc|new york(?: city)?|ny)$/.test(borough)) borough = '';
  const bareBorough = /\b(?:the )?(Manhattan|Bronx|Brooklyn|Queens|Staten Island)\s*$/i.exec(street);
  // Require a street type before an unpunctuated borough, since e.g. Queens Boulevard is a street.
  if (!borough && bareBorough && /\b(?:street|st|avenue|ave|broadway|road|rd|boulevard|blvd|place|pl|drive|dr|lane|ln|court|ct|conc(?:ourse)?|way|parkway|pkwy)\.?\s*$/i.test(street.slice(0, bareBorough.index))) {
    borough = bareBorough[1].toLowerCase();
    street = street.slice(0, bareBorough.index).trimEnd();
  }
  const postalZips = zipsForPostalLocality(borough);
  if (postalZips && zip && !postalZips.includes(zip)) return;
  if (postalZips) borough = '';
  const words = streetTokens(street);
  return words.some(word => /[a-z]/i.test(word)) ? { house, words, borough, zip, postalZips } : undefined;
}

function streetScore(street: string[], words: string[], exact: boolean) {
  if (street.length < words.length) return -1;
  const equal = words.every((word, i) => word === street[i]);
  if (equal && street.length === words.length) return 100;
  if (exact) return -1;
  const last = words.at(-1)!;
  const candidate = street[words.length - 1];
  if (words.slice(0, -1).some((word, i) => word !== street[i])
    || (!candidate.startsWith(last) && !tokenExpansions[candidate]?.startsWith(last))) return -1;
  return 80 - 6 * (street.length - words.length) - Math.max(0, candidate.length - last.length);
}

function displayStreet(street: string) {
  if (street !== street.toUpperCase()) return street;
  return street.toLowerCase().replace(/\b\p{L}/gu, character => character.toUpperCase());
}

export function searchAddressIndex(index: AddressIndex, text: string, exact = false, asset?: string): AddressMatch[] {
  const query = parseAddressText(text);
  if (!query) return [];
  const filtered = index.groups.flatMap((group, groupNumber) => {
    if (query.borough && !(exact ? group.borough.toLowerCase() === query.borough : group.borough.toLowerCase().startsWith(query.borough))) return [];
    const score = streetScore(group.words, query.words, exact);
    return score >= 0 ? [{ group, groupNumber, score }] : [];
  }).sort((a, b) => b.score - a.score);

  const entries: AddressMatch[] = [];
  const housePattern = (houses: string) => new RegExp(`^(${houses})\\t([^\\t\\n]*)\\t(-?[\\d.]+)\\t(-?[\\d.]+)\\r?$`, 'gm');
  const exactHouse = housePattern(query.house);
  // NYC's Queens grid separates the cross-street number from the two-digit lot number.
  const compact = /^(\d{1,3})(\d{2}[A-Z]?)$/.exec(query.house);
  const queensHouse = compact ? housePattern(`${query.house}|${compact[1]}-${compact[2]}`) : exactHouse;
  for (const { group, groupNumber } of filtered) {
    const content = index.text.slice(group.start, group.end);
    const pattern = group.borough === 'Queens' ? queensHouse : exactHouse;
    pattern.lastIndex = 0;
    for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
      const [, house, rawZip, rawLon, rawLat] = match;
      const zip = rawZip || undefined;
      if ((query.zip && zip !== query.zip) || (query.postalZips && (!zip || !query.postalZips.includes(zip)))) continue;
      const lon = Number(rawLon);
      const lat = Number(rawLat);
      if (!(lon >= -74.3 && lon <= -73.65 && lat >= 40.45 && lat <= 40.95)) continue;
      const streetAddress = `${house} ${displayStreet(group.street)}`;
      const label = `${streetAddress}, ${group.borough}${zip ? ` ${zip}` : ''}`;
      if (!asset && entries.some(result => result.label === label
        && Math.hypot(result.point[0] - lon, result.point[1] - lat) < 0.0003)) continue;
      const indexRow = asset ? { asset, group: groupNumber, row: content.slice(0, match.index).split('\n').length - 1 } : undefined;
      entries.push({ label, streetAddress, borough: group.borough, zip, point: [lon, lat], ...(indexRow ? { indexRow } : {}) });
      if (entries.length === 6) return entries;
    }
  }
  return entries;
}
