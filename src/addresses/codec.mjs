// One TSV line per street and borough. Four independent delta streams keep
// repeated steps together for gzip. Restart each stream at zero per street.
// Signed integers use the printable 5-bit varint encoding of encoded polylines.
function delta(value) {
  let bits = value < 0 ? -2 * value - 1 : 2 * value;
  let result = '';
  while (bits >= 32) {
    result += String.fromCharCode(95 + (bits & 31));
    bits >>>= 5;
  }
  return result + String.fromCharCode(63 + bits);
}

export function packStreet(street, borough, rows) {
  let house = 0, zip = 0, lon = 0, lat = 0;
  let houses = '', zips = '', lons = '', lats = '';
  for (const [number, postal, x, y] of rows) {
    // Negative numbers represent a hyphen before the last two digits.
    // Preserve other spellings (leading zeros, suffixes, fractions) verbatim.
    const next = /^(0|[1-9]\d{0,5})$/.test(number) ? Number(number)
      : /^[1-9]\d{0,5}-\d\d$/.test(number) ? -Number(number.replace('-', '')) : null;
    if (next === null) {
      if (!number || number.includes('!')) throw new Error('Invalid literal house number');
      houses += '!' + number + '!';
    } else {
      houses += delta(next - house);
      house = next;
    }
    const newZip = Number(postal);
    const newLon = Math.round(Number(x) * 100000);
    const newLat = Math.round(Number(y) * 100000);
    zips += delta(newZip - zip);
    lons += delta(newLon - lon);
    lats += delta(newLat - lat);
    zip = newZip;
    lon = newLon;
    lat = newLat;
  }
  return [street, borough, rows.length, houses, zips, lons, lats].join('\t') + '\n';
}

function readDelta(stream) {
  let result = 0;
  for (let shift = 0; shift <= 25; shift += 5) {
    const code = stream.text.charCodeAt(stream.at++) - 63;
    if (!(code >= 0 && code < 64)) break;
    result |= (code & 31) << shift;
    if (code < 32) return (result >>> 1) ^ -(result & 1);
  }
  throw new Error('Invalid address delta');
}

export function* addressGroups(text) {
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [street, borough, size, ...columns] = line.split('\t');
    const count = Number(size);
    if (!street || !/^[1-5]$/.test(borough) || !Number.isSafeInteger(count) || count < 1
      || columns.length !== 4 || columns.some(column => column.length < count)) throw new Error('Invalid address group');
    yield { street, borough, count, columns };
  }
}

// Stream only the streets that matched the query. Don't allocate a point
// object for every other house. Row positions also join to DSNY pickup data.
export function* streetRows(group, wanted, alternate) {
  const [houses, zips, lons, lats] = group.columns.map(text => ({ text, at: 0 }));
  let house = 0, zip = 0, lon = 0, lat = 0;
  for (let row = 0; row < group.count; row++) {
    let number;
    if (houses.text[houses.at] === '!') {
      const end = houses.text.indexOf('!', ++houses.at);
      if (end <= houses.at) throw new Error('Invalid literal house number');
      number = houses.text.slice(houses.at, end);
      houses.at = end + 1;
    } else {
      house += readDelta(houses);
      const digits = String(Math.abs(house));
      number = house < 0 ? digits.slice(0, -2) + '-' + digits.slice(-2) : digits;
    }
    zip += readDelta(zips);
    lon += readDelta(lons);
    lat += readDelta(lats);
    if (wanted !== undefined && number !== wanted && number !== alternate) continue;
    yield { row, house: number, zip: zip ? String(zip).padStart(5, '0') : '', lon: lon / 100000, lat: lat / 100000 };
  }
  if ([houses, zips, lons, lats].some(stream => stream.at !== stream.text.length)) throw new Error('Extra address data');
}

// Only build-time consumers and fidelity tests expand the entire city.
export function* expandedStreets(text) {
  for (const group of addressGroups(text)) {
    let block = '\t' + group.street + '\t' + group.borough + '\n';
    for (const { house, zip, lon, lat } of streetRows(group)) {
      block += [house, zip, lon.toFixed(5), lat.toFixed(5)].join('\t') + '\n';
    }
    yield block;
  }
}
