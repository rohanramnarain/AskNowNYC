import { archivedContractNotices } from '../city-contracts/archived-notices';
import { loadContracts, type ContractNotice } from '../city-contracts/data';
import { contractWords } from '../city-contracts/query';
import { isNoticeId } from '../public-hearings/query';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import asset from './asset.json';
import { awardProjectCodes, parseAwardSearch } from './query';
import type { AwardTarget } from './record-link';

type Row = [id: string, published: string, type: 0 | 1, pin: string | null, title: string | null, agency: string,
  category: string | null, method: string | null, vendor: string | null, cents: number | null, label: 0 | 1 | null, areas: string[]];
type Relation = [previousId: string, nextId: string, relation: 'award' | 'cancellation'];
export interface AwardSnapshot { schema: 1; dataset: string; from: string; through: string; rows: Row[]; related: Relation[] }
export type AwardNotice = {
  id: string; published: string; type: 'award' | 'intent'; pin: string | null; title: string; agency: string;
  category: string | null; method: string | null; vendor: string | null; cents: number | null; label: 'correction' | 'cancelled' | null; areas: string[];
};
export type AwardResult = { kind: 'city-awards'; date: string; from: string; selected?: AwardNotice; bid?: ContractNotice;
  linkedBid?: ContractNotice; cancellation?: AwardNotice; original?: AwardNotice;
  matches: AwardNotice[]; verifiedBidAwards?: true; bids?: ContractNotice[]; total: number; message?: string };

type IndexedNotice = AwardNotice & { words: string[]; codes: string[] };
const limit = 8;
const exactKey = (notice: AwardNotice | ContractNotice, keys: string[]) => keys.includes(notice.id)
  || Boolean(notice.pin && keys.includes(notice.pin.toUpperCase()));

export function indexAwards(snapshot: AwardSnapshot) {
  const notices: IndexedNotice[] = snapshot.rows.map(([id, published, type, pin, title, agency, category, method, vendor, cents, label, areas]) => ({
    id, published, type: type === 0 ? 'award' : 'intent', pin, title: title || 'City Record notice', agency, category, method, vendor, cents,
    label: label === 0 ? 'correction' : label === 1 ? 'cancelled' : null, areas,
    words: contractWords([title, agency, category, method, vendor].join(' ')), codes: awardProjectCodes(title ?? ''),
  }));
  const bidAwards = new Map<string, string[]>();
  const awardBids = new Map<string, string>();
  const cancellations = new Map<string, string>();
  const originals = new Map<string, string>();
  for (const [previousId, nextId, relation] of snapshot.related) {
    if (relation === 'award') {
      bidAwards.set(previousId, [...(bidAwards.get(previousId) ?? []), nextId]);
      awardBids.set(nextId, previousId);
    } else {
      cancellations.set(previousId, nextId);
      originals.set(nextId, previousId);
    }
  }
  return { notices, byId: new Map(notices.map(row => [row.id, row])), date: snapshot.through, from: snapshot.from,
    bidAwards, awardBids, cancellations, originals };
}

type Index = ReturnType<typeof indexAwards>;
const loadAwards = retryableSnapshot(async () => {
  const snapshot = await readSnapshotJSON('/city-awards/' + asset.file, asset.decodedSha256) as AwardSnapshot;
  if (snapshot.schema !== 1 || snapshot.dataset !== 'dg92-zbpx' || snapshot.through !== asset.date || snapshot.rows.length !== asset.count
    || new Set(snapshot.rows.map(row => row[0])).size !== asset.count || snapshot.rows.some(row => !isNoticeId(row[0]))) {
    throw new Error('Incomplete City Record awards snapshot');
  }
  return indexAwards(snapshot);
});

function matchesAwards(index: Index, filters: ReturnType<typeof parseAwardSearch>, prefix = false) {
  const { keys, projectCodes, boroughs, terms, kind } = filters;
  if (keys.length) {
    const exact = index.notices.filter(notice => exactKey(notice, keys));
    if (exact.length || !prefix) return exact;
    return index.notices.filter(notice => keys.some(key => notice.id.startsWith(key) || notice.pin?.toUpperCase().startsWith(key)));
  }
  const requestedStatus = (notice: AwardNotice) => kind === 'cancelled' ? notice.label === 'cancelled'
    : kind === 'intent' ? notice.type === 'intent' : notice.type === 'award' && notice.label !== 'cancelled' && !index.cancellations.has(notice.id);
  return index.notices.filter(notice => {
    if (!requestedStatus(notice)) return false;
    if (boroughs.length && !boroughs.some(borough => notice.areas.includes(borough))) return false;
    if (projectCodes.length) return projectCodes.some(code => notice.codes.includes(code));
    return terms.every(term => notice.words.some(word => word === term || word === term + 's' || term === word + 's' || prefix && word.startsWith(term)));
  }).sort((a, b) => b.published.localeCompare(a.published) || a.id.localeCompare(b.id));
}

export function lookupAwards(index: Index, bids: ContractNotice[], question: string, target?: AwardTarget): AwardResult {
  const base = { kind: 'city-awards' as const, date: index.date, from: index.from, matches: [], total: 0 };
  const bidById = new Map(bids.map(bid => [bid.id, bid]));
  function openNotice(id: string) {
    const selected = index.byId.get(id);
    return { ...base, selected, linkedBid: bidById.get(index.awardBids.get(id) ?? ''),
      cancellation: index.byId.get(index.cancellations.get(id) ?? ''), original: index.byId.get(index.originals.get(id) ?? ''),
      message: selected ? undefined : 'This exact City Record award or intent notice is unavailable in the snapshot.' };
  }
  function openBid(id: string) {
    const bid = bidById.get(id);
    if (!bid) return { ...base, message: 'This exact City Record bid is unavailable in the snapshot.' };
    const awardIds = index.bidAwards.get(id) ?? [];
    if (awardIds.length === 1) return openNotice(awardIds[0]);
    const linked = awardIds.flatMap(awardId => index.byId.get(awardId) ?? []);
    if (linked.length) return { ...base, bid, matches: linked, verifiedBidAwards: true as const, total: linked.length,
      message: 'Published award notices linked to this bid' };

    const pin = bid.pin?.toUpperCase();
    const codes = awardProjectCodes(bid.title);
    const possible = index.notices.filter(notice => {
      const noticePin = notice.pin?.toUpperCase();
      return Boolean(pin && noticePin && (noticePin === pin || /^\d{5}[A-Z]\d{4}$/.test(pin) && noticePin.startsWith(pin)))
        || codes.some(code => notice.codes.includes(code));
    });
    return { ...base, bid, matches: possible.slice(0, limit), total: possible.length,
      message: possible.length ? 'Possible matches. Check the official notices to confirm whether they refer to this bid.' : 'No matching award notice in this snapshot.' };
  }
  if (target) return target.kind === 'bid' ? openBid(target.id) : openNotice(target.id);

  const filters = parseAwardSearch(question);
  const exactId = filters.keys.length === 1 && index.byId.get(filters.keys[0]);
  if (exactId) return openNotice(exactId.id);
  const matchingBids = bids.filter(bid => filters.keys.length ? exactKey(bid, filters.keys)
    : filters.projectCodes.some(code => awardProjectCodes(bid.title).includes(code)));
  const matches = matchesAwards(index, filters);
  if (matchingBids.length === 1 && (!matches.length || index.bidAwards.has(matchingBids[0].id))) return openBid(matchingBids[0].id);
  if (matches.length === 1) return openNotice(matches[0].id);
  if (matches.length) return { ...base, matches: matches.slice(0, limit), total: matches.length, message: 'Choose a City Record notice.' };
  if (matchingBids.length) return { ...base, bids: matchingBids.slice(0, limit), message: 'Which City Record bid should I check?' };
  return { ...base, message: 'No matching notice in this snapshot. Try a bid number, vendor, agency, or broader topic.' };
}

export async function searchCityAwards(question: string, target?: AwardTarget) {
  const [index, contracts] = await Promise.all([loadAwards(), loadContracts()]);
  return lookupAwards(index, [...contracts.notices, ...archivedContractNotices], question, target);
}

export async function suggestAwardNotices(question: string) {
  const filters = parseAwardSearch(question);
  if (!filters.keys.length && !filters.projectCodes.length && !filters.terms.length) return [];
  return matchesAwards(await loadAwards(), filters, true).slice(0, 5).map(notice => ({
    area: 'city-awards' as const,
    label: `${notice.title} · ${notice.label === 'cancelled' ? 'Cancellation' : notice.type === 'intent' ? 'Intent to award' : 'Award'}`,
    question: `Show City Record award notice ${notice.id}.`,
  }));
}
