import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parseAddressIndex, searchAddressIndex } from '../src/addresses/index';
import { isPermitDate, isPermitTime } from '../src/after-hours/query';
import { cityRecordDataset, cityRecordNotice, isNoticeId, type HearingBorough } from '../src/public-hearings/query';
import type { HearingNotice, HearingSession, HearingsSnapshot, HearingVenue } from '../src/public-hearings/data';

const snapshotDate = '2026-12-18';
const firstDate = '2026-06-18';
const lastDate = '2027-01-17';
const addressAsset = 'nyc-oti-20260707-28b969f3a848.tsv.gz';
const sourceQuery = new URL('https://data.cityofnewyork.us/resource/dg92-zbpx.json');
sourceQuery.search = new URLSearchParams({
  $where: `section_name='Public Hearings and Meetings' AND ((start_date >= '${firstDate}T00:00:00' AND start_date < '2026-12-19T00:00:00') OR (event_date >= '${firstDate}T00:00:00' AND event_date < '2027-01-18T00:00:00'))`,
  $order: 'request_id', $limit: '5000',
}).toString();
const auditedHash = 'd4b6192b7b5dfb1f7e689caaec3d9aa75c0643e805614ac02fde1f09d65810b7';
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

type ExportRow = {
  request_id: string; short_title: string; agency_name: string; start_date: string; end_date: string;
  type_of_notice_description: string; event_date?: string; street_address_1?: string; city?: string; zip_code?: string;
  additional_description_1?: string; additional_description_2?: string; additional_description_3?: string;
};

// The audit confirmed these changes by reading the linked notices. A cancelled subject can have a later hearing.
const replacements: Record<string, string> = {
  '20260723022': '20260813031', '20260827020': '20260916024', '20260605045': '20260623048',
};
const cancelled = new Set(['20260722029', '20260813031']);
const corrected = new Set(['20260623048', '20260916024', '20261202038']);
const dateConflicts = new Set(['20261104028', '20261211016']);
const hearingsInMeetingNotices = new Set(['20261202038']);
const reviewedFormats: Record<string, NonNullable<HearingSession['format']>> = {
  '20261008024': 'remote', '20261104007': 'remote', '20261106003': 'remote', '20261117024': 'remote',
  '20261119036': 'in-person', '20261124038': 'hybrid', '20261202038': 'hybrid',
  '20261204020': 'hybrid', '20261204027': 'in-person',
};
const affectedBoroughs: Record<string, HearingBorough[]> = {
  '20261104007': ['Brooklyn'], '20261106003': ['Brooklyn'], '20261117024': ['Manhattan', 'Queens'],
};
const cancelledSessions: Record<string, HearingSession> = {
  // The cancellation repeats the original date and explicitly cancels that remote hearing.
  '20260813031': { at: '2026-09-09T10:00', format: 'remote' },
};

// Official notice addresses for body-only venues and ZIP or building aliases.
type ReviewedVenue = readonly [publishedAddress: string, addressPointQuery: string];
const reviewedVenues: Record<string, ReviewedVenue> = {
  '20260623048': ['163 East 67th Street, Manhattan, NY 10021', '163 E 67 St, Manhattan'],
  '20260916024': ['9 West 124th Street, Manhattan', '9 W 124 St, Manhattan'],
  '20261119036': ['120-55 Queens Boulevard, Kew Gardens, NY 11424', '120-55 Queens Blvd, Queens'],
  '20261124038': ['209 Joralemon Street, Brooklyn, NY 11201', '209 Joralemon St, Brooklyn 11201'],
  '20261202038': ['1097 Bergen Avenue, Brooklyn, NY 11234', '1097 Bergen Ave, Brooklyn 11234'],
  '20261204020': ['3 Washington Square Village, Manhattan, NY 10012', '3 Washington Square Vlg, Manhattan 10012'],
  '20261204027': ['2038 Davidson Avenue, Bronx, NY 10453', '2038 Davidson Ave, Bronx 10453'],
  '20261209008': ['234 East 149th Street, Bronx, NY 10454', '234 E 149 St, Bronx'],
};
const multiSessionId = '20260617003';
const multiSessions: ReadonlyArray<readonly [date: string, ...ReviewedVenue]> = [
  ['2026-06-30', '1650 Bedford Avenue, Brooklyn, NY 11225', '1650 Bedford Ave, Brooklyn 11225'],
  ['2026-07-01', '250 Bedford Park Boulevard West, Bronx, NY 10468', '250 Bedford Park Blvd W, Bronx 10468'],
  ['2026-07-06', 'Snug Harbor Great Hall, 1000 Richmond Terrace, Staten Island, NY 10301', '1000R Richmond Ter, Staten Island'],
  ['2026-07-08', '490 Riverside Drive, Manhattan, NY 10027', '490 Riverside Dr, Manhattan 10027'],
  ['2026-07-13', '120-55 Queens Boulevard, Kew Gardens, NY 11424', '120-55 Queens Blvd, Queens'],
];

const [input, extra] = process.argv.slice(2);
if (extra) throw new Error('Pass one optional local JSON export file.');
const raw = input ? await readFile(input) : await fetch(sourceQuery).then(async response => {
  if (!response.ok) throw new Error(`City Record export failed (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
});
if (hash(raw) !== auditedHash) throw new Error('The City Record export changed. Review the new notices, revisions, and venue overrides before producing a new snapshot.');

const addressIndex = parseAddressIndex(gunzipSync(await readFile(`public/addresses/${addressAsset}`)).toString('utf8'));
function reviewedVenue([address, query]: ReviewedVenue): HearingVenue {
  const [match, other] = searchAddressIndex(addressIndex, query, true);
  if (!match || other) throw new Error(`Could not match reviewed venue: ${query}`);
  return { address, borough: match.borough as HearingBorough, point: match.point };
}

function venueFromExport(row: ExportRow, body: string): HearingVenue | undefined {
  if (!row.street_address_1 || !row.zip_code || !/^\d/.test(row.street_address_1)) return;
  // When the notice gives remote participation but no clear in-person instruction, keep it off the map.
  if (/\b(?:zoom|webex|teleconference|remote(?:ly)?|virtual(?:ly)?|conference call)\b/i.test(body)
    && !/\b(?:in person|in-person|both remotely and in person)\b/i.test(body)) return;
  const street = row.street_address_1.split(',')[0];
  const [match, other] = searchAddressIndex(addressIndex, `${street} ${row.zip_code}`, true);
  if (match && !other) return { address: [street, row.city, row.zip_code].filter(Boolean).join(', '),
    borough: match.borough as HearingBorough, point: match.point };
}

function sessionFor(row: ExportRow, status: HearingNotice['status']): HearingSession[] {
  const id = row.request_id;
  if (cancelledSessions[id]) return [cancelledSessions[id]];
  if (id === multiSessionId) {
    return multiSessions.map(([date, ...venue]) => ({
      at: `${date}T17:00`, end: `${date}T20:00`, format: 'hybrid', venue: reviewedVenue(venue),
    }));
  }
  const at = row.event_date?.slice(0, 16);
  if (!at || !isPermitDate(at.slice(0, 10)) || !isPermitTime(at.slice(11))
    || at < firstDate || at.slice(0, 10) > lastDate || status === 'date-conflict' || status === 'superseded') return [];
  const body = [row.additional_description_1, row.additional_description_2, row.additional_description_3]
    .filter(Boolean).join(' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ');
  const format = reviewedFormats[id] ?? (/\b(?:hearing|meeting) will be held (?:remotely|virtually|via (?:conference call|teleconference|zoom))\b/i.test(body)
    && !/\bin[ -]person\b/i.test(body) ? 'remote' : undefined);
  const venue = format === 'remote' || status === 'cancelled' ? undefined
    : reviewedVenues[id] ? reviewedVenue(reviewedVenues[id]) : venueFromExport(row, body);
  return [{ at, format, venue }];
}

const rows: ExportRow[] = JSON.parse(raw.toString('utf8'));
if (!Array.isArray(rows) || rows.length !== 285 || new Set(rows.map(row => row.request_id)).size !== rows.length
  || rows.some(row => !isNoticeId(row.request_id))) throw new Error('Unexpected City Record source rows.');
const notices = rows.filter(row => row.type_of_notice_description === 'Public Hearings' || hearingsInMeetingNotices.has(row.request_id))
  .map((row): HearingNotice => {
    const id = row.request_id;
    const status = replacements[id] ? 'superseded' : cancelled.has(id) ? 'cancelled'
      : corrected.has(id) ? 'corrected' : dateConflicts.has(id) ? 'date-conflict' : undefined;
    return { id, title: row.short_title.trim(), agency: row.agency_name,
      published: [row.start_date.slice(0, 10), row.end_date.slice(0, 10)], sessions: sessionFor(row, status),
      status, replacementId: replacements[id], boroughs: affectedBoroughs[id] };
  });
const byId = new Map(notices.map(notice => [notice.id, notice]));
const brooklyn = byId.get('20261124038')?.sessions[0];
if (brooklyn?.at !== '2026-12-09T18:00' || brooklyn.venue?.borough !== 'Brooklyn'
  || byId.get(multiSessionId)?.sessions.length !== 5
  || !notices.every(notice => !notice.replacementId || byId.has(notice.replacementId))) {
  throw new Error('City Record audit fixtures did not survive ingestion.');
}
const snapshot: HearingsSnapshot = { schema: 1, snapshotDate, firstDate, lastDate, notices };
const json = Buffer.from(JSON.stringify(snapshot));
const asset = gzipSync(json, { level: 9 });
const provenance = {
  schema: 1, snapshotDate, firstDate, lastDate, timeZone: 'America/New_York',
  publisher: 'NYC Department of Citywide Administrative Services (DCAS)', dataset: cityRecordDataset,
  metadata: 'https://data.cityofnewyork.us/api/views/dg92-zbpx.json', publicExport: sourceQuery.href,
  sourceDesignation: 'Public Domain', terms: 'https://cityofnewyork.github.io/opendatatsm/publicpolicies.html',
  sourceSha256: auditedHash, sourceBytes: raw.byteLength, sourceRows: rows.length, addressAsset,
  notices: notices.length, sessions: notices.reduce((count, notice) => count + notice.sessions.length, 0),
  mappedSessions: notices.reduce((count, notice) => count + notice.sessions.filter(session => session.venue?.point).length, 0),
  jsonBytes: json.byteLength, gzipBytes: asset.byteLength, assetSha256: hash(asset),
  reviewedNoticeUrls: [...new Set([
    ...Object.keys(reviewedVenues), ...Object.keys(affectedBoroughs), ...Object.keys(replacements),
    ...Object.values(replacements), ...cancelled, ...corrected, ...dateConflicts, multiSessionId,
  ])].sort().map(cityRecordNotice),
  transformations: [
    'Select the Public Hearings and Meetings section and retain Public Hearings plus a reviewed Meeting notice that includes a public hearing.',
    'Keep official notice IDs, titles, agencies, publication dates, and local event times. Record confirmed corrections and cancellations.',
    'Split reviewed multi-session notices. Resolve venue points through the local NYC AddressPoint index. Omit ambiguous, remote, cancelled, and date-conflict pins.',
    'Omit notice bodies, access details, contacts, and attachments. The printed City Record is the official publication.',
  ],
};
await mkdir('public/public-hearings', { recursive: true });
await writeFile('src/public-hearings/city-record-snapshot.json.gz', asset);
await writeFile('public/public-hearings/PROVENANCE.json', `${JSON.stringify(provenance, null, 2)}\n`);
console.log(`${provenance.notices} notices, ${provenance.sessions} dated sessions, ${provenance.mappedSessions} mapped sessions. ${asset.byteLength} bytes gzip.`);
