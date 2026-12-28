import { Landmark } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { billStatus, officialBillUrl, type BillResult, type CouncilBill } from './data';
import { betaNYCCouncil, billsProvenance, billsSource, councilArchive } from './query';
import { billRecordHash } from './record-link';
import '../accountability/accountability.css';

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const formatDate = (value: string) => dates.format(new Date(value + 'T00:00:00Z'));
const committeeHearing = 'https://legistar.council.nyc.gov/MeetingDetail.aspx?ID=1291009&GUID=103599E6-9841-42F9-80DA-175CE33DC67A';
const broadbandVote = 'https://legistar.council.nyc.gov/MeetingDetail.aspx?ID=1345815&GUID=8D120366-0E77-411F-9C1C-2644C1982FBD';
const publishedBroadbandLaw = 'https://legistar.council.nyc.gov/View.ashx?M=F&ID=15015870&GUID=B7EC291A-03A4-4F62-85FB-176D69451FDE';

function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

function dateLabel(value: string) {
  return <time dateTime={value}>{formatDate(value)}</time>;
}

const actionLabels: Record<string, string> = {
  'Introduced by Council': 'Introduced',
  'Referred to Comm by Council': 'Referred to committee',
  'Hearing Held by Committee': 'Committee hearing',
  'Laid Over by Committee': 'Laid over by committee',
  'Approved by Committee': 'Committee approval',
  'Approved by Council': 'Council approval',
  'Sent to Mayor by Council': 'Sent to the Mayor',
  'City Charter Rule Adopted': 'Adopted under City Charter rule',
  'Returned Unsigned by Mayor': 'Returned unsigned by the Mayor',
  'Filed (End of Session)': 'Filed at the end of the session',
};

function BillTimeline({ bill, onReadLaw }: { bill: CouncilBill; onReadLaw: () => void }) {
  const { passed, enacted, filed, laidOver, vetoed } = billStatus(bill);
  const href = officialBillUrl(bill.id);
  const broadband = bill.id === 72178 && enacted?.law === '2025/153';
  const headline = enacted ? `Enacted as Local Law ${Number(enacted.law.split('/')[1])} of ${enacted.law.slice(0, 4)}`
    : vetoed ? 'Vetoed by the Mayor'
      : filed ? 'Filed at the end of the session'
        : passed ? 'Passed the Council. Enactment unverified in this snapshot.'
        : bill.status.startsWith('Enacted') ? 'Enactment unverified in this snapshot.'
          : bill.status === 'Committee' ? 'In committee as of the snapshot' : bill.status;
  // The mirror retains the publisher’s order for actions on the same day.
  const actions = [...bill.actions].sort((a, b) => (a[1] ?? '').localeCompare(b[1] ?? ''));
  return <div className="bill-record" data-matter-id={bill.id}>
    <div className="answer-card">
      <p className="tracker-meta">{bill.file}{bill.version && bill.version !== '*' && ` · Version ${bill.version}`}</p>
      <h3>{bill.name || bill.file}</h3>
      <p className="tracker-headline">{headline}</p>
      {passed && <p>Council approval on {dateLabel(passed)}. {broadband && <Source href={broadbandVote}>Council meeting and vote</Source>}</p>}
      {enacted && <p>Enacted on {dateLabel(enacted.date)}. {broadband && <Source href={publishedBroadbandLaw}>Published Local Law 153</Source>}</p>}
      {vetoed && <p>Mayoral veto on {dateLabel(vetoed)}.</p>}
      {filed && <p>{laidOver && <>Laid over in committee on {dateLabel(laidOver)}. </>}
        Filed on {dateLabel(filed)}.{!passed && ' This record shows no Council passage.'}</p>}
      <p><Source href={href}>Official bill text and history</Source></p>
      {broadband && <button type="button" className="text-button" onClick={onReadLaw}>Read Administrative Code § 23-314</button>}
    </div>
    <div className="tracker-timeline">
      <h3>Legislative timeline</h3>
      {actions.length ? <ol role="list">{actions.map(([id, date, action, body, , eventId]) => {
        const meeting = eventId === 21519 && (bill.id === 72178 || bill.id === 73049) ? committeeHearing
          : eventId === 21951 && bill.id === 72178 ? broadbandVote : undefined;
        const isEnactment = enacted && action === 'City Charter Rule Adopted' && date === enacted.date;
        return <li key={id}>
          <h4>{isEnactment ? 'Enacted under City Charter rule' : actionLabels[action] ?? action}</h4>
          <p>{date ? dateLabel(date) : 'Date unavailable'} · {body}
            {meeting && <> · <Source href={meeting}>Official meeting record</Source></>}
            {!meeting && action === 'Filed (End of Session)' && <> · <Source href={href}>Official filing history</Source></>}
            {isEnactment && broadband && <> · <Source href={publishedBroadbandLaw}>Official enacted text</Source></>}
          </p>
        </li>;
      })}</ol> : <p>No dated actions are included for this bill. Check the official record.</p>}
    </div>
    {bill.sponsors.length > 0 && <p className="tracker-meta">First listed sponsor · {bill.sponsors[0]}</p>}
  </div>;
}

type Outcome = BillResult | { kind: 'loading' } | { kind: 'error'; message: string };

export function CouncilBillReply({ outcome, onNewQuestion, onEdit, onRetry, onPick, onReadLaw }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onPick: (bill: CouncilBill) => void; onReadLaw: () => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const result = outcome.kind === 'council-bills' ? outcome : undefined;
  const hash = result?.selected ? billRecordHash(result.selected.id) : undefined;
  return <section className="conversation-reply accountability-reply" aria-labelledby={id}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Landmark size={19} /></span>
      <h2 id={id} tabIndex={-1} ref={heading}>City Council bill tracker</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the local Council bill catalog…" />}
    {outcome.kind === 'error' && <div className="answer-card"><p role="status">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Try again</button></div>}
    {result?.selected && <BillTimeline bill={result.selected} onReadLaw={onReadLaw} />}
    {result && !result.selected && <div className="answer-card">
      <p role="status">{result.message}</p>
      {result.matches.length > 0 && <ul className="tracker-groups" aria-label="Matching bills">
        {result.matches.map(bill => <li key={bill.id}><button type="button" className="tracker-open"
          onClick={() => onPick(bill)}>{bill.file}{bill.name && ' · ' + bill.name}</button></li>)}
      </ul>}
      {result.remaining > 0 && <p>More matches are available. Add the bill number or a more specific topic.</p>}
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {result && <footer className="tracker-meta">
      <p>Citywide introductions, 2024–2026 · Snapshot dated {dateLabel(result.date)}.</p>
      <p><Source href={billsSource}>Council legislation search</Source> · <Source href={billsProvenance}>Snapshot provenance</Source></p>
      <p>Archive by <Source href={councilArchive}>Jehiah</Source> · Informed by the <Source href={betaNYCCouncil}>BetaNYC Council MCP</Source></p>
    </footer>}
    {hash && <p className="tracker-share-note">The link opens this bill by its public ID. Your question stays private.</p>}
    {outcome.kind !== 'loading' && <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion}
      link={hash ? () => sharedFragmentUrl(hash) : undefined} />}
  </section>;
}
