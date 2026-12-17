import { ArrowUpRight, Building2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import type { MapLocation } from '../addresses/types';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { hpdBuildingUrl, hpdOnline, hpdProvenanceUrl, hpdViolationsDataset } from './data';
import { buildingQuestionDraft, rentQuestionDraft } from './query';
import { askHcrUrl, publishedRentAddress, rentListingsUrl, rentProvenanceUrl, type RentStabilizationResult } from './rent-stabilization';
import type { BuildingLookupResult } from './building-records.worker';
import './building-records.css';

type Outcome = BuildingLookupResult | { kind: 'loading' } | { kind: 'clarify'; missing: 'address'; prompt: string }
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
    label={`Building location at ${location.label}`} descriptionText="The pin marks the searched street address." interaction={interaction} />;
  if (boundaries === null) return <p>The map couldn’t load. <button className="text-button" type="button" onClick={() => {
    setBoundaries(undefined); setAttempt(value => value + 1);
  }}>Retry map</button></p>;
  return <PendingLine text="Loading the local map…" />;
}

function RentRegistration({ result, onEdit }: { result: RentStabilizationResult; onEdit: () => void }) {
  return <>
    <div className="answer-card building-record-answer">
      <p className="building-record-count" role="status">{result.kind === 'rent-listed'
        ? `Listed as ${publishedRentAddress(result.listing)}`
        : 'Building listing unverified'}</p>
      <p>{result.location.label}</p>
      {result.kind === 'rent-listed' && result.listing.kind === 1 && <p>The NYC building directory confirms this address is within the published range on the same tax lot.</p>}
      {result.kind === 'rent-unverified' && (result.reason === 'conflicting-lots'
        ? <p>This address points to more than one possible tax lot or conflicts with the City’s directory. <button className="text-button" type="button" onClick={onEdit}>Try another entrance address</button></p>
        : <p>I couldn’t verify a listing for this address in the published snapshot.</p>)}
      <p className="building-record-date">{result.registrationYear} building registrations · as of {month.format(new Date(`${result.registrationsAsOf}-01`))}</p>
      {result.kind === 'rent-listed' && <a href={result.sourceUrl} target="_blank" rel="noreferrer">
        Rent Guidelines Board listing · page {result.listing.page}<ArrowUpRight size={15} aria-hidden="true" />
      </a>}
      <p>The lists cover buildings. Ask HCR for the rent history or status of a specific apartment.</p>
      <a href={askHcrUrl} target="_blank" rel="noreferrer">Ask HCR<ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
    <BuildingMap location={result.location} />
    <div className="building-record-sources">
      <div>
        <a href={rentListingsUrl} target="_blank" rel="noreferrer">Official borough lists <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={rentProvenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>
  </>;
}

export function BuildingRecordsReply({ outcome, rentLookup, onNewQuestion, onEdit, onRetry, onChoose, onRentLookup }: {
  outcome: Outcome; rentLookup: boolean; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
  onChoose: (id: number) => void; onRentLookup: (location: MapLocation) => void;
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

  const building = outcome.kind === 'building' ? outcome.building : undefined;
  const total = building?.counts.reduce((sum, count) => sum + count, 0);
  const result = outcome.kind === 'building' || outcome.kind === 'unmatched' || outcome.kind === 'ambiguous' ? outcome : undefined;
  const registration = outcome.kind === 'rent-listed' || outcome.kind === 'rent-unverified' ? outcome : undefined;
  return <section className="conversation-reply building-records-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Building2 size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Building records</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text={rentLookup ? 'Checking rent-stabilized building lists…' : 'Checking HPD records…'} />}
    {outcome.kind === 'clarify' && <div className="answer-card">
      <p role="status">{outcome.prompt}</p>
      <button type="button" className="text-button" onClick={onEdit}>Enter an address</button>
    </div>}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry building lookup</button>
    </div>}
    {outcome.kind === 'unsupported' && <p className="inline-note" role="status">{outcome.message}</p>}
    {outcome.kind === 'unmatched' && <div className="answer-card">
      <p role="status">No active HPD building record matched {outcome.location.label}.</p>
      <p>Try a different entrance or check the address directly with HPD.</p>
    </div>}
    {outcome.kind === 'ambiguous' && <div className="answer-card">
      <p role="status">HPD lists multiple buildings at this address. Which record should I check?</p>
      <ul className="building-record-choices">{outcome.choices.map(choice => <li key={choice.id}>
        <button type="button" onClick={() => onChoose(choice.id)}>
          {choice.address} · HPD building {choice.id}{choice.bin ? ` · BIN ${choice.bin}` : ''}
        </button>
      </li>)}</ul>
    </div>}
    {outcome.kind === 'building' && building && <div className="answer-card building-record-answer">
      <p className="building-record-count" role="status">{total
        ? `${total.toLocaleString('en-US')} open HPD ${total === 1 ? 'record' : 'records'}` : '0 open HPD records in this snapshot'}</p>
      <p>{building.address} · HPD building {building.id}</p>
      <p className="building-record-date">Open-violation snapshot · {date.format(new Date(outcome.violationsUpdatedAt))}</p>
      {!!total && <dl className="building-record-classes">
        {building.counts.map((count, index) => (index < 4 || count > 0) && <div key={classes[index]}>
          <dt>{classes[index]}</dt><dd>{count.toLocaleString('en-US')}</dd>
        </div>)}
      </dl>}
      <a href={hpdBuildingUrl(building.id)} target="_blank" rel="noreferrer">Check current records at HPD Online<ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>}
    {outcome.kind === 'building' && <BuildingMap location={outcome.location} />}
    {registration && <RentRegistration result={registration} onEdit={onEdit} />}
    {result && <div className="building-record-sources">
      <p>{!building && `Open-violation snapshot · ${date.format(new Date(result.violationsUpdatedAt))}. `}
        Building directory · {date.format(new Date(result.buildingsUpdatedAt))}.</p>
      {building && <p>Counts cover records HPD lists as open for the matched building. Class I covers informational notices, including some orders.</p>}
      <div>
        {!building && <a href={hpdOnline} target="_blank" rel="noreferrer">Search HPD Online <ArrowUpRight size={14} aria-hidden="true" /></a>}
        <a href={hpdViolationsDataset} target="_blank" rel="noreferrer">HPD violation data <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={hpdProvenanceUrl} target="_blank" rel="noreferrer">Snapshot provenance <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
      <button type="button" className="text-button" onClick={() => onRentLookup(result.location)}>Check rent stabilization at this address</button>
    </div>}
    {outcome.kind !== 'loading' && <ReplyActions onNewQuestion={onNewQuestion} share={outcome.kind === 'building' ? {
      replay: { area: 'building-records', question: buildingQuestionDraft.replace('[NYC address]', outcome.location.label),
        place: outcome.location, buildingId: outcome.building.id },
      withoutAddress: { area: 'building-records', question: buildingQuestionDraft, edit: true },
    } : registration ? {
      replay: { area: 'building-records', question: rentQuestionDraft.replace('[NYC address]', registration.location.label),
        place: registration.location },
      withoutAddress: { area: 'building-records', question: rentQuestionDraft, edit: true },
    } : undefined} />}
  </section>;
}
