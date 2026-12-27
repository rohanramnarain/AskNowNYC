import { readPublicAsset } from '../search/public-cache';
import { streetTokens } from '../addresses/index';
import type { MapLocation } from '../addresses/types';
import { isPermitDate } from '../after-hours/query';
import { parseBuildingAddress } from './data';
import { openPermitPack, permitBuildingRanges, type PermitEntry } from './permit-pack.mjs';
import { sameKey, selectPermit, type PermitKey, type PermitRevision, type PermitRow, type PermitSnapshot } from './permit-record';

const base = import.meta.env.BASE_URL + 'permit-history/';
export const permitProvenance = base + 'PROVENANCE.json';
export const dobNowDataset = 'https://data.cityofnewyork.us/d/rbx6-tga4';
export const bisDataset = 'https://data.cityofnewyork.us/d/ipu4-2q9a';

export type PermitRequest = { lookup: 'permits'; question: string; address: MapLocation; bin?: string };
export type Issuance = Extract<ReturnType<typeof selectPermit>, { kind: 'matched' }> & { sequence: string };
export type PermitJob = { filing: string; issuances: Issuance[] };
type Coverage = PermitRevision & { window: { from: string; through: string } };
export type Manifest = Coverage & { schema: number; file: string; sha256: string; decodedSha256: string; bytes: number;
  decodedBytes: number; canonicalSha256?: string; counts: { buildings: number }; stale?: boolean };
type Building = { labels: string[]; lots: string[]; start: number; end: number };
type Index = {
  coverage: Coverage; data: Uint8Array; pack: ReturnType<typeof openPermitPack>; buildings: Map<string, Building>;
  addresses: Map<string, Set<string>>; lots: Map<string, Set<string>>;
};
export type PermitPlace = { address?: string; aliases?: string[]; location?: MapLocation };
export type PermitHistory = { kind: 'permits'; coverage: Coverage } & (
  | { state: 'empty'; location: MapLocation }
  | { state: 'stale' }
  | { state: 'choose'; buildings: { bin: string; label: string }[] }
  | (PermitPlace & { state: 'history'; bin: string; jobs: PermitJob[]; focus?: string; matched: boolean })
);

const decoder = new TextDecoder();
const boroughs = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
// Both views use the same ordered set of addresses for the selected BIN.
// The original query may refer to another entrance or even another BIN on the lot.
function buildingPlace(bin: string, building: Building): PermitPlace {
  const [address, ...aliases] = building.labels.map(label => label + ', ' + boroughs[Number(bin[0]) - 1]);
  return { address, aliases };
}

function addressKey(code: string, house: string, street: string) {
  const number = house.replace('–', '-').toUpperCase();
  return [code, code === '4' ? number.replace('-', '') : number, ...streetTokens(street)].join(' ');
}

function add(index: Map<string, Set<string>>, key: string, bin: string) {
  const group = index.get(key);
  if (group) group.add(bin);
  else index.set(key, new Set([bin]));
}

// Keep the large filing descriptions encoded. Parse only the header of each building
// during indexing and decode the selected building on demand in the existing worker.
export function indexPermits(data: Uint8Array, coverage: Coverage, schema = 1): Index {
  const pack = openPermitPack(data, schema);
  const result: Index = { coverage, data, pack, buildings: new Map(), addresses: new Map(), lots: new Map() };
  for (const { offset, tab, end } of permitBuildingRanges(data, pack.start)) {
    const [bin, addresses, lots] = pack.readHeader(offset, tab);
    if (!/^[1-5]\d{6}$/.test(bin) || result.buildings.has(bin)) throw new Error('Invalid building ID');
    result.buildings.set(bin, { labels: addresses.map(parts => parts.join(' ')), lots, start: tab + 1, end });
    for (const [number, street] of addresses) add(result.addresses, addressKey(bin[0], number, street), bin);
    for (const lot of lots) add(result.lots, lot, bin);
  }
  return result;
}

function buildingRows(bin: string, entries: PermitEntry[]) {
  return entries.map(([bbl, filing, id, sequence, tracking, status, issued, expires, description, types]) => {
    const key: PermitKey = tracking === null ? { source: 'ipu4-2q9a', permitSiNo: id }
      : { source: 'rbx6-tga4', workPermit: id, sequence, tracking };
    const rows = (types.length ? types : ['']).map((workType): PermitRow =>
      ({ key, bin, filing, bbl, workType, issued, expires, status, description }));
    return { key, sequence, rows };
  });
}

export function readBuilding(index: Index, bin: string) {
  const { start, end, lots } = index.buildings.get(bin)!;
  const payload = decoder.decode(index.data.subarray(start, end));
  return buildingRows(bin, index.pack.readRows(payload, lots)).map(({ key, sequence, rows }): Issuance => {
    const selected = selectPermit({ ...index.coverage, rows }, key);
    if (selected.kind !== 'matched') throw new Error('Invalid issuance in permit snapshot');
    return { ...selected, sequence };
  });
}

// Scan the citywide bytes only on replay. Parse candidate buildings and check
// the full key across every match, including duplicates under other BINs.
export function findIssuance(index: Index, key: PermitKey) {
  const id = JSON.stringify(key.source === 'rbx6-tga4' ? key.workPermit : key.permitSiNo);
  const rows: PermitRow[] = [];
  let sequence: string | undefined;
  let place: PermitPlace | undefined;
  for (const [bin, building] of index.buildings) {
    const payload = decoder.decode(index.data.subarray(building.start, building.end));
    if (!payload.includes(id)) continue;
    for (const entry of buildingRows(bin, index.pack.readRows(payload, building.lots))) {
      if (!sameKey(key, entry.key)) continue;
      rows.push(...entry.rows);
      sequence = entry.sequence;
      place = buildingPlace(bin, building);
    }
  }
  const { from, through } = index.coverage.window;
  const snapshot: PermitSnapshot = { ...index.coverage, rows };
  if (rows.some(row => row.issued < from || row.issued > through)) snapshot.unavailable = 'outside-coverage';
  return { snapshot, place, sequence };
}

const bisTypes: Record<string, string> = {
  AL: 'Alteration', NB: 'New building', PL: 'Plumbing', FO: 'Foundation', DM: 'Demolition', EQ: 'Construction equipment',
  EW: 'Equipment work', BL: 'Boiler', SP: 'Sprinkler', MH: 'Mechanical / HVAC', SH: 'Sidewalk shed', SF: 'Scaffold',
  OT: 'Other', FN: 'Fence', SD: 'Standpipe', SG: 'Sign', FB: 'Fuel burning', FS: 'Fuel storage', EA: 'Earthwork',
};
export function workLabel(item: Pick<Issuance, 'record' | 'workTypes'>) {
  return item.workTypes.map(type => item.record.key.source === 'rbx6-tga4' ? type
    : type.split(' · ').map(code => bisTypes[code] ?? code).join(' · ')).join(', ') || 'Work type unlisted';
}

export function permitId({ record: { key } }: Issuance) {
  return key.source === 'rbx6-tga4' ? key.workPermit : key.permitSiNo;
}

// These are work terms, independent of the address. Match them in the published
// description as well as the category (e.g. data center under General Construction).
const topics: [string, RegExp][] = [
  ['data center', /\bdata[-\s]?cent(?:er|re)s?\b/i],
  ['sprinkler', /\bsprinklers?\b/i], ['scaffold', /\bscaffold(?:ing|s)?\b/i],
  ['sidewalk shed', /\bsidewalk sheds?\b/i], ['sign', /\b(?:wall |illuminated )?signs?\b(?![- ]off)/i],
  ['solar', /\bsolar\b/i], ['demolition', /\bdemoli(?:tion|sh\w*)\b/i],
  ['plumbing', /\bplumbing\b/i], ['boiler', /\bboilers?\b/i], ['foundation', /\bfoundations?\b/i],
  ['electrical', /\belectrical\b/i], ['elevator', /\belevators?\b/i], ['mechanical', /\bmechanical\b/i],
  ['roof', /\broof(?:ing|s)?\b/i], ['facade', /\bfa[cç]ade\b/i], ['fence', /\bfenc(?:e|ing)\b/i],
  ['alteration', /\balterations?\b/i], ['new building', /\bnew building\b/i],
];

export function permitTopic(description: string) {
  return topics.find(([, pattern]) => pattern.test(description));
}

function rankJobs(issuances: Issuance[], question: string) {
  const id = /\b[BMQSX]\d{8}-[A-Z]\d(?:-[A-Z0-9]{1,4}){0,2}\b/i.exec(question)?.[0].toUpperCase()
    ?? /\bBIS (?:permit )?(?:ID )?#?(\d{6,10})\b/i.exec(question)?.[1];
  const topic = permitTopic(question);
  const focus = id ?? topic?.[0];
  const matches = (item: Issuance) => id ? permitId(item) === id || item.filing === id
    : Boolean(topic && topic[1].test(workLabel(item) + ' ' + (item.description ?? '')));
  const ranked = (a: Issuance, b: Issuance) => Number(matches(b)) - Number(matches(a))
    || b.issued.localeCompare(a.issued) || Number(b.sequence) - Number(a.sequence) || permitId(a).localeCompare(permitId(b));
  const jobs = new Map<string, PermitJob>();
  for (const item of issuances.sort(ranked)) {
    const job = jobs.get(item.filing) ?? { filing: item.filing, issuances: [] };
    job.issuances.push(item);
    jobs.set(item.filing, job);
  }
  return { jobs: [...jobs.values()], focus, matched: Boolean(issuances.length && matches(issuances[0])) };
}

export function lookupPermitHistory(index: Index, request: PermitRequest): PermitHistory {
  const { address, question } = request;
  const common = { kind: 'permits', coverage: index.coverage } as const;
  const parts = parseBuildingAddress(address.label);
  const direct = parts && index.addresses.get(addressKey(parts.code, parts.house, parts.street));
  if (!direct?.size) return { ...common, state: 'empty', location: address };
  const candidates = new Set(direct);
  for (const bin of direct) {
    for (const lot of index.buildings.get(bin)!.lots) {
      for (const other of index.lots.get(lot) ?? []) candidates.add(other);
    }
  }
  const bin = request.bin ?? (candidates.size === 1 ? [...direct][0] : undefined);
  if (!bin || !candidates.has(bin)) return {
    ...common, state: 'choose', buildings: [...candidates].map(id => ({ bin: id, label: index.buildings.get(id)!.labels[0] ?? '' })),
  };
  return { ...common, state: 'history', bin, ...buildingPlace(bin, index.buildings.get(bin)!), ...rankJobs(readBuilding(index, bin), question) };
}

export async function decodePermitSnapshot(response: Response, manifest: Manifest) {
  if (!response.ok || !response.body) throw new Error('Missing permit history');
  // Vite serves .tsv.gz as encoded text. Hosting serves the same file as application/gzip.
  const decodedByFetch = response.headers.get('Content-Encoding') === 'gzip'
    && response.headers.get('Content-Type')?.startsWith('text/');
  const stream = decodedByFetch ? response.body : response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = new Uint8Array(manifest.decodedBytes);
  const reader = stream.getReader();
  let cursor = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    data.set(value, cursor);
    cursor += value.byteLength;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  if (cursor !== data.length || Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') !== manifest.decodedSha256) {
    throw new Error('Permit snapshot does not match the manifest');
  }
  return data;
}

const options = { redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' } as const;
type Catalog = { latest: Manifest; archives: Manifest[] };
let cached: Catalog | undefined;

function validateRelease(manifest: Manifest) {
  const { version, date, window, sha256, file } = manifest;
  if (![1, 2].includes(manifest.schema) || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)
      || typeof version !== 'string' || !/^[a-f0-9]{16}$/.test(version)
      || (manifest.schema === 1 && version !== sha256.slice(0, 16))
      || (manifest.schema === 2 && !/^[a-f0-9]{64}$/.test(manifest.canonicalSha256 ?? ''))
      || ![date, window?.from, window?.through].every(day => typeof day === 'string' && isPermitDate(day))
      || window.from > window.through || window.through > date
      || typeof manifest.decodedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.decodedSha256)
      || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1
      || !Number.isSafeInteger(manifest.counts.buildings) || manifest.counts.buildings < 1
      || (manifest.stale !== undefined && typeof manifest.stale !== 'boolean')
      || !Number.isSafeInteger(manifest.decodedBytes) || manifest.decodedBytes < 1 || manifest.decodedBytes > 100_000_000
      || file !== 'permits-' + sha256.slice(0, 16) + '.tsv.gz') throw new Error('Invalid permit manifest');
}

export async function permitCatalog(refresh = false) {
  const offline = globalThis.navigator?.onLine === false;
  if (cached && (offline || (!refresh && !cached.latest.stale))) return { ...cached, offline };
  try {
    const catalog = await readPublicAsset(permitProvenance, async meta => {
      const { archives = [], ...latest }: Manifest & { archives?: Manifest[] } = await meta.json();
      if (!Array.isArray(archives)) throw new Error('Invalid permit archive list');
      const revisions = new Set<string>();
      for (const release of [latest, ...archives]) {
        validateRelease(release);
        if (revisions.has(release.version) || release.date > latest.date) throw new Error('Ambiguous permit release');
        revisions.add(release.version);
      }
      return { latest, archives };
    }, { ...options, cache: 'no-cache' });
    if (!offline) cached = catalog;
    return { ...catalog, offline };
  } catch (error) {
    if (cached && error instanceof TypeError) return { ...cached, offline: true };
    throw error;
  }
}

export function permitAsset(manifest: Manifest) {
  validateRelease(manifest);
  return base + manifest.file;
}

async function load(manifest: Manifest) {
  const { version, date, window } = manifest;
  return readPublicAsset(permitAsset(manifest), async response => {
    const data = await decodePermitSnapshot(response, manifest);
    const index = indexPermits(data, { version, date, window }, manifest.schema);
    if (index.buildings.size !== manifest.counts.buildings) throw new Error('Incomplete permit history');
    return index;
  }, options);
}

// Keep at most the current and one retained citywide file in the worker.
const loaded = new Map<string, Promise<Index>>();
export function loadPermitIndex(manifest: Manifest) {
  const id = [manifest.schema, manifest.version, manifest.sha256, manifest.decodedSha256, manifest.decodedBytes, manifest.counts.buildings,
    manifest.date, manifest.window.from, manifest.window.through].join('/');
  const existing = loaded.get(id);
  if (existing) return existing;
  const loading = load(manifest).catch(error => {
    if (loaded.get(id) === loading) loaded.delete(id);
    throw error;
  });
  if (loaded.size >= 2) loaded.delete(loaded.keys().next().value!);
  loaded.set(id, loading);
  return loading;
}

export async function searchPermitHistory(request: PermitRequest): Promise<PermitHistory> {
  const { latest } = await permitCatalog();
  if (latest.stale) {
    const { version, date, window } = latest;
    return { kind: 'permits', state: 'stale', coverage: { version, date, window } };
  }
  return lookupPermitHistory(await loadPermitIndex(latest), request);
}

export function permitsByBin(index: Index, bin: string) {
  return index.buildings.has(bin) ? readBuilding(index, bin) : undefined;
}

export async function permitLabels(bins: string[]) {
  const labels = new Map<string, string>();
  if (!bins.length) return labels;
  const { latest } = await permitCatalog();
  if (latest.stale) return labels;
  const index = await loadPermitIndex(latest);
  for (const bin of bins) {
    const building = index.buildings.get(bin);
    const label = building && buildingPlace(bin, building).address;
    if (label) labels.set(bin, label.replace(/^[^,]+/, street => street.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())));
  }
  return labels;
}
