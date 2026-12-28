import { readPublicAsset, verifyDigest } from '../search/public-cache';
import { retryableSnapshot } from '../search/snapshot-assets';
import { billReferences, billTopic, billWords, type BillReference } from './query';
import asset from './asset.json';

export const billSnapshotPath = '/council-bills/' + asset.file;
export type BillAction = [id: number, date: string | null, action: string, body: string, version: string, eventId: number | null];
export type CouncilBill = {
  id: number; file: string; name: string; committee: string; status: string; version: string;
  introduced: string | null; enacted: string | null; law: string | null; sponsors: string[]; actions: BillAction[];
};
export type BillCatalog = {
  archive: string; sync: { Matters: string }; years: [number, number]; bills: CouncilBill[];
};
const lawFormat = /^(?:19|20)\d{2}\/[1-9]\d*$/;
const fileFormat = /^int (\d{1,4})-((?:19|20)\d{2})(?:-[a-z]+)?$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const loadBillCatalog = retryableSnapshot(() => readPublicAsset(billSnapshotPath, async response => {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const decoded = bytes[0] === 31 && bytes[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes.buffer;
  await verifyDigest(decoded, asset.decodedSha256);
  const catalog: BillCatalog = JSON.parse(new TextDecoder().decode(decoded));
  if (catalog.archive !== asset.revision || catalog.sync?.Matters?.slice(0, 10) !== asset.date
    || !Array.isArray(catalog.bills) || catalog.bills.length !== asset.count
    || new Set(catalog.bills.map(bill => bill.id)).size !== asset.count) throw new Error('Incomplete bill catalog');
  return catalog;
}));

export function officialBillUrl(id: number) {
  return 'https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=' + id;
}

function matchesReference(bill: CouncilBill, ref: BillReference) {
  if (ref.kind === 'law') return bill.law === `${ref.year}/${ref.number}`;
  const file = fileFormat.exec(bill.file);
  return file !== null && Number(file[1]) === ref.number && (ref.year === undefined || Number(file[2]) === ref.year);
}

const sameWord = (word: string, term: string) => word === term || word === term + 's' || term === word + 's';

export function billMatches(catalog: BillCatalog, question: string) {
  const refs = billReferences(question, true);
  if (refs.length) {
    const bills = catalog.bills.filter(bill => refs.some(ref => matchesReference(bill, ref)));
    const agrees = bills.length === 1 && refs.every(ref => matchesReference(bills[0], ref));
    return { bills, needsChoice: refs.length > 1 && !agrees,
      needsYear: refs.some(ref => ref.year === undefined), terms: [] };
  }
  const terms = billTopic(question);
  if (!terms.length) return { bills: [], needsChoice: false, needsYear: false, terms };
  const ranked = catalog.bills.flatMap(bill => {
    const name = billWords(bill.name);
    if (!terms.every(term => name.some(word => sameWord(word, term)))) return [];
    const score = terms.some(term => bill.name.toLowerCase().startsWith(term)) ? 1 : 0;
    return [{ bill, score }];
  }).sort((a, b) => b.score - a.score || (b.bill.introduced ?? '').localeCompare(a.bill.introduced ?? '')
    || a.bill.file.localeCompare(b.bill.file));
  return { bills: ranked.map(row => row.bill), needsChoice: false, needsYear: false, terms };
}

export function billStatus(bill: CouncilBill) {
  const passed = bill.actions.find(([, date, action, body]) => date && action === 'Approved by Council' && body === 'City Council')?.[1];
  const filed = bill.actions.find(([, date, action]) => date && action === 'Filed (End of Session)')?.[1];
  const laidOver = bill.actions.find(([, date, action]) => date && action === 'Laid Over by Committee')?.[1];
  const vetoed = bill.actions.find(([, date, action]) => date && action === 'Vetoed by Mayor')?.[1];
  const enacted = bill.law && lawFormat.test(bill.law) && bill.enacted && isoDate.test(bill.enacted)
    && bill.enacted.slice(0, 4) === bill.law.slice(0, 4) && !bill.enacted.startsWith('0001-')
    ? { date: bill.enacted, law: bill.law } : undefined;
  return { passed, filed, laidOver, vetoed, enacted };
}

export type BillResult = {
  kind: 'council-bills'; date: string; selected?: CouncilBill; matches: CouncilBill[];
  remaining: number; message?: string;
};

export function lookupBills(catalog: BillCatalog, question: string, matterId?: number): BillResult {
  const base = { kind: 'council-bills' as const, date: catalog.sync.Matters.slice(0, 10), matches: [], remaining: 0 };
  if (matterId !== undefined) {
    const selected = catalog.bills.find(bill => bill.id === matterId);
    return { ...base, selected, message: selected ? undefined : 'This exact bill is unavailable in this snapshot.' };
  }
  const { bills, needsChoice, needsYear, terms } = billMatches(catalog, question);
  if (bills.length === 1 && !needsChoice) return { ...base, selected: bills[0] };
  if (bills.length) return { ...base, matches: bills.slice(0, 8), remaining: Math.max(0, bills.length - 8),
    message: needsYear ? 'Which year’s bill? Choose a file number below.' : 'Which bill would you like to open?' };
  const message = !terms.length && !billReferences(question, true).length
    ? 'Enter an NYC Council bill number and year, a Local Law number, or a topic.'
    : 'I couldn’t find a matching introduction in the 2024–2026 snapshot. Check the number and year, or open Council legislation search.';
  return { ...base, message };
}

export async function searchCouncilBills(question: string, matterId?: number) {
  return lookupBills(await loadBillCatalog(), question, matterId);
}
