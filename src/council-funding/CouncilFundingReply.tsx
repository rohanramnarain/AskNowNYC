import { ArrowUpRight, Landmark } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { civicAgencyLabel, civicDictionarySource, councilMembers } from '../civic-dictionary';
import { ReplyActions } from '../ReplyActions';
import { councilAwardSource, type CouncilFundingResult } from './data';
import { councilFundingProvenance, councilFundingQuestion, councilSchedule } from './query';
import './council-funding.css';

type Outcome = CouncilFundingResult | { kind: 'loading' } | { kind: 'clarify'; missing: string; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const pageSize = 10;

function CouncilFundingResults({ result, onNewQuestion }: {
  result: Extract<CouncilFundingResult, { kind: 'council-funding' }>; onNewQuestion: () => void;
}) {
  const { awards, district, request } = result;
  const [shown, setShown] = useState(pageSize);
  const { boundaries, retry } = useLocalMapSnapshot();
  const interaction = useMapPreview<string>();
  const region = boundaries?.layers.find(layer => layer.id === 'council')?.regions.find(region => Number(region.id) === district);
  const member = councilMembers.find(member => member.id === district);
  const filters = [request.topic, request.agency && civicAgencyLabel(request.agency)].filter(Boolean);
  return <>
    <div className="answer-card">
      <p className="council-funding-headline" role="status">
        {awards.length ? `${awards.length} adopted ${awards.length === 1 ? 'designation' : 'designations'}` : 'No matching designations'} · Council District {district}
      </p>
      <p>FY2027 Schedule C{member && ` · ${member.label}`}</p>
      {filters.length > 0 && <p>{filters.join(' · ')}</p>}
      <p>These are adopted awards listed under the district’s Council member. Schedule C records the designated amount at adoption.</p>
    </div>
    <div className="council-funding-content">
    {awards.length > 0 && <section className="council-awards" aria-label="Council funding awards">
      <h3>Awards</h3>
      <ol role="list">{awards.slice(0, shown).map(award => <li key={award[0]}>
        <h4>{award[2]}</h4>
        <p><strong>{dollars.format(award[3])}</strong>{award[4] && ` · ${award[4]}`}</p>
        {award[5] && <p>{award[5]}</p>}
        <a href={councilAwardSource(award)} target="_blank" rel="noreferrer">
          FY2027 Schedule C · PDF page {award[6]} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </li>)}</ol>
      {awards.length > shown && <button type="button" className="text-button" onClick={() => setShown(shown + pageSize)}>
        Show more awards ({shown} of {awards.length} shown)
      </button>}
    </section>}
    <div className="council-funding-map">
    {boundaries && region ? <LocalResultsMap boundaries={boundaries} region={region} radius={0.5}
      label={`Map of Council District ${district}`} descriptionText="Shading shows the Council district boundary."
      showCenterPin={false} streetBackdrop={false} markers={[]} interaction={interaction}
      markerCountLabel={`Council District ${district}`} />
      : boundaries === null ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
        : !boundaries && <PendingLine text="Loading the Council district map…" />}
    </div>
    </div>
    <section className="council-funding-sources" aria-label="Council funding data sources">
      <a href={councilSchedule} target="_blank" rel="noreferrer">NYC Council’s Schedule C</a>
      <a href={civicDictionarySource} target="_blank" rel="noreferrer">BetaNYC’s Civic Dictionary</a>
      <a href={councilFundingProvenance} target="_blank" rel="noreferrer">Snapshot provenance</a>
    </section>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'council-funding', question: councilFundingQuestion(district, 2027, request.topic, request.agency) },
    }} />
  </>;
}

export function CouncilFundingReply({ outcome, onNewQuestion, onEdit, onRetry }: {
  outcome: Outcome; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const element = heading.current;
    element?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = element?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        element?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply council-funding-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Landmark size={19} /></span>
      <h2 ref={heading} id={headingId} tabIndex={-1}>Council funding in your district</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking local Council funding records…" />}
    {outcome.kind === 'council-funding' && <CouncilFundingResults result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'council-funding' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry Council funding lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
