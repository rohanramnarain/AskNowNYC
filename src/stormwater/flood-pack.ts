export type DepthBand = 1 | 2;
export type Box = [west: number, south: number, east: number, north: number];
export type Polygon = [band: DepthBand, bounds: Box, rings: number[][]];
export type FloodLayer = 'lookup' | 'display';

export function boxIntersects(a: Box, b: Box) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

class Cursor {
  constructor(readonly data: DataView, public offset: number, readonly end: number) {}

  byte() {
    if (this.offset >= this.end) throw new Error('Incomplete stormwater record');
    return this.data.getUint8(this.offset++);
  }

  unsigned() {
    // Seven bytes cover the published coordinates at nine decimal places.
    // Arithmetic keeps the values above 32 bits intact.
    let value = 0;
    for (let place = 1; place < 128 ** 7; place *= 128) {
      const next = this.byte();
      value += (next & 127) * place;
      if (next < 128) return value;
    }
    throw new Error('Invalid stormwater integer');
  }

  signed() {
    const value = this.unsigned();
    return value % 2 ? -(value + 1) / 2 : value / 2;
  }

  float() {
    if (this.offset + 8 > this.end) throw new Error('Incomplete stormwater coordinate');
    const value = this.data.getFloat64(this.offset, true);
    this.offset += 8;
    if (!Number.isFinite(value)) throw new Error('Invalid stormwater coordinate');
    return value;
  }
}

function readRings(reader: Cursor, west: number, south: number) {
  const count = reader.unsigned();
  if (count < 1 || count > reader.end - reader.offset) throw new Error('Invalid stormwater ring count');
  const rings: number[][] = [];
  for (let i = 0; i < count; i++) {
    const lengthAndType = reader.unsigned();
    const fractional = lengthAndType % 2;
    const length = lengthAndType - fractional;
    if (length < 8 || length * (fractional ? 8 : 1) > reader.end - reader.offset) {
      throw new Error('Invalid stormwater ring length');
    }
    if (fractional) {
      rings.push(Array.from({ length }, () => reader.float()));
    } else {
      const ring = [west + reader.signed(), south + reader.signed()];
      let x = 0, y = 0;
      while (ring.length < length) {
        x += reader.signed();
        y += reader.signed();
        ring.push(x, y);
      }
      rings.push(ring);
    }
  }
  if (reader.offset !== reader.end) throw new Error('Unexpected stormwater ring data');
  return rings;
}

export function openStormwaterPack(bytes: Uint8Array, counts: Record<FloodLayer, number>) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.byteLength < 8 || data.getUint32(0) !== 0x4e595332) throw new Error('Invalid stormwater header'); // NYS2
  const displayStart = 8 + data.getUint32(4, true);
  if (displayStart <= 8 || displayStart >= data.byteLength) throw new Error('Invalid stormwater layers');

  return {
    lookupScale: 1e9,
    displayScale: 1e7,
    // Skipping a polygon only reads its bound and payload length.
    *polygons(layer: FloodLayer, query: Box): Generator<Polygon> {
      const reader = layer === 'lookup'
        ? new Cursor(data, 8, displayStart)
        : new Cursor(data, displayStart, data.byteLength);
      let west = 0, south = 0;
      for (let i = 0; i < counts[layer]; i++) {
        const band = reader.byte();
        if (band !== 1 && band !== 2) throw new Error('Invalid stormwater depth band');
        west += reader.signed();
        south += reader.signed();
        const bounds: Box = [west, south, west + reader.unsigned(), south + reader.unsigned()];
        const length = reader.unsigned();
        const end = reader.offset + length;
        if (length < 1 || end > reader.end) throw new Error('Invalid stormwater polygon length');
        if (boxIntersects(bounds, query)) {
          yield [band, bounds, readRings(new Cursor(data, reader.offset, end), west, south)];
        }
        reader.offset = end;
      }
      if (reader.offset !== reader.end) throw new Error('Stormwater polygon count does not match');
    },
  };
}
