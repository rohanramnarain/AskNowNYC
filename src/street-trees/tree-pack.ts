export type TreeRow = [id: number, x: number, y: number, species: number, condition: number, day: number];
export type StreetLine = [name: string, ...coordinates: number[]];
export type Bounds = { west: number; south: number; east: number; north: number };

const streetScale = 100_000;

// Each cursor can read only within its cell or street section.
class PackedReader {
  constructor(readonly data: Uint8Array, public at: number, readonly end: number) {}

  unsigned() {
    let value = 0;
    for (let i = 0; i < 5 && this.at < this.end; i++) {
      const byte = this.data[this.at++];
      if (i === 4 && byte > 15) break;
      value += (byte & 127) * 2 ** (7 * i);
      if (byte < 128) return value;
    }
    throw new Error('Invalid street-tree integer');
  }

  signed() {
    const value = this.unsigned();
    return (value >>> 1) ^ -(value & 1);
  }

  nextColumn(count: number) {
    const start = this.at;
    for (let row = 0; row < count; row++) {
      while (this.at < this.end && this.data[this.at] >= 128) this.at++;
      if (this.at >= this.end) throw new Error('Incomplete tree column');
      this.at++;
    }
    return new PackedReader(this.data, start, this.at);
  }
}

export function* packedTreeRows(bytes: Uint8Array, start: number, end: number, count: number, days: number[]): Generator<TreeRow> {
  const columns = new PackedReader(bytes, start, end - 2 * count);
  const ids = columns.nextColumn(count);
  const xs = columns.nextColumn(count);
  const ys = columns.nextColumn(count);
  const species = columns.nextColumn(count);
  if (columns.at !== end - 2 * count) throw new Error('Invalid tree column lengths');
  let id = 0, x = 0, y = 0;
  for (let row = 0; row < count; row++) {
    id += ids.unsigned();
    x += xs.signed();
    y += ys.signed();
    const day = days[bytes[columns.at + count + row]];
    if (day === undefined) throw new Error('Invalid street-tree planting date');
    yield [id, x, y, species.unsigned(), bytes[columns.at + row], day];
  }
}

// Store the bounds, name and first point for each line. Only lines intersecting
// the requested map need a coordinate array. The directory has one row per line.
const fields = 9;
export function indexStreetLines(bytes: Uint8Array, start: number, end: number, count: number, names: string[]) {
  if (!Number.isSafeInteger(count) || count < 1 || count > (end - start) / 4 || end > bytes.length) {
    throw new Error('Invalid street-line section');
  }
  const index = new Int32Array(count * fields);
  const reader = new PackedReader(bytes, start, end);
  let x = 0, y = 0;
  for (let n = 0; n < index.length; n += fields) {
    const name = reader.unsigned();
    const steps = reader.unsigned();
    if (name >= names.length || steps > (end - reader.at) / 2) throw new Error('Invalid street line');
    x += reader.signed();
    y += reader.signed();
    const offset = reader.at;
    let nextX = x, nextY = y, west = x, south = y, east = x, north = y;
    for (let i = 0; i < steps; i++) {
      nextX += reader.signed();
      nextY += reader.signed();
      west = Math.min(west, nextX);
      south = Math.min(south, nextY);
      east = Math.max(east, nextX);
      north = Math.max(north, nextY);
    }
    index.set([west, south, east, north, name, x, y, offset, reader.at], n);
  }
  if (reader.at !== end) throw new Error('Extra street-line data');

  return (bounds: Bounds) => {
    const lines: StreetLine[] = [];
    for (let n = 0; n < index.length; n += fields) {
      if (index[n] / streetScale > bounds.east || index[n + 2] / streetScale < bounds.west ||
          index[n + 1] / streetScale > bounds.north || index[n + 3] / streetScale < bounds.south) continue;
      let lon = index[n + 5], lat = index[n + 6];
      const line: StreetLine = [names[index[n + 4]], lon, lat];
      const cursor = new PackedReader(bytes, index[n + 7], index[n + 8]);
      while (cursor.at < cursor.end) {
        lon += cursor.signed();
        lat += cursor.signed();
        line.push(lon, lat);
      }
      lines.push(line);
    }
    return lines;
  };
}
