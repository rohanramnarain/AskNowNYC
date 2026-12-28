import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import asset from './asset.json';

export const snapshotPath = '/accountability/' + asset.file;
export const changes = {
  'waive-report': 'Waive the reporting requirement',
  'waive-advisory-body': 'Waive the advisory committee requirement',
  'quarterly-to-annual': 'Quarterly → once a year',
  '2-years-to-5': 'Every 2 years → every 5 years',
  'annual-to-2-years': 'Once a year → every 2 years',
  'Jan-1-to-Feb-1': 'January 1 → February 1',
};
export type Proposal = { id: string; item: string; topic: string; page: number; change: keyof typeof changes; printed: string; possible?: string };
export type Appearance = {
  id: string; date: string; title: string; agency: string; citation: string; indexNote: string;
  proposal: string; refs: [string, string][]; timestamp: string;
};
type Decision = {
  date: string; resolution: string; url: string; tally: string;
  items: Record<string, 'approve' | 'disapprove' | 'partial-approve'>;
};
export type Snapshot = {
  schema: 1; date: string; revision: string; agendaDate: string; agendaURL: string; proposals: Proposal[];
  records: Appearance[]; documents: Record<string, string>; council: Record<string, Decision>;
  reversal: { record: string; waive: number; retain: number; councilYes: number; councilNo: number; rollCall: string; law: string };
  commentary: string;
};
export const annualId = '2026-12-18-3a.viii';

const loadSnapshot = retryableSnapshot(async (): Promise<Snapshot> => {
  const data: Snapshot = await readSnapshotJSON(snapshotPath);
  if (data.schema !== 1 || !data.proposals?.length || !data.records?.length
    || data.proposals.some(p => !Object.hasOwn(changes, p.change))
    || data.records.some(r => !r.refs.every(([doc]) => data.documents[doc]))
    || !data.reversal || data.council?.['2021-12-10']?.items[data.reversal.record] !== 'disapprove') {
    throw new Error('Incomplete RABRC snapshot');
  }
  return data;
});

export function decisionFor(snapshot: Snapshot, row: Appearance) {
  const decision = snapshot.council[row.date];
  return decision?.items[row.id] ? { ...decision, outcome: decision.items[row.id] } : undefined;
}

export function groupFor({ change }: Proposal) {
  if (change === 'waive-report') return 'Report waivers';
  if (change === 'waive-advisory-body') return 'Advisory committee';
  if (change === 'Jan-1-to-Feb-1') return 'Deadline changes';
  return 'Less frequent reports';
}

const noise = new Set(('a an the what did does has have had to and or of in for from about through with by on at there these that which where when why how many can i you me us it ' +
  'is are was were been make made would will do get city new york nyc s rabrc government accountability tracker review commission reports report reporting requirement requirements ' +
  'vote voted votes voting propose proposed proposal proposals proposing dropping dropped drop stop stopped try trying end ending waive waived waivers waiver ' +
  'change changes changed modify modifications publishing publish less often frequently frequent frequency deadlines deadline ' +
  'didn council reject rejected rejection disapprove disapproved approve approved reverse reversal reversed overturn overturned reinstate reinstated keep eliminate eliminated ' +
  'find show tell search look up list all please records record happened meeting agenda final outcome outcomes challenged consider considered under item items result results ' +
  'annual yearly quarterly advisory boards board committee committees bodies body').split(' '));
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
function matchesCitation(printed: string, ref: string, charter: boolean) {
  if (charter !== /charter/i.test(printed)) return false;
  const normalized = printed.toLowerCase().replace(/\s+/g, '');
  return [...normalized.matchAll(/\d+(?:-\d+)?(?:\.\d+)?(?:\([a-z0-9]+\))*/g)]
    .some(([section]) => section === ref || section.startsWith(ref + '('));
}
const named = (text: string) => text.toLowerCase()
  .replace(/report and advisory board review commission/g, 'rabrc')
  .replace(/police department/g, 'nypd').replace(/department of sanitation/g, 'dsny')
  .replace(/department of transportation/g, 'dot').replace(/department of environmental protection/g, 'dep')
  .replace(/department of buildings/g, 'dob').replace(/department of education/g, 'doe')
  .replace(/(?:new york city |nyc )?fire department/g, 'fdny')
  .replace(/911 (?:response[- ]times?|operational time analysis)/g, '911')
  .replace(/(?:new or updated )?(?:311 )?(?:service )?requests? and complaint types?/g, 'complaint types')
  .replace(/(?:changes? to |new or updated )?311 (?:service )?(?:request|complaint) types?/g, '311');

function filters(input: string) {
  const quoted = /^RABRC records for “(.+)”(?: on (\d{4}-\d{2}-\d{2}))?$/i.exec(input.trim());
  if (quoted) return { exact: quoted[1], terms: [] as string[], date: quoted[2] ?? '', ref: '', charter: false };
  let text = named(input);
  const section = /(?:\b(?:charter|administrative code|admin\.? code|section)\s*§?\s*|§\s*|\b(?=\d{1,2}-\d{3}))(\d+(?:-\d+)?(?:\.\d+)?(?:\([a-z0-9]+\))*)/.exec(text);
  if (section) text = text.replace(section[0], ' ');
  const iso = /\b(20\d\d-\d\d-\d\d)\b/.exec(text);
  const written = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(20\d\d)\b/.exec(text);
  const year = /\b20\d\d\b/.exec(text);
  const date = iso?.[1] ?? (written ? [written[3], String(months.indexOf(written[1].slice(0, 3)) + 1).padStart(2, '0'),
    ...(written[2] ? [written[2].padStart(2, '0')] : [])].join('-') : year?.[0] ?? '');
  if (date) text = text.replace((iso ?? written ?? year)![0], ' ');
  const terms = words(text).filter(t => !noise.has(t));
  return { terms, date, ref: section?.[1] ?? '', charter: section?.[0].startsWith('charter') ?? false };
}

export function lookupAccountability(data: Snapshot, question: string, completing = false) {
  const { terms, date, ref, charter, exact } = filters(question);
  function match(title: string, printed: string, extra: string) {
    if (exact) return title === exact;
    if (ref && !matchesCitation(printed, ref, charter)) return false;
    const tokens = words(title + ' ' + extra + ' ' + named(title + ' ' + extra));
    return terms.every((term, i) => tokens.some(token => token === term || token + 's' === term || term + 's' === token
      || (completing && i === terms.length - 1 && token.startsWith(term))));
  }
  const advisory = !exact && /\badvisory (?:board(?! review)|committee|council|bod)/i.test(question);
  const less = !exact && /\b(?:less (?:often|frequent\w*)|frequency)\b/i.test(question);
  const deadline = !exact && /\bdeadlines?\b/i.test(question);
  const waiver = !exact && /\b(?:waiv\w*|dropp?\w*|eliminat\w*|stop (?:reporting|publishing))\b/i.test(question);
  const reports = !exact && /\b(?:reports?|stop reporting)\b/i.test(named(question)) && !advisory;
  const actionOnly = !terms.length && !ref && !exact && !advisory;
  const council = /\bcouncil\b/i.test(question);
  const rejected = !exact && /\b(?:reject\w*|disapprov\w*|revers\w*|overturn\w*|reinstat\w*)\b/i.test(question);
  const approval = !exact && council && /\bapprov\w*\b/i.test(question);
  const decisionList = actionOnly && (rejected || approval);
  const agenda = data.proposals.filter(p => {
    // Don't list unrelated proposals as confirmed Council decisions. Keep a
    // specifically requested agenda/date visible with its uncertainty notice.
    if (decisionList && !date) return false;
    if (!data.agendaDate.startsWith(date) || !match(p.topic, p.printed, p.item)) return false;
    const group = groupFor(p);
    if (advisory) return group === 'Advisory committee';
    if (reports && group === 'Advisory committee') return false;
    if (less || deadline || waiver) return less && group === 'Less frequent reports'
      || deadline && group === 'Deadline changes' || waiver && p.change.startsWith('waive');
    return true;
  });
  const records = data.records.filter(row => {
    const action = decisionFor(data, row);
    if (!row.date.startsWith(date) && !action?.date.startsWith(date)) return false;
    if (advisory && !/advisory/i.test(row.indexNote + ' ' + row.title)) return false;
    if (reports && /advisory/i.test(row.indexNote)) return false;
    if (waiver && row.proposal !== 'waive' && action?.outcome !== 'partial-approve') return false;
    if (decisionList && (!action || (action.outcome === 'disapprove') !== rejected)) return false;
    if (!actionOnly && (rejected || approval) && !action) return false;
    if (less || deadline) return false;
    return match(row.title, row.citation, row.agency);
  }).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  return { kind: 'accountability' as const, data, agenda, records };
}
export type TrackerResult = ReturnType<typeof lookupAccountability> & { sharedId?: string };

export function agendaId(data: Snapshot) {
  return data.agendaDate + '-agenda';
}

// No title searches, date guessing or fallback to a different meeting on replay.
export function lookupRecord(data: Snapshot, id: string): TrackerResult {
  const agenda = data.proposals.filter(item => item.id === id);
  const records = data.records.filter(row => row.id === id);
  const wholeAgenda = id === agendaId(data);
  const unique = agenda.length + records.length === 1;
  return { kind: 'accountability', data, sharedId: id,
    agenda: wholeAgenda ? data.proposals : unique ? agenda : [],
    records: unique && !wholeAgenda ? records : [] };
}

export async function searchAccountability(question: string, recordId?: string) {
  const data = await loadSnapshot();
  return recordId === undefined ? lookupAccountability(data, question) : lookupRecord(data, recordId);
}

export function recordSuggestions(data: Snapshot, value: string) {
  const result = lookupAccountability(data, value, true);
  const choices = [...result.agenda.map(p => ({ title: p.topic, date: data.agendaDate })),
    ...result.records.map(r => ({ title: r.title, date: r.date }))];
  // Explicitly distinguish repeated appearances, including a discussion
  // followed by a later vote on the same requirement.
  return choices.slice(0, 5).map(({ title, date }) => ({
    area: 'accountability' as const, label: title + ' · ' + date,
    question: 'RABRC records for “' + title + '” on ' + date,
  }));
}

export async function suggestRecords(value: string) {
  const { terms, ref, exact } = filters(value);
  if (exact || (!ref && !terms.some(term => term.length > 1))) return [];
  return recordSuggestions(await loadSnapshot(), value);
}
