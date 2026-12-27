import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { isPermitHistoryQuestion, parseBuildingRecordsQuestion, permitDraft, permitExample } from './query';
import { decodePermitSnapshot, findIssuance, indexPermits, lookupPermitHistory, permitId, workLabel } from './permit-history';
import { openPermitPack, permitBuildingRanges } from './permit-pack.mjs';
import { exactPermitHash, readPermitHash } from './permit-record';
import { watchBaseline, validBin } from './watchlist';

const location = (label: string) => ({ label, point: [-74, 40.7] as [number, number] });
const address = location('375 Pearl St, Manhattan 10038');
const manifest = JSON.parse(readFileSync('public/permit-history/PROVENANCE.json', 'utf8'));
const baseline = JSON.parse(readFileSync('evaluation/b30/375-pearl.json', 'utf8'));
const compressed = readFileSync('public/permit-history/' + manifest.file);
let index: ReturnType<typeof indexPermits>;

beforeAll(async () => {
  const bytes = await decodePermitSnapshot(new Response(new Uint8Array(compressed)), manifest);
  index = indexPermits(bytes, { version: manifest.version, date: manifest.date, window: manifest.window }, manifest.schema);
});

function history(question: string, place = address) {
  const parsed = parseBuildingRecordsQuestion(question, { address: place });
  if (parsed.kind !== 'ready' || parsed.parameters.lookup !== 'permits') throw new Error('Expected permit lookup');
  const result = lookupPermitHistory(index, parsed.parameters);
  if (result.state !== 'history') throw new Error('Expected building history');
  return result;
}

describe('local 2026 permit history', () => {
  it('saves the entire building without retaining address, lot, query, map or work descriptions', async () => {
    const { bin, jobs } = history(permitExample);
    const permits = jobs.flatMap(job => job.issuances);
    const saved = await watchBaseline({ bin, permits });
    if (saved.source !== 'dob') throw new Error('Expected DOB baseline');
    expect(saved).toMatchObject({ bin: '1001389', version: manifest.version, date: manifest.date });
    expect(saved.permits).toHaveLength(6);
    expect(saved.permits[0]).toMatchObject({ key: permits[0].record.key, status: 'Signed-off',
      descriptionHash: createHash('sha256').update(permits[0].description!).digest('hex') });
    expect(saved.permits.find(row => row.filing.startsWith('140925088'))?.sequence).toBe('07');
    expect(JSON.stringify(saved)).not.toMatch(/pearl|manhattan|1001137501|data center|question|address|point/i);
  });

  it('refuses mixed, missing or duplicate evidence before writing a watchlist entry', async () => {
    const { bin, jobs } = history(permitExample);
    const [a, b] = jobs.flatMap(job => job.issuances);
    expect(['1000000', '0000000', '6000001', '1001389 extra', 1001389].some(validBin)).toBe(false);
    await expect(watchBaseline({ bin, permits: [] })).rejects.toThrow();
    await expect(watchBaseline({ bin, permits: [a, a] })).rejects.toThrow();
    await expect(watchBaseline({ bin, permits: [a, { ...b, bin: '1001390' }] })).rejects.toThrow();
    await expect(watchBaseline({ bin, permits: [a, { ...b, record: { ...b.record, date: '2026-12-19' } }] })).rejects.toThrow();
  });

  it('verifies the dated citywide download, including 5 boroughs and the decoded Vite response', async () => {
    expect(createHash('sha256').update(compressed).digest('hex')).toBe(manifest.sha256);
    expect(index.buildings.size).toBe(manifest.counts.buildings);
    expect(Object.values(manifest.issuancesByBorough)).toHaveLength(5);
    const bytes = gunzipSync(compressed);
    const response = new Response(new Uint8Array(bytes), { headers: {
      'Content-Type': 'text/tab-separated-values', 'Content-Encoding': 'gzip',
    } });
    expect((await decodePermitSnapshot(response, manifest)).byteLength).toBe(manifest.decodedBytes);
    await expect(decodePermitSnapshot(new Response('bad', { headers: {
      'Content-Type': 'text/tab-separated-values', 'Content-Encoding': 'gzip',
    } }), { ...manifest, decodedBytes: 3 })).rejects.toThrow(/manifest/);
  });

  it('round-trips every original issuance and preserves links issued before repacking', () => {
    const data = gunzipSync(compressed);
    const pack = openPermitPack(data, manifest.schema);
    const digest = createHash('sha256');
    let issuances = 0;
    for (const { offset, tab, end } of permitBuildingRanges(data, pack.start)) {
      const header = pack.readHeader(offset, tab);
      const rows = pack.readRows(data.toString('utf8', tab + 1, end), header[2]);
      digest.update(JSON.stringify(header) + '\t' + JSON.stringify(rows) + '\n');
      issuances += rows.length;
    }
    expect(issuances).toBe(153215);
    expect(digest.digest('hex')).toBe('2e7d18b1dac6250dc9d55f5abd5f9bb6573ce93be186c99fff4a93d3c4c65ef6');
    const savedLink = '#question-permit-v1=rbx6-tga4/M01415768-I1-GC/1/470007496/37c970391b356208/2026-12-20';
    const { jobs } = history(permitExample);
    expect(exactPermitHash(jobs[0].issuances[0].record)).toBe(savedLink);
    const { snapshot } = findIssuance(index, readPermitHash(savedLink)!.key);
    expect([...snapshot.rows][0].status).toBe('Signed-off');
  });

  it('routes the example, the editable question and Civic Dictionary aliases together', () => {
    for (const question of [permitExample, permitDraft, 'Department of Buildings permits for 375 Pearl Street',
      'What happened to the data centre at 375 Pearl St?', 'Is the data-center permit signed off at 375 Pearl St?',
      'What’s being built at 375 Pearl Street?', 'Show me the permit history for this building']) {
      expect(resolveCapability(question, { area: 'neighborhood' }), question).toMatchObject({ invocation: { id: 'building_records.hpd' } });
      expect(parseBuildingRecordsQuestion(question, {})).toMatchObject({ kind: 'clarify', missing: 'address' });
    }
    for (const input of ['construction permits', 'permit history', 'data center work']) {
      expect(suggestQuestions(input, 'neighborhood')[0]?.area, input).toBe('building-records');
    }
  });

  it('keeps unrelated lookups, legal questions and unsupported dates out of the history', () => {
    for (const text of ['DOB after-hours construction permits near 360 Adams St', 'What permits are around 375 Greenwich St?',
      'Do I need a construction permit for plumbing?', 'Check open HPD violations', 'Street event permits at 360 Adams St']) {
      expect(isPermitHistoryQuestion(text), text).toBe(false);
    }
    expect(parseBuildingRecordsQuestion('Construction permits at 375 Pearl St in 2025', { address }).kind).toBe('unsupported');
    expect(parseBuildingRecordsQuestion('Construction permits at 2025 Broadway, Manhattan', { address }).kind).toBe('ready');
    expect(parseBuildingRecordsQuestion('Construction permits for 100 Main St, Newark, NJ', {}).kind).toBe('unsupported');
  });

  it.each([['data center', 0], ['sprinkler', 1], ['scaffold', 2]] as const)('ranks the requested %s filing and verifies its identity against DOB', (topic, i) => {
    const q = 'What happened to the ' + topic + ' work at 375 Pearl St, Manhattan?';
    const result = history(q);
    expect(result.bin).toBe('1001389');
    expect(result.jobs).toHaveLength(6);
    expect(result.matched).toBe(true);
    const item = result.jobs[0].issuances[0];
    const row = baseline.rows[i];
    expect(item).toMatchObject({
      bin: row.bin, bbl: row.bbl, filing: row.job_filing_number, status: row.permit_status,
      issued: row.issued_date.slice(0, 10), expires: row.expired_date.slice(0, 10), description: row.job_description,
      record: { key: { source: baseline.dataset, workPermit: row.work_permit, sequence: row.sequence_number, tracking: row.tracking_number } },
    });
    expect(readPermitHash(exactPermitHash(item.record)!)).toEqual(item.record);
  });

  it('orders general history by issuance date and separates boroughs, missing work and missing buildings', () => {
    expect(permitId(history(permitDraft).jobs[0].issuances[0])).toBe('M01463904-I1-SC');
    const brooklyn = history(permitDraft, location('375 Pearl Street, Brooklyn 11201'));
    expect(brooklyn.bin).toBe('3000261');
    expect(workLabel(brooklyn.jobs[0].issuances[0])).toBe('Plumbing');
    expect(history('Show solar panel permits at 375 Pearl Street')).toMatchObject({ focus: 'solar', matched: false });
    expect(lookupPermitHistory(index, { lookup: 'permits', question: permitDraft, address: location('99999 Pearl St, Manhattan') }))
      .toMatchObject({ state: 'empty' });
  });

  it('asks before using a second building on a lot and keeps sequences distinct within one filing', () => {
    const lot = '1001137501';
    const entry = (seq: string) => [lot, 'M01415768-I1', 'M01415768-I1-GC', seq, '47000749' + seq, 'Permit Issued',
      '2026-06-2' + seq, null, null, ['General Construction', 'Structural']];
    const tiny = indexPermits(new TextEncoder().encode(['1001389', '1001390'].map((bin, i) =>
      JSON.stringify([bin, [[String(375 + i), 'PEARL ST']], [lot]]) + '\t' + JSON.stringify([entry('1'), entry('2')]) + '\n').join('')), manifest);
    const lookup = (bin?: string) => lookupPermitHistory(tiny, { lookup: 'permits', question: permitDraft, address, bin });
    expect(lookup()).toMatchObject({ state: 'choose', buildings: [{ bin: '1001389' }, { bin: '1001390' }] });
    expect(lookup('3000261').state).toBe('choose');
    expect(lookup('1001389')).toMatchObject({ state: 'history', jobs: [{ issuances: [
      { sequence: '2', workTypes: ['General Construction', 'Structural'] }, { sequence: '1' },
    ] }] });
  });

  it('maps the selected BIN on a shared lot, even if the original question used its neighbor', () => {
    const request = { lookup: 'permits', address: location('54 Livingston St, Brooklyn'), question: permitDraft } as const;
    expect(lookupPermitHistory(index, request)).toMatchObject({ state: 'choose',
      buildings: [{ bin: '3002632' }, { bin: '3340290' }] });
    const chosen = lookupPermitHistory(index, { ...request, bin: '3340290' });
    expect(chosen).toMatchObject({ state: 'history', address: '56 LIVINGSTON STREET, Brooklyn', bin: '3340290' });
    expect(chosen).not.toHaveProperty('location');
    expect(lookupPermitHistory(index, { ...request, bin: '1001389' }).state).toBe('choose');
  });

  it('uses the same building addresses for an alias search and a recipient without the search text', () => {
    const result = history(permitDraft, location('4770 3 Ave, Bronx 10458'));
    expect(result.address).toBe('1 FORDHAM PLAZA, Bronx');
    expect(result.aliases).toContain('4770 3 AVENUE, Bronx');
    const shared = findIssuance(index, result.jobs[0].issuances[0].record.key);
    expect(shared.place).toEqual({ address: result.address, aliases: result.aliases });
  });

  it('matches the borough-qualified Grand Conc abbreviation and keeps all four Adams St sequences', () => {
    expect(history(permitDraft, location('851 Grand Conc, Bronx 10451')).bin).toBe('2002869');
    const result = history('Show sidewalk shed permits', location('360 Adams St, Brooklyn'));
    expect(result.jobs[0].issuances.map(row => [permitId(row), row.sequence, row.expires])).toEqual([
      ['B01291732-I1-SH', '4', '2027-02-13'], ['B01291732-I1-SH', '3', '2026-12-14'],
      ['B01291732-I1-SH', '2', '2026-09-15'], ['B01291732-I1-SH', '1', '2026-05-28'],
    ]);
  });
});
