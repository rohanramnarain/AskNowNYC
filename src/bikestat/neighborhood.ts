import directory from '../locations/community-board-neighborhoods.json';
import { communityBoroughPattern, communityDistrictLabel } from '../locations/community-districts';

const boroughQualifier = new RegExp(`\\b${communityBoroughPattern}$`, 'i');
const inBorough = new RegExp(`\\bin\\s+${communityBoroughPattern}\\b`, 'gi');
const placeCue = /\b(?:in|near|around|at|for|by|across)\s+/i;
const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[\p{M}.'’]/gu, '')
  .replace(/[^\p{L}\d]+/gu, ' ').trim();

const neighborhoods = new Map<string, { name: string; districts: string[] }>();
for (const [id, names] of Object.entries(directory.districts)) {
  for (const name of names) {
    const key = normalize(name);
    const entry = neighborhoods.get(key);
    if (entry) entry.districts.push(id);
    else neighborhoods.set(key, { name, districts: [id] });
  }
}

export function bikeNeighborhood(text: string) {
  for (const part of text.replace(inBorough, '$1').split(placeCue).reverse()) {
    const candidate = normalize(part).replace(/\s+(?:in|for|during|near|around|at|by)$/, '')
      .replace(/\s+(?:nyc|ny|new york city|new york)$/, '').replace(/^the /, '');
    const whole = neighborhoods.get(candidate);
    if (whole) return whole;
    const borough = boroughQualifier.exec(candidate);
    if (!borough) continue;
    const entry = neighborhoods.get(candidate.slice(0, borough.index).trim());
    if (!entry) continue;
    const qualifier = borough[1].toLowerCase().replace(/^the /, '');
    const districts = entry.districts.filter(id => communityDistrictLabel(id)?.toLowerCase()
      .startsWith(qualifier + ' community district '));
    if (districts.length) return { name: entry.name, districts };
  }
}
