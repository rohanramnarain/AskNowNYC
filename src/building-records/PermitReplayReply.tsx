import type { ReactNode } from 'react';
import { formatPermitDate as format, PermitCard, PermitLocation } from './PermitHistoryReply';
import { PermitReplyActions } from './PermitReplyActions';
import { permitId, permitProvenance, permitTopic, workLabel, type Issuance } from './permit-history';
import type { PermitReplay } from './permit-replay';

const labels = {
  status: 'Status', issued: 'Issue date', expires: 'Listed expiration', workTypes: 'Work types', description: 'Work description',
};
type Field = keyof typeof labels;
type Match = Omit<Issuance, 'sequence'>;

const gaps = {
  revision: 'The dated file is unavailable or couldn’t be verified.',
  stale: 'This snapshot was marked stale.',
  'outside-coverage': 'This issue date falls outside the snapshot’s coverage.',
  missing: 'This exact issuance is missing. That alone does not establish cancellation.',
  conflict: 'The permit records disagree about the filing, building or permit details.',
  invalid: 'The permit identifier or snapshot is invalid.',
};

function value(item: Match, field: Field) {
  if (field === 'workTypes') return workLabel(item);
  const text = item[field];
  if (!text) return field === 'description' ? 'Unavailable in this snapshot' : 'Unlisted';
  return field === 'issued' || field === 'expires' ? format(text) : text;
}

function Snapshot({ title, item, citation, changed, message }: {
  title: string; item?: Match; citation?: PermitReplay['latest']; changed: Field[]; message?: string;
}) {
  const fields: Field[] = ['status', 'expires', ...changed.filter(field => field !== 'status' && field !== 'expires')];
  return <section aria-label={title} className="permit-snapshot">
    <h4>{title}</h4>
    {citation && <time dateTime={citation.date}>{format(citation.date)}</time>}
    {item && <dl>{fields.map(field => <div key={field}>
      <dt>{labels[field]}{changed.includes(field) && <strong>Changed</strong>}</dt>
      <dd>{value(item, field)}</dd>
    </div>)}</dl>}
    {message && <p>{message}</p>}
    {citation && item && <a href={citation.url} download rel="noreferrer"
      aria-label={'Download ' + title.toLowerCase() + ' citywide DOB snapshot ' + citation.version}>
      DOB snapshot · {citation.version} ({(citation.bytes / 1e6).toFixed(1)} MB)
    </a>}
  </section>;
}

function Comparison({ result, onRetry }: { result: PermitReplay; onRetry: () => void }) {
  const { comparison, archive, latest, offline } = result;
  const compared = comparison.kind === 'compared';
  const changed = compared ? comparison.changed : [];
  const original = 'before' in comparison ? comparison.before : undefined;
  const names = new Intl.ListFormat('en', { type: 'conjunction' }).format(
    changed.map((field, index) => index ? labels[field].toLowerCase() : labels[field]));
  const unavailable = comparison.kind === 'unavailable' || comparison.kind === 'invalid';
  const message = comparison.kind === 'unavailable' ? gaps[comparison.reason]
    : comparison.kind === 'invalid' ? gaps.invalid : undefined;
  const summary = unavailable ? original ? 'Only the shared record could be verified.' : 'I couldn’t verify the shared permit.'
    : !compared ? 'No newer snapshot available yet.'
    : !changed.length ? 'No changes in the five compared fields.'
    : names + ' changed.';
  return <section className="permit-comparison" aria-label="Permit comparison">
    <h3 role="status">{summary}</h3>
    {offline && <p>Using saved snapshots. Reconnect to check for a newer release.</p>}
    <div className="permit-versions">
      <Snapshot title="When shared" citation={archive} item={original} changed={changed} message={!original ? message : undefined} />
      <Snapshot title="Latest available" citation={latest} item={compared ? comparison.after : undefined} changed={changed}
        message={!original ? 'A comparison needs the original record.' : comparison.kind === 'same-snapshot'
          ? 'The shared snapshot is still the latest one available here.' : message} />
    </div>
    <p>We check status, issue date, listed expiration, work types and description. Changes between DOB snapshots may be missing.</p>
    {(unavailable || offline) && <button type="button" className="text-button" onClick={onRetry}>Retry comparison</button>}
  </section>;
}

export function PermitReplayReply({ result, map, onNewQuestion, onRetry }: {
  result: PermitReplay; map: ReactNode; onNewQuestion: () => void; onRetry: () => void;
}) {
  const { item, location, address } = result;
  const topic = item && permitTopic(item.description ?? '')?.[0];
  return <>
    {item && <p className="permit-identity"><strong>{topic ? topic[0].toUpperCase() + topic.slice(1) + ' work' : workLabel(item)}</strong>
      {' · '}{permitId(item)} · {location?.label ?? address ?? 'BIN ' + item.bin}</p>}
    <Comparison result={result} onRetry={onRetry} />
    {item && <div className="permit-layout">
      <div className="permit-detail">
        <p className="permit-address"><strong>{result.comparison.kind === 'compared' ? 'Latest available permit' : 'Shared permit'}</strong>
          <time dateTime={item.record.date}>{format(item.record.date)}</time></p>
        <PermitCard item={item} topic={topic} />
      </div>
      <PermitLocation place={result} bin={item.bin} map={map} />
    </div>}
    <div className="building-record-sources">
      <p>NYC Department of Buildings · Check DOB for current status. The shared date refers to the snapshot used by the sender.</p>
      <a href={permitProvenance} target="_blank" rel="noreferrer">Sources and snapshot coverage</a>
    </div>
    <PermitReplyActions selection={item ?? { kind: 'missing' }} onNewQuestion={onNewQuestion} />
  </>;
}
