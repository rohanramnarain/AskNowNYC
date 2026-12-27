import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { addressGroups, expandedStreets, packStreet, streetRows } from './codec.mjs';
import { parseAddressIndex, searchAddressIndex } from './index';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(readFileSync('public/addresses/manifest.json', 'utf8'));
const file = readFileSync('public/addresses/' + manifest.asset);
const decoded = gunzipSync(file);
const packed = decoded.toString();

describe('citywide address pack', () => {
  it('preserves every original street, point, ZIP, coordinate and DSNY row position', () => {
    expect(manifest.schema).toBe(2);
    expect(sha(file)).toBe(manifest.sha256);
    expect(sha(decoded)).toBe(manifest.decodedSha256);
    expect(file.length).toBe(manifest.bytes);
    expect(decoded.length).toBe(manifest.decodedBytes);
    const canonical = createHash('sha256');
    for (const block of expandedStreets(packed)) canonical.update(block);
    // Independently measured on the uncompressed July 7 v1 file before conversion.
    expect(manifest.rowsSha256).toBe('2f474b98af20d6abdfd565d23433629c2f5d964944427d67e340bc37b27a7108');
    expect(canonical.digest('hex')).toBe(manifest.rowsSha256);
    const index = parseAddressIndex(packed);
    expect(index.count).toBe(967870);
    expect(index.groups).toHaveLength(9387);
    expect(index.count).toBe(manifest.count);
    expect(index.groups.length).toBe(manifest.groups);
  }, 15000);

  it('keeps DSNY aligned with every street group in the current pack', () => {
    const pickup = JSON.parse(readFileSync('public/trash-pickup/PROVENANCE.json', 'utf8'));
    const routes = readFileSync('public/trash-pickup/' + pickup.addresses.asset);
    expect(sha(routes)).toBe(pickup.addresses.sha256);
    const { addressAsset, groups } = JSON.parse(gunzipSync(routes).toString());
    expect(addressAsset).toBe(manifest.asset);
    expect(pickup.sources.addresses.sha256).toBe(manifest.sha256);
    expect(groups.map((rows: number[]) => rows.length)).toEqual(Array.from(addressGroups(packed), group => group.count));
  });

  it('retains literal spellings, lost and restored ZIPs, and coordinate deltas of either sign', () => {
    const rows = [
      ['10-01', '11364', '-73.76000', '40.74545'],
      ['10-01B', '', '-73.76012', '40.74525'],
      ['10 1/2', '11364', '-73.76000', '40.74527'],
      ['0010', '11364', '-73.76002', '40.74522'],
      ['10-02', '11364', '-73.76001', '40.74545'],
      ['1002', '11364', '-73.76011', '40.74546'],
    ];
    const text = packStreet('67 AVE', '4', rows);
    expect([...expandedStreets(text)]).toEqual(['\t67 AVE\t4\n' + rows.map(row => row.join('\t') + '\n').join('')]);
    const matches = searchAddressIndex(parseAddressIndex(text), '1002 67th Ave, Queens', true, 'fixture');
    expect(matches.map(m => [m.streetAddress, m.indexRow?.row])).toEqual([['10-02 67 Ave', 4], ['1002 67 Ave', 5]]);
  });

  it('rejects invalid groups, unfinished deltas, broken literals and extra point data', () => {
    expect(() => parseAddressIndex('MAIN ST\t1\t2\t?\t?\t?\t?\n')).toThrow();
    for (const houses of ['~', '!', '??']) {
      const [group] = addressGroups('MAIN ST\t1\t1\t' + houses + '\t?\t?\t?\n');
      expect(() => [...streetRows(group)]).toThrow();
    }
  });
});
