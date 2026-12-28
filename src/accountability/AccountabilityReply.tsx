import { ArrowLeft, Landmark } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { agendaId, annualId, changes, groupFor, type Appearance, type Proposal, type Snapshot, type TrackerResult } from './data';
import { AgendaHistory, ArchiveHistory, ArchivePreview, displayDate, ProposalReference, Source } from './DecisionHistory';
import { trackerProvenance, trackerSource } from './query';
import { recordHash } from './record-link';
import './accountability.css';

type Entry = Appearance | Proposal;
type Pick = (entry: Entry, trigger: HTMLButtonElement) => void;

function OpenHistory({ entry, pick }: { entry: Entry; pick: Pick }) {
  const name = 'topic' in entry ? entry.topic : entry.title + ' · ' + displayDate(entry.date);
  return <button className="tracker-open" type="button" onClick={e => pick(entry, e.currentTarget)}
    aria-label={'History and share · ' + name}>History &amp; share</button>;
}

function ProposalHistory({ data, item }: { data: Snapshot; item: Proposal }) {
  const annual = item.id === annualId;
  return <>
    <div className="answer-card">
      <p className="tracker-meta">{displayDate(data.agendaDate)} · Item {item.item}</p>
      <p className="tracker-headline" role="status">{annual
        ? 'The commission proposed waiving the annual report on new or updated 311 request and complaint types.'
        : item.topic}</p>
      {annual && <p>This concerns the types of requests people can make, separate from 311 request counts.</p>}
      <ProposalReference item={item} />
      <p><strong>Final outcome unverified.</strong> The City agenda lists a proposal. It doesn’t confirm a vote or the end of a service.</p>
    </div>
    <AgendaHistory data={data} item={item} />
  </>;
}

function coversAgenda(agenda: Proposal[], data: Snapshot) {
  // The standard question covers every report waiver and frequency reduction.
  // A narrower subject or citation search must choose an item before sharing.
  const required = data.proposals.filter(p => ['Report waivers', 'Less frequent reports'].includes(groupFor(p)));
  return required.length > 0 && required.every(p => agenda.includes(p));
}

function Agenda({ result, pick }: { result: TrackerResult; pick: Pick }) {
  const { data, agenda } = result;
  const waivers = agenda.filter(p => groupFor(p) === 'Report waivers').length;
  const reductions = agenda.filter(p => groupFor(p) === 'Less frequent reports').length;
  const broad = coversAgenda(agenda, data);
  const [all, setAll] = useState(false);
  const rows = all ? data.proposals : agenda;
  const groups = [...new Set(rows.map(groupFor))];
  return <>
    <div className="answer-card">
      <p className="tracker-meta">{displayDate(data.agendaDate)} · Proposed changes</p>
      <p className="tracker-headline" role="status">{broad
        ? 'The commission proposed dropping ' + waivers + ' reporting requirements and publishing ' + reductions + ' reports less often.'
        : agenda.length + ' matching proposals'}</p>
      {broad && <p>The 22 agenda items also include one advisory committee waiver and three deadline changes.</p>}
      <p><strong>Final outcome unverified.</strong> The City agenda lists proposals. It doesn’t confirm a vote or the end of any service.</p>
      <Source href={data.agendaURL + '#page=' + agenda[0].page}>City agenda · December 18</Source>
      {broad && <> · <Source href={data.agendaURL + '#page=2'}>Page 2</Source></>}
    </div>
    <p>{broad ? 'Choose an item to see its history or share it separately.' : 'Which proposal do you mean? Choose an item to see its history.'}</p>
    {agenda.length < data.proposals.length && <button type="button" className="text-button" aria-pressed={all}
      onClick={() => setAll(!all)}>{all ? 'Back to matching proposals' : 'Show all 22 agenda items'}</button>}
    <div className="tracker-groups" key={String(all)}>
      {groups.map(group => {
        const items = rows.filter(p => groupFor(p) === group);
        return <details key={group} open={rows.length <= 6}>
          <summary>{group} <span>{items.length}</span></summary>
          <ul>{items.map(item => <li key={item.id}>
            <div><strong>{item.topic}</strong><p>{changes[item.change]}</p><ProposalReference item={item} /></div>
            <div className="tracker-row-actions">
              <Source href={data.agendaURL + '#page=' + item.page}>Item {item.item} · p. {item.page}</Source>
              <OpenHistory entry={item} pick={pick} />
            </div>
          </li>)}</ul>
        </details>;
      })}
    </div>
    <AgendaHistory data={data} />
  </>;
}

function Archive({ data, records, pick, reversal }: {
  data: Snapshot; records: Appearance[]; pick: Pick; reversal: boolean;
}) {
  const [limit, setLimit] = useState(8);
  const [filter, setFilter] = useState('');
  const matches = records.filter(r => [r.title, r.date, r.agency, r.citation].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  return <div className="tracker-history">
    {reversal ? <h3>Meeting records</h3> :
      <p className="tracker-headline" role="status">{records.length > 1 ? 'Which record do you want to check?' : 'One matching record'}</p>}
    {records.length > 8 && <label>Filter by title, date, citation or agency
      <input type="search" value={filter} onChange={e => { setFilter(e.target.value); setLimit(8); }} /></label>}
    {!reversal && <p className="tracker-meta" aria-live="polite">{matches.length} historical {matches.length === 1 ? 'entry' : 'entries'} · A report can appear at several meetings.</p>}
    <div className="tracker-groups">{matches.slice(0, limit).map(row => <details key={row.id}>
      <summary>{row.title} <small>{displayDate(row.date)}{row.agency && ' · ' + row.agency}</small></summary>
      <div className="tracker-detail">
        <ArchivePreview data={data} row={row} />
        <OpenHistory entry={row} pick={pick} />
      </div>
    </details>)}</div>
    {matches.length > limit && <button type="button" className="text-button" onClick={() => setLimit(limit + 8)}>More meeting records</button>}
  </div>;
}

function Records({ result, onEdit, onNewQuestion }: { result: TrackerResult; onEdit: () => void; onNewQuestion: () => void }) {
  const { data, records, agenda } = result;
  const [picked, setPicked] = useState<Entry>();
  const back = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pick: Pick = (entry, trigger) => {
    opener.current = trigger;
    setPicked(entry);
  };
  useLayoutEffect(() => {
    const target = picked ? back.current : opener.current;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: picked ? 'start' : 'nearest' });
    }
  }, [picked]);

  const reversal = !agenda.length && records.every(row => row.title === '911 Operational Time Analysis Report')
    && records.find(row => row.id === data.reversal.record);
  const single = !agenda.length && records.length === 1 ? records[0]
    : !records.length && agenda.length === 1 ? agenda[0] : undefined;
  const selected = picked ?? single;
  const agendaOnly = !records.length && coversAgenda(agenda, data);
  const shareId = selected?.id ?? (reversal ? reversal.id : agendaOnly ? agendaId(data) : undefined);
  const hash = shareId && recordHash(shareId);
  return <>
    {selected && <div className="tracker-selected" data-record-id={selected.id}>
      {picked && <button ref={back} type="button" className="tracker-back" onClick={() => setPicked(undefined)}>
        <ArrowLeft size={17} aria-hidden="true" />Back to results</button>}
      {'topic' in selected ? <ProposalHistory data={data} item={selected} /> : <ArchiveHistory data={data} row={selected} />}
    </div>}
    {!single && <div hidden={Boolean(picked)}>
      {reversal && <ArchiveHistory data={data} row={reversal} />}
      {agenda.length > 0 && <Agenda result={result} pick={pick} />}
      {records.length > 0 && <Archive data={data} records={records} pick={pick} reversal={Boolean(reversal)} />}
      {!agenda.length && !records.length && <div className="answer-card">
        <p role="status">{result.sharedId ? 'This exact record is unavailable in the local snapshot. No other record has been substituted.'
          : 'I couldn’t verify a match in these records. Try an agency, report name or meeting date. Some meetings and outcomes are missing.'}</p>
        {!result.sharedId && <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
      </div>}
    </div>}
    <footer className="tracker-meta">
      <p>Report and Advisory Board Review Commission (RABRC) · Checked {displayDate(data.date)}</p>
      <Source href={trackerSource}>City records</Source> · <Source href={trackerProvenance}>Coverage and sources</Source> · Adapted from <Source href={'https://github.com/BetaNYC/hearings-transcripts/tree/' + data.revision + '/rabrc'}>BetaNYC’s index</Source> (<Source href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Source>)
    </footer>
    {hash && <p className="tracker-share-note">{selected ? 'Share opens this record.'
      : reversal ? 'Share opens the December 10, 2021 vote and the Council decision.'
      : 'Share opens all 22 agenda items.'} Your question stays private.</p>}
    <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion} link={hash ? () => sharedFragmentUrl(hash) : undefined} />
  </>;
}

export function AccountabilityReply({ outcome, onNewQuestion, onEdit, onRetry }: {
  outcome: TrackerResult | { kind: 'loading' } | { kind: 'error'; message: string };
  onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <section className="conversation-reply accountability-reply" aria-labelledby={id}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Landmark size={19} /></span>
      <h2 id={id} tabIndex={-1} ref={heading}>NYC Government Accountability Tracker</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking commission records…" />}
    {outcome.kind === 'error' && <div className="answer-card"><p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button></div>}
    {outcome.kind === 'accountability'
      ? <Records result={outcome} onEdit={onEdit} onNewQuestion={onNewQuestion} />
      : <ReplyActionButtons onNewQuestion={onNewQuestion} />}
  </section>;
}
