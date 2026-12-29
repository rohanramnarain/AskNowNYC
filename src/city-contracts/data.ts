import { isNoticeId } from '../public-hearings/query';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { archivedContractNotices } from './archived-notices';
import { contractKeys, contractSearch, contractWords, type ContractBorough } from './query';
import asset from './asset.json';

export const contractsPath = '/city-contracts/' + asset.file;

export type ContractNotice = {
  id: string; pin?: string; title: string; agency: string; category?: string; method?: string;
  published: string; due?: string; opening?: string; boroughs?: ContractBorough[]; citywide?: true;
  passportId?: string; noticeLabel?: 'extension' | 'correction' | 'cancelled';
  supersededBy?: string; revises?: string; laterRound?: { id: string; due: string }; responseOnly?: true;
};
export type ContractCatalog = { schema: 1; updatedAt: string; recentFrom: string; through: string; notices: ContractNotice[] };
export type ContractResult = { kind: 'city-contracts'; date: string; from: string; localTime: string;
  selected?: ContractNotice; related?: ContractNotice; matches: ContractNotice[]; total: number; message?: string };

const nycTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const loadContracts = retryableSnapshot(async () => {
  const catalog: ContractCatalog = await readSnapshotJSON(contractsPath, asset.decodedSha256);
  if (catalog.schema !== 1 || catalog.through !== asset.date || !Array.isArray(catalog.notices)
    || catalog.notices.length !== asset.count || new Set(catalog.notices.map(row => row.id)).size !== asset.count
    || catalog.notices.some(notice => !isNoticeId(notice.id))) throw new Error('Incomplete City Record catalog');
  return catalog;
});

export function passportContractUrl(id: string | undefined) {
  if (id && /^\d{1,12}$/.test(id)) return `https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/${id}`;
}

const wordMatches = (word: string, term: string) => word === term || word === term + 's' || term === word + 's';

export function lookupContracts(catalog: ContractCatalog, question: string, noticeId?: string, now = new Date()): ContractResult {
  const localTime = nycTime.format(now).replace(' ', 'T');
  const base = { kind: 'city-contracts' as const, date: catalog.through, from: catalog.recentFrom, localTime, matches: [], total: 0 };
  function open(selected: ContractNotice | undefined) {
    const related = selected && catalog.notices.find(row => row.id === (selected.supersededBy ?? selected.revises));
    return { ...base, selected, related, message: selected ? undefined : 'This exact City Record notice is unavailable in this snapshot.' };
  }
  const exactNotices = [...catalog.notices, ...archivedContractNotices];
  if (noticeId !== undefined) return open(exactNotices.find(row => row.id === noticeId));

  const filters = contractSearch(question);
  const keys = contractKeys(question, true);
  const optionCount = 8;
  if (keys.length) {
    const exact = exactNotices.filter(row => keys.includes(row.id));
    if (keys.length === 1 && exact.length === 1) return open(exact[0]);
    const matches = exactNotices.filter(row => keys.includes(row.id) || row.pin && keys.includes(row.pin.toUpperCase()));
    if (matches.length === 1 && keys.length === 1) return open(matches[0]);
    if (matches.length) {
      const relevant = matches.filter(row => filters.change === 'cancelled' ? row.noticeLabel === 'cancelled'
        : filters.change === 'revision' && (row.noticeLabel === 'extension' || row.noticeLabel === 'correction'));
      if (relevant.length === 1 && keys.length === 1) return open(relevant[0]);
      // A confirmed revision is the answer for a PIN lookup. Exact notice links still open the old record.
      const newer = matches.length === 2 && matches.find(row => row.revises && matches.some(other => other.id === row.revises));
      if (newer && keys.length === 1) return open(newer);
      return { ...base, matches: matches.slice(0, optionCount), total: matches.length, message: 'Choose a matching City Record notice.' };
    }
    return { ...base, message: 'I couldn’t find that bid or notice number in the City Record snapshot.' };
  }

  const upcoming = (row: ContractNotice) => Boolean(row.due && row.due >= localTime && !row.supersededBy
    && !row.responseOnly && !row.laterRound && row.noticeLabel !== 'cancelled');
  const matches = catalog.notices.filter(row => {
    if (filters.change === 'cancelled') {
      if (row.noticeLabel !== 'cancelled') return false;
    } else if (row.noticeLabel === 'cancelled' || row.supersededBy) return false;
    if (filters.change === 'revision' && row.noticeLabel !== 'extension' && row.noticeLabel !== 'correction' && !row.laterRound) return false;
    if (filters.upcoming && !upcoming(row)) return false;
    if (filters.boroughs.length && !filters.boroughs.some(borough => row.boroughs?.includes(borough))) return false;
    const words = contractWords([row.title, row.agency, row.category, row.method].join(' '));
    return filters.terms.every(term => words.some(word => wordMatches(word, term)));
  }).sort((a, b) => Number(upcoming(b)) - Number(upcoming(a))
    || (upcoming(a) && upcoming(b) ? (a.due ?? '').localeCompare(b.due ?? '') : b.published.localeCompare(a.published))
    || a.id.localeCompare(b.id));
  if (matches.length === 1) return open(matches[0]);
  return { ...base, matches: matches.slice(0, optionCount), total: matches.length,
    message: matches.length ? 'Choose a notice to see its deadline and official sources.'
      : 'I couldn’t find a matching notice in this snapshot. Try a bid number, an agency, or a broader topic.' };
}

export async function searchCityContracts(question: string, noticeId?: string) {
  return lookupContracts(await loadContracts(), question, noticeId);
}
