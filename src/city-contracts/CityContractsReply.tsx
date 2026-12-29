import { ClipboardList } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { cityRecordNotice } from '../public-hearings/query';
import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl } from '../shared-question';
import { passportContractUrl, type ContractNotice, type ContractResult } from './data';
import { cityRecordTool, contractsProvenance, passportSearch } from './query';
import { contractRecordHash } from './record-link';
import '../accountability/accountability.css';

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const clocks = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const displayDate = (date: string) => dates.format(new Date(`${date}T00:00:00Z`));

function displayDeadline(stamp: string) {
  const clock = clocks.format(new Date(`${stamp}:00Z`)).replace(/\sAM$/, ' a.m.').replace(/\sPM$/, ' p.m.');
  return `${displayDate(stamp.slice(0, 10))} at ${clock}`;
}

function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

function noticeHeadline(notice: ContractNotice, now: string) {
  if (notice.noticeLabel === 'cancelled') return 'Bid cancelled';
  if (notice.supersededBy) return 'Deadline superseded by a later notice';
  if (notice.laterRound) return 'A later PASSPort round lists a different deadline';
  if (!notice.due) return 'The snapshot has no published deadline for this notice';
  const label = notice.noticeLabel === 'extension' ? 'Extended deadline'
    : notice.responseOnly ? 'Published response deadline' : 'Published deadline';
  return `${label} · ${displayDeadline(notice.due)}${notice.due < now ? ' · Date passed' : ''}`;
}

function NoticeCard({ notice, related, localTime, onPick, onAwards }: { notice: ContractNotice; related?: ContractNotice;
  localTime: string; onPick: (id: string) => void; onAwards: (id: string) => void }) {
  const passport = passportContractUrl(notice.passportId);
  const laterRound = passportContractUrl(notice.laterRound?.id);
  return <div className="answer-card" data-notice-id={notice.id}>
    <p className="tracker-meta">{notice.agency}{notice.pin && ` · Bid ${notice.pin}`}</p>
    <h3>{notice.title}</h3>
    <p className="tracker-headline">{noticeHeadline(notice, localTime)}</p>
    {(notice.noticeLabel === 'cancelled' || notice.supersededBy || notice.laterRound) && notice.due
      && <p>Deadline printed on this notice was {displayDeadline(notice.due)}.</p>}
    {notice.opening && <p>Bid opening · {displayDeadline(notice.opening)}.</p>}
    {notice.laterRound && laterRound && <p><Source href={laterRound}>Later PASSPort round</Source> published a deadline of {displayDeadline(notice.laterRound.due)}.</p>}
    {related && <p>{notice.supersededBy ? 'The revised deadline appears in the later notice.'
      : related.due ? `Previous published deadline · ${displayDeadline(related.due)}.` : 'The earlier notice is also available.'}{' '}
      <button type="button" className="text-button" onClick={() => onPick(related.id)}>
        {notice.supersededBy ? 'Open the revised notice' : 'Open the earlier notice'}</button></p>}
    <p className="tracker-meta">{notice.citywide ? 'Citywide work' : notice.boroughs?.join(' and ') ?? 'Work area unverified'}
      {' · Published '}{displayDate(notice.published)}{' · New York time'}</p>
    <p><Source href={cityRecordNotice(notice.id)}>Official City Record notice</Source>{passport && <> · <Source href={passport}>PASSPort listing</Source></>}</p>
    {notice.noticeLabel !== 'cancelled' && <>
      <p className="tracker-meta">Confirm current status and any addenda with the issuing agency’s listing.</p>
      <button type="button" className="tracker-open" onClick={() => onAwards(notice.id)}>See published awards</button>
    </>}
  </div>;
}

type Outcome = ContractResult | { kind: 'loading' } | { kind: 'error'; message: string };

export function CityContractsReply({ outcome, onNewQuestion, onEdit, onRetry, onPick, onAwards }: { outcome: Outcome;
  onNewQuestion: () => void; onEdit: () => void; onRetry: () => void; onPick: (id: string) => void; onAwards: (id: string) => void }) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const result = outcome.kind === 'city-contracts' ? outcome : undefined;
  const hash = result?.selected && contractRecordHash(result.selected.id);
  return <section className="conversation-reply accountability-reply" aria-labelledby={title}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ClipboardList size={19} /></span>
      <h2 id={title} tabIndex={-1} ref={heading}>City contract opportunities</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking local City Record notices…" />}
    {outcome.kind === 'error' && <div className="answer-card"><p role="status">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Try again</button></div>}
    {result?.selected && <NoticeCard notice={result.selected} related={result.related} localTime={result.localTime} onPick={onPick} onAwards={onAwards} />}
    {result && !result.selected && <div className="answer-card">
      <p role="status">{result.message}</p>
      {result.matches.length > 0 && <ul className="tracker-groups" aria-label="Matching solicitation notices">
        {result.matches.map(notice => <li key={notice.id}>
          <button type="button" className="tracker-open" onClick={() => onPick(notice.id)}>
            {notice.pin && `${notice.pin} · `}{notice.title}
          </button>
          <small>{noticeHeadline(notice, result.localTime)} · Notice {notice.id}</small>
        </li>)}
      </ul>}
      {result.total > result.matches.length && <p>Showing {result.matches.length} of {result.total} matches. Add an agency, borough, or topic to narrow the search.</p>}
      <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
    </div>}
    {result && <footer className="tracker-meta">
      <p>City Record snapshot dated {displayDate(result.date)}. Borough filters use verified work areas. Search all NYC to include notices with unspecified locations.</p>
      <p><Source href={passportSearch}>Search current PASSPort listings</Source> · <Source href={contractsProvenance}>Snapshot coverage and provenance</Source>
        {' · '}<Source href={cityRecordTool}>BetaNYC City Record tool</Source></p>
    </footer>}
    {hash && <p className="tracker-share-note">Share sends only this public notice ID. Your question stays private.</p>}
    {outcome.kind !== 'loading' && <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion}
      link={hash ? () => sharedFragmentUrl(hash) : undefined} />}
  </section>;
}
