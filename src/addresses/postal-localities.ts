import localities from './postal-localities.json';

// GeoNames USA postal codes, CC BY 4.0, filtered to ZIPs in the local NYC address index.
// https://www.geonames.org/ · https://creativecommons.org/licenses/by/4.0/
const postalZips = new Map(Object.entries(localities));
for (const [name, zips] of Object.entries(localities)) {
  if (name.startsWith('Saint ')) {
    postalZips.set(name.replace('Saint ', 'St '), zips);
    postalZips.set(name.replace('Saint ', 'St. '), zips);
  }
}

export const nycPostalLocalities = [...postalZips.keys()].sort((left, right) => right.length - left.length);

function localityKey(name: string) {
  return name.toLowerCase().replaceAll('.', '').replace(/\s+/g, ' ');
}

const normalizedZips = new Map([...postalZips].map(([name, zips]) => [localityKey(name), zips]));

export function zipsForPostalLocality(name: string) {
  return normalizedZips.get(localityKey(name));
}
