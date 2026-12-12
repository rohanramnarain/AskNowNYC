import { ArrowUpRight, Bike, Plus } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { BikeStatMap } from './BikeStatMap';
import { bikeProvenanceUrl, bikeSources, bikeVehicleLabels, bikeVehiclePrefixes, countBikeSummonses } from './data';
import { bikeVehicles, type BikeFilter } from './query';
import type { BikeStatRun } from './useBikeStatLookup';
import './bikestat.css';

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function formatMonth(month: string) {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

function formatCoverage(from: string, through: string) {
  return from === through ? formatMonth(from) : `${formatMonth(from)} through ${formatMonth(through)}`;
}

function DataLinks() {
  return <div className="bikestat-sources">
    <ul aria-label="BikeStat sources">
      {[...bikeSources, ['Snapshot provenance', bikeProvenanceUrl]].map(([label, url]) => <li key={url}>
        <a href={url} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={13} aria-hidden="true" /></a>
      </li>)}
    </ul>
    <p>BikeStat shows the issuing block or corner and may group nearby points. Counts describe enforcement activity and include records mapped to this district. Bike routes reflect the network at the time of the snapshot.</p>
  </div>;
}

function DistrictReply({ run, result }: {
  run: BikeStatRun;
  result: Extract<Extract<BikeStatRun, { state: 'ready' }>['result'], { kind: 'district' }>;
}) {
  const [vehicle, setVehicle] = useState<BikeFilter>(result.parameters.vehicle);
  const outcome = useMemo(() => countBikeSummonses(result.counts, result.parameters.period, vehicle, result.manifest), [result, vehicle]);
  const { year, month } = result.parameters.period;
  const period = month ? formatMonth(`${year}-${String(month).padStart(2, '0')}`) : String(year);
  return <>
    <div className="answer-card bikestat-answer">
      <div role="status">
        <p className="bikestat-eyebrow">{result.label} · {period}</p>
        {outcome.kind === 'count' ? <>
          <p className="bikestat-count"><strong>{outcome.count.toLocaleString('en-US')}</strong> {bikeVehiclePrefixes[vehicle]}{outcome.count === 1 ? 'summons' : 'summonses'} reported</p>
          <p className="bikestat-period">{outcome.partial ? 'Partial period · ' : ''}{formatCoverage(outcome.coverage.from, outcome.coverage.through)}{outcome.partial ? ' is available in this snapshot.' : '.'}</p>
        </> : <>
          <p className="bikestat-count">No data for this period</p>
          <p className="bikestat-period">{bikeVehicleLabels[vehicle]} coverage runs from {formatCoverage(outcome.coverage.from, outcome.coverage.through)}.</p>
        </>}
      </div>
      <p className="bikestat-source-inline"><a href={bikeSources[0][1]} target="_blank" rel="noreferrer">BetaNYC BikeStat<ArrowUpRight size={14} aria-hidden="true" /></a></p>
    </div>
    <label className="bikestat-filter">
      Vehicle type
      <select value={vehicle} onChange={event => setVehicle(event.target.value as BikeFilter)}>
        {(['all', ...bikeVehicles] as const).map(value => <option key={value} value={value}>{bikeVehicleLabels[value]}</option>)}
      </select>
    </label>
    {outcome.kind === 'count' && <BikeStatMap region={result.region} label={result.label} markers={outcome.markers}
      address={result.parameters.districtId ? undefined : run.context.address} />}
    <DataLinks />
  </>;
}

function Clarification({ result, onClarify }: {
  result: Extract<Extract<BikeStatRun, { state: 'ready' }>['result'], { kind: 'clarify' }>;
  onClarify: (detail: string) => void;
}) {
  const [detail, setDetail] = useState('');
  const explanation = useId();
  return <div className="answer-card clarification-card">
    <p id={explanation} role="status">{result.prompt}</p>
    <form onSubmit={event => { event.preventDefault(); if (detail.trim()) onClarify(detail.trim()); }}>
      <label>
        {result.missing === 'district' ? 'Community district' : 'Month or year'}
        <input aria-describedby={explanation} value={detail} maxLength={120} autoComplete="off" spellCheck={false}
          placeholder={result.missing === 'district' ? 'Brooklyn CD 4' : 'March 2025'}
          onChange={event => setDetail(event.target.value)} />
      </label>
      <button type="submit" className="search-button" disabled={!detail.trim()}>Check BikeStat</button>
    </form>
  </div>;
}

export function BikeStatReply({ run, editedQuestion, onClarify, onAcceptDistrict, onRetry, onNewQuestion }: {
  run: BikeStatRun;
  editedQuestion: string;
  onClarify: (detail: string) => void;
  onAcceptDistrict: () => void;
  onRetry: () => void;
  onNewQuestion: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      if (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight)) {
        title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [run.id]);
  const result = run.state === 'ready' ? run.result : undefined;
  return <section className="conversation-reply bikestat-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Bike size={20} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>BikeStat summonses</h2>
    </div>
    {editedQuestion.trim() !== run.question && <p className="reply-question">Reply to “{run.question}”</p>}
    {run.state === 'loading' && <PendingLine text="Checking the BikeStat snapshot on this device…" />}
    {run.state === 'error' && <div className="answer-card">
      <p role="alert">BikeStat data couldn’t load.</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
    </div>}
    {result?.kind === 'clarify' && <Clarification result={result} onClarify={onClarify} />}
    {result?.kind === 'confirmDistrict' && <div className="answer-card">
      <p role="status">I found that address in {result.label}. Would you like a count for the whole district?</p>
      <p>BikeStat in AskNowNYC currently looks up district totals.</p>
      <button className="search-button" type="button" onClick={onAcceptDistrict}>Show district total</button>
    </div>}
    {result?.kind === 'unsupported' && <p className="inline-note" role="status">{result.message}</p>}
    {result?.kind === 'district' && <DistrictReply run={run} result={result} />}
    {run.state !== 'loading' && <button className="new-question-button" type="button" onClick={onNewQuestion}><Plus size={17} aria-hidden="true" />New question</button>}
  </section>;
}
