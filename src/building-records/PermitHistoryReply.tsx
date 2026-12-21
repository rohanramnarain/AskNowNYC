import { ArrowUpRight, CheckCircle2, ChevronRight } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { PermitReplyActions } from './PermitReplyActions';
import { bisDataset, dobNowDataset, permitId, permitProvenance, workLabel, type Issuance, type PermitHistory, type PermitPlace } from './permit-history';
import { exactPermitHash } from './permit-record';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const format = (day: string) => dateFormat.format(new Date(day + 'T00:00:00Z'));
export { format as formatPermitDate };

function source(item: Issuance) {
  const { key } = item.record;
  const url = new URL('https://data.cityofnewyork.us/resource/' + key.source + '.json');
  if (key.source === 'rbx6-tga4') {
    url.searchParams.set('$select', 'job_filing_number,work_permit,sequence_number,tracking_number,work_type,job_description,permit_status,issued_date,expired_date');
    url.searchParams.set('work_permit', key.workPermit);
    url.searchParams.set('sequence_number', key.sequence);
    url.searchParams.set('tracking_number', key.tracking);
  } else {
    url.searchParams.set('$select', 'job__,job_doc___,permit_si_no,permit_sequence__,permit_type,permit_subtype,work_type,permit_status,issuance_date,expiration_date');
    url.searchParams.set('permit_si_no', key.permitSiNo);
  }
  return url.href;
}

export function PermitCard({ item, topic }: { item: Issuance; topic?: string }) {
  const now = item.record.key.source === 'rbx6-tga4';
  const signedOff = item.status === 'Signed-off';
  const heading = topic ? topic[0].toUpperCase() + topic.slice(1) + ' work' : workLabel(item);
  return <article className="answer-card building-record-answer permit-card">
    <div className="permit-summary" role="status">
      <h3>{heading}</h3>
      <span>{signedOff && <CheckCircle2 size={16} aria-hidden="true" />}{item.status || 'Status unlisted'}</span>
    </div>
    <p>{topic && workLabel(item) + ' · '}Filing {item.filing} · Sequence {item.sequence}</p>
    <p className="permit-dates"><span>Issued <strong>{format(item.issued)}</strong></span>
      <span>Listed expiration <strong>{item.expires ? format(item.expires) : 'Unlisted'}</strong></span></p>
    {item.description ? <details className="permit-description">
      <summary>Work description from DOB</summary><p>{item.description}</p></details>
      : <p>{now ? 'No description is available in this snapshot.' : 'BIS lists work codes only for this permit.'}</p>}
    {signedOff && <p>DOB signed off on this permit. That alone doesn’t show whether the facility is operating or all work at the building is complete.</p>}
    <a href={source(item)} target="_blank" rel="noreferrer">Open {now ? 'DOB NOW' : 'BIS'} record · {permitId(item)} <ArrowUpRight size={16} aria-hidden="true" /></a>
    <p className="hpd-handoff">Opening the City record shares the public permit ID, which identifies the building.</p>
  </article>;
}

export function PermitLocation({ place, bin, map }: { place: PermitPlace; bin: string; map: ReactNode }) {
  return <div className="permit-location">
    <p className="permit-address"><strong>{place.location?.label ?? place.address ?? 'Address unlisted'}</strong><span>BIN {bin}</span></p>
    {map || <p>I couldn’t verify a unique map location for this building.</p>}
    {map && !!place.aliases?.length && <p className="building-record-sources">DOB lists several addresses for this building. The pin marks the address above.</p>}
  </div>;
}

function History({ result, map, selected, setSelected }: {
  result: Extract<PermitHistory, { state: 'history' }>; map: ReactNode; selected?: Issuance; setSelected: (item: Issuance) => void;
}) {
  const detail = useRef<HTMLDivElement>(null);
  const count = result.jobs.reduce((total, job) => total + job.issuances.length, 0);
  const first = result.jobs[0].issuances[0];
  const topic = result.matched && result.focus && !/\d/.test(result.focus) ? result.focus : undefined;
  return <>
    <div className="permit-layout">
      <div className="permit-detail" ref={detail} tabIndex={-1}>
        {selected ? <PermitCard key={exactPermitHash(selected.record)} item={selected} topic={selected === first ? topic : undefined} />
          : <p role="status" className="answer-card">I couldn’t verify a match for “{result.focus}” in the published work types and descriptions. Other records for this building are listed below.</p>}
      </div>
      <PermitLocation place={result} bin={result.bin} map={map} />
    </div>
    <section className="permit-jobs" aria-label="Construction permit history">
      <h3>{count} permit {count === 1 ? 'issuance' : 'issuances'} · {result.jobs.length} {result.jobs.length === 1 ? 'filing' : 'filings'}</h3>
      {result.jobs.map(job => <div className="permit-job" key={job.filing}>
        {job.issuances.length > 1 && <h4>Filing {job.filing}</h4>}
        {job.issuances.map(item => <button key={exactPermitHash(item.record)} type="button" aria-pressed={selected === item}
          onClick={() => {
            setSelected(item);
            detail.current?.focus({ preventScroll: true });
            detail.current?.scrollIntoView?.({ block: 'start' });
          }}>
          <span><strong>{workLabel(item)}{item === first && topic && !workLabel(item).toLowerCase().includes(topic) ? ' · ' + topic : ''}</strong>
            <span>{permitId(item)} · Seq. {item.sequence}</span></span>
          <span><strong>{item.status || 'Status unlisted'}</strong><span>{format(item.issued)}</span></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>)}
      </div>)}
    </section>
  </>;
}

export function PermitHistoryReply({ result, map, onChoose, onEdit, onNewQuestion }: {
  result: PermitHistory; map: ReactNode; onChoose: (bin: string) => void; onEdit: () => void; onNewQuestion: () => void;
}) {
  const coverage = result.coverage.window;
  const [selected, setSelected] = useState<Issuance | undefined>(
    result.state === 'history' && (result.matched || !result.focus) ? result.jobs[0].issuances[0] : undefined);
  return <>
    {result.state === 'stale' && <p role="status" className="answer-card">
      The {format(result.coverage.date)} permit snapshot was marked stale. Check the DOB sources below for a current record.
    </p>}
    {result.state === 'empty' && <div className="answer-card">
      <p role="status">No matching permit history for {result.location.label} in this snapshot.</p>
      <p>DOB may list a different entrance. <button className="text-button" type="button" onClick={onEdit}>Try another address</button></p>
    </div>}
    {result.state === 'choose' && <div className="answer-card">
      <p role="status">Several buildings share this address or tax lot. Which building should I check?</p>
      <ul className="building-record-choices">{result.buildings.map(({ bin, label }) => <li key={bin}>
        <button type="button" onClick={() => onChoose(bin)}>{label && label + ' · '}BIN {bin}</button>
      </li>)}</ul>
    </div>}
    {result.state === 'history' && <History result={result} map={map} selected={selected} setSelected={setSelected} />}
    <div className="building-record-sources">
      <p>NYC Department of Buildings · Permits issued {format(coverage.from)} – {format(coverage.through)}. Check DOB for current status.</p>
      <p>Older active permits and separate DOB NOW electrical, elevator and limited alteration filings are outside this snapshot. After-hours variances have a separate lookup.</p>
      <div>
        <a href={dobNowDataset} target="_blank" rel="noreferrer">DOB NOW permits <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={bisDataset} target="_blank" rel="noreferrer">BIS issuance <ArrowUpRight size={14} aria-hidden="true" /></a>
        <a href={permitProvenance} target="_blank" rel="noreferrer">Snapshot coverage <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>
    <PermitReplyActions selection={selected ?? { kind: 'missing' }} onNewQuestion={onNewQuestion} />
  </>;
}
