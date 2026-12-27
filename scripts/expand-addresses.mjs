// Stream canonical address rows to the Python DSNY and postal importers.
// Keep the compact format and precision rules in one place.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { gunzipSync } from 'node:zlib';
import { expandedStreets } from '../src/addresses/codec.mjs';

const path = process.argv[2];
const manifest = JSON.parse(readFileSync(path, 'utf8'));
assert.equal(manifest.schema, 2);
const file = readFileSync(join(dirname(path), manifest.asset));
assert.equal(createHash('sha256').update(file).digest('hex'), manifest.sha256);
const rows = createHash('sha256');
async function* expand() {
  for (const street of expandedStreets(gunzipSync(file).toString())) {
    rows.update(street);
    yield street;
  }
  assert.equal(rows.digest('hex'), manifest.rowsSha256);
}
await pipeline(expand(), process.stdout);
