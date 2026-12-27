import { gunzipSync } from 'node:zlib';
import { openPermitPack, permitBuildingRanges } from '../src/building-records/permit-pack.mjs';

export function permitFixtures(compressed, schema, bins) {
  const data = gunzipSync(compressed);
  const pack = openPermitPack(data, schema);
  const fixtures = new Map();
  for (const { offset, tab, end } of permitBuildingRanges(data, pack.start)) {
    const header = pack.readHeader(offset, tab);
    const [bin, , lots] = header;
    if (!bins.has(bin)) continue;
    fixtures.set(bin, { header, rows: pack.readRows(data.toString('utf8', tab + 1, end), lots) });
    if (fixtures.size === bins.size) break;
  }
  return fixtures;
}
