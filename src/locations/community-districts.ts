import { canonicalizeCivicServices } from '../civic-dictionary/services';

const boroughs = [
  { label: 'Manhattan', number: 1, districts: 12 },
  { label: 'Bronx', number: 2, districts: 12 },
  { label: 'Brooklyn', number: 3, districts: 18 },
  { label: 'Queens', number: 4, districts: 14 },
  { label: 'Staten Island', number: 5, districts: 3 },
];

export const communityBoroughPattern = '(manhattan|(?:the )?bronx|brooklyn|queens|staten island)';
const districtTerm = '(?:(?:community )?(?:district|board)|c\\.?[db]\\.?)';
const districtNumber = '(\\d{1,3})(?:st|nd|rd|th)?\\b';
const namedDistrict = new RegExp(`\\b${communityBoroughPattern}\\s+(?:${districtTerm}\\s*)?#?${districtNumber}(?![-./]\\d)`, 'gi');
const districtInBorough = new RegExp(`\\b${districtTerm}\\s*#?${districtNumber}(?:\\s+in\\s+|,\\s*|\\s+)${communityBoroughPattern}\\b`, 'gi');
const numberedDistrict = new RegExp(`\\b${districtTerm}\\s*#?${districtNumber}(?![-./]\\d)`, 'gi');
const communityBoardOrDistrict = /\b(?:community districts?|c\.?[db]\.?)\s*#?\s*\d{1,3}\b/i;
const sameDistrict = /\b(?:the\s+)?same\s+(?:community\s+)?district\b/gi;
const unspecifiedDistrict = /\b(?:my|our|this|that)\s+(?:community\s+)?district\b/gi;
const ordinalDistrict = new RegExp(`\\b${districtNumber}\\s+${districtTerm}\\s+(?:in\\s+)?${communityBoroughPattern}\\b`, 'gi');
const sameBoard = /\b(?:the\s+)?same\s+(?:community\s+)?(?:board|district)\b/gi;
const unspecifiedBoard = /\b(?:my|our|this|that)\s+(?:community\s+)?(?:board|district)\b/gi;

export function hasNumberedCommunityBoardOrDistrict(text: string) {
  return communityBoardOrDistrict.test(canonicalizeCivicServices(text, 'CB'));
}

export function communityDistrictLabel(value: string) {
  if (!/^[1-5]\d{2}$/.test(value)) return;
  const code = Number(value);
  const borough = boroughs[Math.floor(code / 100) - 1];
  const district = code % 100;
  if (district > 0 && district <= borough.districts) return `${borough.label} Community District ${district}`;
}

function districtId(number: string, name?: string) {
  const value = Number(number);
  const borough = name && boroughs.find(entry => entry.label.toLowerCase() === name.toLowerCase().replace(/^the /, ''));
  const id = String(borough && value < 100 ? borough.number * 100 + value : value);
  return communityDistrictLabel(id) && (!borough || Number(id[0]) === borough.number) ? id : undefined;
}

export function parseCommunityDistricts(text: string, contextId?: string, boardReferences = false) {
  const values = new Set<string>();
  let incomplete = false;
  function retain(id?: string) { if (id) values.add(id); else incomplete = true; }
  const rest = text
    .replace(districtInBorough, (_, number: string, borough: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(ordinalDistrict, (_, number: string, borough: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(namedDistrict, (_, borough: string, number: string) => { retain(districtId(number, borough)); return ' '; })
    .replace(numberedDistrict, (_, number: string) => { retain(districtId(number)); return ' '; })
    .replace(boardReferences ? sameBoard : sameDistrict, () => { retain(contextId && districtId(contextId)); return ' '; })
    .replace(boardReferences ? unspecifiedBoard : unspecifiedDistrict, () => { retain(); return ' '; });
  return { values, incomplete, rest };
}

export function parseCommunityDistrictDetail(value: string, contextId?: string, boardReferences = false) {
  const text = value.trim();
  if (/^#?[1-5]\d{2}$/.test(text)) return districtId(text.replace('#', ''));
  const parsed = parseCommunityDistricts(text, contextId, boardReferences);
  return parsed.values.size === 1 && !parsed.incomplete && !parsed.rest.replace(/[?.!\s]/g, '') ? parsed.values.values().next().value : undefined;
}
