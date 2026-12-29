import { FileCheck2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { passportContractUrl } from '../city-contracts/data';
import { cityRecordNotice } from '../public-hearings/query';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import type { AwardNotice, AwardResult } from './data';
import { awardsProvenance } from './query';
import { awardRecordHash, type AwardTarget } from './record-link';
import '../accountability/accountability.css';

type Outcome = AwardResult | { kind: 'loading' } | { kind: 'error'; message: string };
const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const date = (value: string) => dates.format(new Date(`${value}T00:00:00Z`));

function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

function noticeLabel(notice: AwardNotice) {
  if (notice.label === 'cancelled') return 'Cancellation notice';
  if (notice.type === 'intent') return notice.label === 'correction' ? 'Corrected intent to award' : 'Intent to award';
  return notice.label === 'correction' ? 'Corrected award notice' : 'Published award notice';
}

function AwardCard({ result, onBid }: { result: AwardResult & { selected: AwardNotice }; onBid: (id: string) => void }) {
  const { selected: notice, cancellation, original, linkedBid } = result;
  const cancelled = notice.label === 'cancelled' || Boolean(cancellation);
  const isAward = notice.type === 'award';
  return <div className="answer-card" data-award-notice={notice.id}>
    <p className="tracker-meta">{notice.agency} · Published {date(notice.published)}</p>
    <h3>{notice.title}</h3>
    <p className="tracker-headline">{cancelled ? 'Purchase cancelled' : noticeLabel(notice)}</p>
    {notice.vendor && <p><strong>{notice.vendor}</strong></p>}
    <p data-award-amount>{notice.cents === null ? 'Amount unlisted in this notice.' :
      <>{cancelled ? 'Amount listed in the notice' : isAward ? 'Published award amount' : 'Proposed award amount'} · <strong>{dollars.format(notice.cents / 100)}</strong></>}</p>
    {!isAward && <p className="tracker-meta">This notice describes a planned award.</p>}
    {isAward && !cancelled && <p className="tracker-meta">The figure is the amount published in the award notice.</p>}
    <p className="tracker-meta">{notice.pin ? `PIN ${notice.pin} · ` : ''}{notice.areas.join(' and ') || 'Work area unverified'}</p>
    <p><Source href={cityRecordNotice(notice.id)}>Official City Record {notice.label === 'cancelled' ? 'cancellation' : isAward ? 'award' : 'intent'} notice</Source></p>
    {cancellation && <p><Source href={cityRecordNotice(cancellation.id)}>Official City Record cancellation notice</Source> · {date(cancellation.published)}</p>}
    {original && <p><Source href={cityRecordNotice(original.id)}>Earlier City Record notice</Source> · {date(original.published)}</p>}
    {linkedBid && <p><Source href={cityRecordNotice(linkedBid.id)}>Official City Record solicitation</Source>{' · '}
      <button type="button" className="text-button" onClick={() => onBid(linkedBid.id)}>Open original bid</button></p>}
  </div>;
}

export function CityAwardsReply({ outcome, onNewQuestion, onEdit, onRetry, onPick, onBid }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onPick: (target: AwardTarget) => void; onBid: (id: string) => void;
}) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const result = outcome.kind === 'city-awards' ? outcome : undefined;
  const selected = result?.selected;
  const bid = result?.bid;
  const passport = passportContractUrl(bid?.passportId);
  const hash = selected ? awardRecordHash({ kind: 'notice', id: selected.id }) : bid ? awardRecordHash({ kind: 'bid', id: bid.id }) : undefined;
  return <section className="conversation-reply accountability-reply" aria-labelledby={title}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><FileCheck2 size={19} /></span>
      <h2 id={title} tabIndex={-1} ref={heading}>City contract awards</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking local City Record awards…" />}
    {outcome.kind === 'error' && <div className="answer-card"><p role="status">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Try again</button></div>}
    {result && (selected ? <AwardCard result={{ ...result, selected }} onBid={onBid} /> : <div className="answer-card">
      {bid && <>
        <p className="tracker-meta">{bid.agency}{bid.pin && ` · Bid ${bid.pin}`}</p>
        <h3>{bid.title}</h3>
      </>}
      <p role="status">{result.message}</p>
      {bid && <p><Source href={cityRecordNotice(bid.id)}>Official City Record solicitation</Source>
        {passport && <> · <Source href={passport}>PASSPort listing</Source></>}{' · '}
        <button type="button" className="text-button" onClick={() => onBid(bid.id)}>Open bid record</button></p>}
      {result.matches.length > 0 && <ul className="tracker-groups" aria-label="Matching award notices">
        {result.matches.map(notice => <li key={notice.id}>
          <button type="button" className="tracker-open" onClick={() => onPick({ kind: 'notice', id: notice.id })}>
            {result.verifiedBidAwards ? notice.vendor ?? notice.title : notice.title}
          </button>
          <small>{noticeLabel(notice)} · {notice.agency} · {date(notice.published)} · {notice.pin ?? notice.id}
            {result.verifiedBidAwards ? ` · ${notice.cents === null ? 'Amount unlisted' : dollars.format(notice.cents / 100)}`
              : notice.vendor && ` · ${notice.vendor}`}</small>
          {result.verifiedBidAwards && <Source href={cityRecordNotice(notice.id)}>Official City Record award notice {notice.id}</Source>}
        </li>)}
      </ul>}
      {result.bids && <ul className="tracker-groups" aria-label="Matching bids">
        {result.bids.map(item => <li key={item.id}>
          <button type="button" className="tracker-open" onClick={() => onPick({ kind: 'bid', id: item.id })}>{item.title}</button>
          <small>{item.agency} · {item.pin ?? item.id} · {date(item.published)}</small>
        </li>)}
      </ul>}
      {result.total > result.matches.length && <p>Showing {result.matches.length} of {result.total} notices. Add an agency, vendor, or project name to narrow the search.</p>}
      {!bid && <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
    </div>)}
    {result && <footer className="tracker-meta">
      <p>City Record publications from {date(result.from)} through {date(result.date)}. Borough filters use reviewed work areas. Search all NYC to include notices with unspecified locations.</p>
      <p><Source href={awardsProvenance}>Snapshot coverage and provenance</Source></p>
    </footer>}
    {hash && <p className="tracker-share-note">The shared link contains the public notice ID and snapshot version.</p>}
    {outcome.kind !== 'loading' && <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion}
      link={hash ? () => sharedFragmentUrl(hash) : undefined} />}
  </section>;
}
