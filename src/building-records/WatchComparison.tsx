import { useEffect, useRef, useState } from 'react';
import { checkWatchChanges } from './client';
import { markWatchReviewed, sameReview, saveWatchCheck, type WatchEntry } from './watchlist';
import type { WatchComparison as Comparison } from './watch-changes';

const snapshotDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const checkDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export function WatchComparison({ expected, current, label, onBack, onReview }: {
  expected: WatchEntry;
  current: WatchEntry | undefined;
  label: string;
  onBack: () => void;
  onReview: (save: () => Promise<unknown>) => Promise<boolean>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Comparison>();
  const [checkedAt, setCheckedAt] = useState(expected.lastCheckedAt);
  const [checkError, setCheckError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let active = true;
    void checkWatchChanges(expected).catch((): Comparison => ({
      kind: 'unavailable', message: 'The building check couldn’t finish. Try again.',
    })).then(async comparison => {
      if (!active) return;
      if (comparison.kind === 'same' || comparison.kind === 'compared') {
        const time = new Date().toISOString();
        try {
          await saveWatchCheck(expected, time);
          if (active) setCheckedAt(time);
        } catch {
          if (active) setCheckError(true);
        }
      }
      if (active) setResult(comparison);
    });
    return () => { active = false; };
  }, [expected, attempt]);

  const updated = !sameReview(current, expected);
  const source = result && 'source' in result ? result.source : undefined;
  const checking = result === undefined;
  const reviewedDate = snapshotDate.format(new Date(expected.date));
  const checked = checkedAt && Number.isFinite(Date.parse(checkedAt)) ? checkedAt : undefined;
  function checkAgain() {
    setCheckError(false);
    setResult(undefined);
    setAttempt(n => n + 1);
  }

  async function review() {
    if (result?.kind !== 'compared' || updated) return;
    setSaving(true);
    if (!await onReview(() => markWatchReviewed(expected, result.next))) setSaving(false);
  }

  return <section className="watch-comparison" aria-label="Building changes">
    <button type="button" className="text-button" onClick={onBack} disabled={saving}>Back to watchlist</button>
    <h3 ref={heading} tabIndex={-1}>{label}</h3>
    <dl className="watch-dates">
      <div><dt>Reviewed snapshot</dt><dd><time dateTime={expected.date}>{reviewedDate}</time></dd></div>
      {source && <div><dt>Latest available snapshot</dt><dd><time dateTime={source.date}>{snapshotDate.format(new Date(source.date))}</time></dd></div>}
    </dl>
    <p className="watch-checked">Last checked {checked ? <time dateTime={checked}>{checkDate.format(new Date(checked))}</time> : '— no completed check yet'}</p>
    {updated ? <p role="status">Your saved entry changed. Return to the watchlist to open it again.</p> : <>
      {checking && <p role="status">Checking the citywide snapshot…</p>}
      {result?.kind === 'same' && <p role="status">No newer snapshot is available yet.</p>}
      {result?.kind === 'offline' && <p role="status">You’re offline. Your reviewed snapshot is saved here. Reconnect to check for newer records.</p>}
      {result?.kind === 'unavailable' && <p role="status">{result.message}</p>}
      {result?.kind === 'compared' && (result.changes.length ? <>
        <p role="status">{result.changes.length} {result.changes.length === 1 ? 'update' : 'updates'} since your reviewed snapshot.</p>
        <ul className="watch-changes">
          {result.changes.map((change, i) => <li key={i}>
            <strong>{change.title}</strong>
            {change.record && <p>{change.record}</p>}
            <dl>{change.fields.map(field => <div key={field.label}>
              <dt>{field.label}</dt><dd>{field.before} <span aria-label="changed to">→</span> {field.after}</dd>
            </div>)}</dl>
          </li>)}
        </ul>
      </> : <p role="status">The compared fields are unchanged in the newer snapshot.</p>)}
      {checkError && <p role="alert">This browser couldn’t save the check time.</p>}
      {source && <p><a href={source.href} target="_blank" rel="noreferrer">
        {expected.source === 'dob' ? 'DOB permit snapshot' : 'HPD snapshot details'} · {source.version}
      </a></p>}
      {result?.kind === 'compared' && <p>{expected.source === 'dob'
        ? 'This compares dates, status, work types and description in published permit records.'
        : 'This compares counts by class in the published open-violation snapshots.'}</p>}
      <div className="watch-actions">
        {!checking && <button type="button" className="text-button" onClick={checkAgain} disabled={saving}>Check again</button>}
        {result?.kind === 'compared' && <button type="button" className="follow-toggle" disabled={saving}
          onClick={() => void review()}>{saving ? 'Marking reviewed…' : 'Mark reviewed'}</button>}
      </div>
    </>}
  </section>;
}
