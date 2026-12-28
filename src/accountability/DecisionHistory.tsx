import type { ReactNode } from 'react';
import { annualId, changes, decisionFor, type Appearance, type Proposal, type Snapshot } from './data';

const calendar = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
export const displayDate = (date: string) => calendar.format(new Date(date + 'T00:00:00Z'));
export const displayRef = (ref: string) => ref.startsWith('Charter ') ? ref.replace('Charter ', 'Charter § ') : '§ ' + ref;

export function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

const processLink = <Source href="https://law.beta.nyc/charter/sections/1113#(d)">Review process · Charter § 1113(d)</Source>;
const julyId = '2021-07-28-344fb32d73';

function Step({ label, children }: { label: string; children: ReactNode }) {
  return <li><h4>{label}</h4><p>{children}</p></li>;
}

function History({ children }: { children: ReactNode }) {
  return <div className="tracker-timeline"><h3>Decision history</h3><ol role="list">{children}</ol></div>;
}

function JulyProposal({ data }: { data: Snapshot }) {
  return <Step label="Proposal">On July 28, 2021, the commission considered waiving the requirement to report 911 response times.
    {' '}<Source href={data.documents['July-28-2021-Meeting-Deck.pdf'] + '#page=15'}>Meeting deck · p. 15</Source>
  </Step>;
}

function Reversal({ data, row }: { data: Snapshot; row: Appearance }) {
  const action = decisionFor(data, row)!;
  const vote = data.reversal;
  return <>
    <div className="answer-card">
      <p className="tracker-meta">NYPD · {row.title}</p>
      <p className="tracker-headline" role="status">The City Council rejected the waiver for NYPD’s 911 response-time report.</p>
      <p><Source href={vote.law}>Administrative Code § 14-149(b)–(c)</Source> describes quarterly reporting to the Council. This record doesn’t show whether a particular report was filed or posted online.</p>
    </div>
    <History>
      <JulyProposal data={data} />
      <Step label="Stated reason">Staff cited overlap with other reports and the time needed to prepare this one.
        {' '}<Source href={action.tally.replace('#page=4', '#page=11')}>Staff explanation · pp. 11–12</Source></Step>
      <Step label="Commission vote">On {displayDate(row.date)}, the commission voted <strong>{vote.waive}–{vote.retain}</strong> to waive the report.
        {' '}<Source href={action.tally}>Commission tally · p. 4</Source></Step>
      <Step label="Sent to the Council">The <Source href={action.tally.replace('#page=4', '#page=1')}>cover letter</Source> is dated December 28, 2021.
        {' '}The <Source href={vote.rollCall.replace('#page=46', '#page=134')}>Council record · p. 134</Source> lists December 30 as the communication date.</Step>
      <Step label="Council vote">On {displayDate(action.date)}, the Council voted <strong>{vote.councilYes}–{vote.councilNo}</strong> for <Source href={action.url}>Resolution {action.resolution}</Source>, rejecting that waiver.
        {' '}<Source href={vote.rollCall}>Council vote · p. 46</Source></Step>
      <Step label="Outcome">The commission’s June 2023 recap confirms the reporting requirement was reinstated. We couldn’t verify a separate mayoral veto of this decision.
        {' '}<Source href={data.documents['June-15-2023-Meeting-Deck.pdf'] + '#page=10'}>Commission recap · p. 10</Source> · {processLink}</Step>
    </History>
  </>;
}

export function ProposalReference({ item }: { item: Proposal }) {
  const ref = item.possible ?? item.printed;
  const section = ref.replace(/^Charter /, '').split('(')[0];
  const clause = ref.includes('(') ? '#' + ref.slice(ref.indexOf('(')) : '';
  const book = ref.startsWith('Charter ') ? 'charter' : 'admin-code';
  const url = 'https://law.beta.nyc/' + book + '/sections/' + section + clause;
  return item.possible ? <p className="tracker-warning">Printed as {displayRef(item.printed)}.
    {' '}<Source href={url}>Possible match · {displayRef(ref)}</Source> (unconfirmed)</p>
    : <p className="tracker-meta">Printed as <Source href={url}>{displayRef(ref)}</Source></p>;
}

export function AgendaHistory({ data, item }: { data: Snapshot; item?: Proposal }) {
  const annual = item?.id === annualId;
  return <History>
    {item && <Step label="Proposal">{changes[item.change]}.{' '}
      <Source href={data.agendaURL + '#page=' + item.page}>Item {item.item} · p. {item.page}</Source></Step>}
    <Step label="Stated reason">The December 18 agenda doesn’t establish a reason for {item ? 'this proposal' : 'each item'}.</Step>
    <Step label="Commission vote">{annual && <><Source href={data.commentary}>BetaNYC reported</Source> a vote to replace the annual report with Open Data updates. </>}
      We couldn’t verify an official determination or tally.</Step>
    <Step label="Further review">We couldn’t verify a filing date, Council decision or mayoral action. The agenda date alone doesn’t start the review period. {processLink}</Step>
  </History>;
}

function ArchiveSources({ data, row }: { data: Snapshot; row: Appearance }) {
  return <>
    {row.citation && <p>Index reference · {row.citation}</p>}
    {row.refs.map(([doc, pages]) => <p key={doc}>
      <Source href={data.documents[doc] + '#page=' + pages.match(/\d+/)?.[0]}>{doc.replace(/\.pdf$/i, '').replaceAll('-', ' ')} · {pages}</Source>
    </p>)}
  </>;
}

const proposals: Record<string, string> = {
  waive: 'Waive the requirement', keep: 'Keep the requirement', modify: 'Modify the requirement',
};

const scopeLink = (tally: string) => <Source href={tally.replace('#page=4', '#page=14')}>Scope · p. 14</Source>;

function outcomeText(row: Appearance, action: ReturnType<typeof decisionFor>) {
  if (!action) return row.id === julyId ? 'Considered at this meeting. No decision at this step.'
    : 'Index entry only. Outcome unverified for this appearance.';
  const decision = action.outcome === 'disapprove' ? 'rejected' : 'approved';
  const scope = action.outcome === 'partial-approve' ? 'partial waiver' : 'waiver';
  return 'The Council ' + decision + ' this ' + scope + ' on ' + displayDate(action.date) + '.';
}

export function ArchivePreview({ data, row }: { data: Snapshot; row: Appearance }) {
  const action = decisionFor(data, row);
  return <p>{outcomeText(row, action)} {action && <Source href={action.url}>Resolution {action.resolution}</Source>}
    {action?.outcome === 'partial-approve' && <> · {scopeLink(action.tally)}</>}</p>;
}

export function ArchiveHistory({ data, row }: { data: Snapshot; row: Appearance }) {
  if (row.id === data.reversal.record) return <Reversal data={data} row={row} />;
  const action = decisionFor(data, row);
  const july = row.id === julyId;
  const scope = action?.outcome === 'partial-approve' ? 'partial waiver' : 'waiver';
  return <>
    <div className="answer-card">
      <p className="tracker-meta">{displayDate(row.date)}{row.agency && ' · ' + row.agency}</p>
      <p className="tracker-headline">{row.title}</p>
      <p role="status">{outcomeText(row, action)}</p>
    </div>
    <History>
      {july ? <JulyProposal data={data} /> : <Step label="Proposal in the index">{proposals[row.proposal] ?? 'Check the meeting documents for the proposal'}.</Step>}
      <Step label="Stated reason">This index doesn’t verify a reason. Check the meeting documents below.</Step>
      {action ? <>
        <Step label="Commission vote">On {displayDate(row.date)}, the commission voted for a {scope}.{' '}
          <Source href={action.tally}>Commission tally</Source>{action.outcome === 'partial-approve' && <> · {scopeLink(action.tally)}</>}</Step>
        <Step label="Council decision">{outcomeText(row, action)}
          {' '}<Source href={action.url}>Resolution {action.resolution}</Source></Step>
        <Step label="Further review">This record doesn’t verify separate mayoral action or an effective date. {processLink}</Step>
      </> : <Step label="Decision">{july ? 'The July meeting listed this report for consideration only.' :
        'No verified vote, Council decision or mayoral action is linked to this appearance.'} {processLink}</Step>}
    </History>
    <div className="tracker-meta"><ArchiveSources data={data} row={row} /></div>
  </>;
}
