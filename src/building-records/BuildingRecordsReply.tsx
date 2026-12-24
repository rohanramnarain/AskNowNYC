import { ArrowUpRight, Building2, FileText } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import type { MapLocation } from '../addresses/types';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { hpdBuildingUrl, hpdOnline, hpdProvenanceUrl, hpdViolationsDataset, type BuildingRecordsResult } from './data';
import { HousingLinks } from './HousingLinks';
import { ContractTimelineReply } from './ContractTimelineReply';
import { PermitHistoryReply } from './PermitHistoryReply';
import { PermitReplayReply } from './PermitReplayReply';
import { FollowBuilding } from './BuildingWatchlist';
import { validBin, type FollowTarget } from './watchlist';
import { buildingQuestionDraft, housingDraft, rentQuestionDraft, type ExploreHousing } from './query';
import { askHcrUrl, publishedRentAddress, rentListingsUrl, rentProvenanceUrl, type RentStabilizationResult } from './rent-stabilization';
import type { BuildingView } from './client';
import './building-records.css';

type Outcome = BuildingView | { kind: 'loading' } | { kind: 'clarify'; missing: 'address'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'America/New_York' });
const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const classes = ['Class A · Non-hazardous', 'Class B · Hazardous', 'Class C · Immediately hazardous',
  'Class I · Informational notices', 'Other HPD records'];

function BuildingMap({ location }: { location: MapLocation }) {
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [attempt, setAttempt] = useState(0);
  const interaction = useMapPreview<number>();
  useEffect(() => {
    let active = true;
    void loadLocalMapBoundaries().then(data => { if (active) setBoundaries(data); }, () => { if (active) setBoundaries(null); });
    return () => { active = false; };
  }, [attempt]);
  if (boundaries) return <LocalResultsMap boundaries={boundaries} center={location.point} radius={.15} markers={[]}
    label={`Building location at ${location.label}`} centerPinLabel="Building address"
    descriptionText="The pin marks the displayed building address." interaction={interaction} />;
  if (boundaries === null) return <p>The map couldn’t load. <button className="text-button" type="button" onClick={() => {
    setBoundaries(undefined); setAttempt(value => value + 1);
  }}>Retry map</button></p>;
  return <PendingLine text="Loading the local map…" />;
}

function RentRegistration({ result, onEdit, compact }: { result: RentStabilizationResult; onEdit: () => void; compact: boolean }) {
  return <>
    <div className="answer-card building-record-answer">
      {compact && <h3>Rent stabilization</h3>}
      <p className="building-record-count" role="status">{result.kind === 'rent-listed'
        ? `Listed as ${publishedRentAddress(result.listing)}`
        : 'Building listing unverified'}</p>
      {!compact && <p>{result.location.label}</p>}
      {!compact && result.kind === 'rent-listed' && result.listing.kind === 1 && <p>The NYC building directory confirms this address is within the published range on the same tax lot.</p>}
      {result.kind === 'rent-unverified' && (result.reason === 'conflicting-lots'
        ? <p>This address points to more than one possible tax lot or conflicts with the City’s directory. <button className="text-button" type="button" onClick={onEdit}>Try another entrance address</button></p>
        : <p>I couldn’t verify a listing for this address in the published snapshot.</p>)}
      <p className="building-record-date">{result.registrationYear} building registrations · as of {month.format(new Date(`${result.registrationsAsOf}-01`))}</p>
      {result.kind === 'rent-listed' && <a href={result.sourceUrl} target="_blank" rel="noreferrer">
        Rent Guidelines Board listing · page {result.listing.page}<ArrowUpRight size={15} aria-hidden="true" />
      </a>}
      <p>The lists cover buildings. {compact ? 'Check your unit with HCR.' : 'Ask HCR for the rent history or status of a specific apartment.'}</p>
      <a href={askHcrUrl} target="_blank" rel="noreferrer">Ask HCR<ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
    {!compact && <div className="building-record-sources">
      <div>
        <a href={rentListingsUrl} target="_blank" rel="noreferrer">Official borough lists <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={rentProvenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>}
  </>;
}

function HpdRecords({ result, onChoose, compact }: { result: BuildingRecordsResult; onChoose: (id: number) => void; compact: boolean }) {
  const building = result.kind === 'building' ? result.building : undefined;
  const total = building?.counts.reduce((sum, count) => sum + count, 0);
  return <div>
    {result.kind === 'unmatched' && <div className="answer-card">
      <p role="status">No active HPD building record matched {result.location.label}.</p>
      <p>Try a different entrance or check the address directly with HPD.</p>
    </div>}
    {result.kind === 'ambiguous' && <div className="answer-card">
      <p role="status">HPD lists multiple buildings at this address. Which record should I check?</p>
      <ul className="building-record-choices">{result.choices.map(choice => <li key={choice.id}>
        <button type="button" onClick={() => onChoose(choice.id)}>
          {choice.address} · HPD building {choice.id}{choice.bin ? ` · BIN ${choice.bin}` : ''}
        </button>
      </li>)}</ul>
    </div>}
    {building && <div className="answer-card building-record-answer">
      {compact && <h3>Housing violations</h3>}
      <p className="building-record-count" role="status">{total
        ? `${total.toLocaleString('en-US')} open HPD ${total === 1 ? 'record' : 'records'}` : '0 open HPD records in this snapshot'}</p>
      {!compact && <p>{building.address} · HPD building {building.id}</p>}
      <p className="building-record-date">Open-violation snapshot · {date.format(new Date(result.violationsUpdatedAt))}</p>
      {!!total && compact && <p className="housing-counts">{building.counts.map((count, index) =>
        (index < 4 || count > 0) && <span key={classes[index]}>{classes[index].split(' · ')[0]} <strong>{count}</strong></span>)}</p>}
      {!!total && !compact && <dl className="building-record-classes">
        {building.counts.map((count, index) => (index < 4 || count > 0) && <div key={classes[index]}>
          <dt>{classes[index]}</dt><dd>{count.toLocaleString('en-US')}</dd>
        </div>)}
      </dl>}
      <a href={hpdBuildingUrl(building.id)} target="_blank" rel="noreferrer">Check current records at HPD Online<ArrowUpRight size={15} aria-hidden="true" /></a>
      <p className="hpd-handoff">Opening HPD Online sends building ID {building.id}.</p>
    </div>}
    {(!compact || !building) && <div className="building-record-sources">
      <p>{!building && `Open-violation snapshot · ${date.format(new Date(result.violationsUpdatedAt))}. `}
        Building directory · {date.format(new Date(result.buildingsUpdatedAt))}.</p>
      {building && <p>Counts cover records HPD lists as open for the matched building. Class I covers informational notices, including some orders.</p>}
      <div>
        {!building && <a href={hpdOnline} target="_blank" rel="noreferrer">Search HPD Online <ArrowUpRight size={14} aria-hidden="true" /></a>}
        <a href={hpdViolationsDataset} target="_blank" rel="noreferrer">HPD violation data <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={hpdProvenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>}
  </div>;
}

export function BuildingRecordsReply({ outcome, rentLookup, permitLookup, contractLookup, onChoosePermit, onNewQuestion, onEdit, onRetry, onChoose, onExplore, onManage }: {
  onManage: () => void;
  outcome: Outcome; rentLookup: boolean; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  permitLookup: boolean; contractLookup: boolean; onChoosePermit: (bin: string) => void;
  onChoose: (id: number) => void; onExplore: ExploreHousing;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = title?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const overview = outcome.kind === 'housing' ? outcome : undefined;
  const result = outcome.kind === 'building' || outcome.kind === 'unmatched' || outcome.kind === 'ambiguous' ? outcome : overview?.hpd;
  const registration = outcome.kind === 'rent-listed' || outcome.kind === 'rent-unverified' ? outcome : overview?.rent;
  const location = result?.location ?? registration?.location ?? overview?.location;
  const building = result?.kind === 'building' ? result.building : undefined;
  let target: FollowTarget | undefined;
  if (outcome.kind === 'permits' && outcome.state === 'history') {
    target = { bin: outcome.bin, permits: outcome.jobs.flatMap(job => job.issuances) };
  } else if (outcome.kind === 'shared-permit' && outcome.item && outcome.buildingPermits) {
    target = { bin: outcome.item.bin, permits: outcome.buildingPermits };
  } else if (result?.kind === 'building') {
    target = { bin: String(result.building.bin), hpd: result };
  }
  const shareDraft = overview ? housingDraft : registration ? rentQuestionDraft : buildingQuestionDraft;
  return <section className="conversation-reply building-records-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true">{contractLookup ? <FileText size={19} /> : <Building2 size={19} />}</span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>{contractLookup ? 'Contract timeline' : permitLookup ? 'Permit history' : overview ? 'Housing overview' : 'Building records'}</h2>
    </div>
    {target && validBin(target.bin) && <FollowBuilding key={target.bin} target={target} onManage={onManage} />}
    {outcome.kind === 'loading' && <PendingLine text={contractLookup ? 'Checking the contract snapshot…' : permitLookup ? 'Checking construction permits…' : rentLookup ? 'Checking rent-stabilized building lists…' : 'Checking HPD records…'} />}
    {outcome.kind === 'contract-timeline' && <ContractTimelineReply result={outcome} />}
    {outcome.kind === 'permits' && <PermitHistoryReply result={outcome}
      map={outcome.state === 'history' && outcome.location && <BuildingMap location={outcome.location} />}
      onChoose={onChoosePermit} onEdit={onEdit} onNewQuestion={onNewQuestion} />}
    {outcome.kind === 'shared-permit' && <PermitReplayReply result={outcome}
      map={outcome.location && <BuildingMap location={outcome.location} />} onRetry={onRetry} onNewQuestion={onNewQuestion} />}
    {outcome.kind === 'clarify' && <div className="answer-card">
      <p role="status">{outcome.prompt}</p>
      <button type="button" className="text-button" onClick={onEdit}>Enter an address</button>
    </div>}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry building lookup</button>
    </div>}
    {outcome.kind === 'unsupported' && <p className="inline-note" role="status">{outcome.message}</p>}
    {location && <div className={overview ? 'housing-overview' : undefined}>
      {result && <HpdRecords result={result} onChoose={onChoose} compact={Boolean(overview)} />}
      {overview && !result && <p role="alert">HPD records couldn’t load. <button className="text-button" type="button" onClick={onRetry}>Retry lookup</button></p>}
      {registration && <div><RentRegistration result={registration} onEdit={onEdit} compact={Boolean(overview)} /></div>}
      {overview && !registration && <p role="alert">Rent registrations couldn’t load. <button className="text-button" type="button" onClick={onRetry}>Retry lookup</button></p>}
    </div>}
    {location && <HousingLinks current={overview ? 'overview' : registration ? 'rent' : 'hpd'} location={location} onExplore={onExplore} />}
    {location && (building || registration) && <BuildingMap location={location} />}
    {outcome.kind !== 'loading' && outcome.kind !== 'permits' && outcome.kind !== 'shared-permit' && <ReplyActions onNewQuestion={onNewQuestion} share={location && (building || registration) && result?.kind !== 'ambiguous' ? {
      replay: { area: 'building-records', question: shareDraft.replace('[NYC address]', location.label),
        place: location, buildingId: building?.id },
      withoutAddress: { area: 'building-records', question: shareDraft, edit: true },
    } : undefined} />}
  </section>;
}
