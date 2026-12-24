import { Bookmark, BookmarkCheck, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { resolveAddresses } from '../addresses/client';
import type { MapLocation } from '../addresses/types';
import { watchLabels } from './client';
import { clearWatchlist, follow, readWatchlist, unfollow, type FollowedBuilding, type FollowTarget, type WatchEntry } from './watchlist';
import { WatchComparison } from './WatchComparison';
import './watchlist.css';

const storageMessage = 'This browser couldn’t open your watchlist. Allow site storage and try again.';
const refreshEvent = 'asknownyc-watchlist-changed';

function useWatchlist() {
  const [entries, setEntries] = useState<WatchEntry[] | null>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    function reload() {
      const id = ++sequence;
      void readWatchlist().catch(() => null).then(list => {
        if (active && id === sequence) setEntries(list);
      });
    }
    reload();
    window.addEventListener(refreshEvent, reload);
    window.addEventListener('pageshow', reload);
    window.addEventListener('focus', reload);
    try {
      channel.current = new BroadcastChannel(refreshEvent);
      channel.current.onmessage = reload;
    } catch { /* Tab focus still refreshes when cross-tab messaging is disabled. */ }
    return () => {
      active = false;
      window.removeEventListener(refreshEvent, reload);
      window.removeEventListener('pageshow', reload);
      window.removeEventListener('focus', reload);
      channel.current?.close();
      channel.current = null;
    };
  }, []);

  async function update(action: () => Promise<unknown>) {
    setSaving(true);
    setError('');
    try {
      await action();
      // Notify other views to reread the database, without passing any building data.
      window.dispatchEvent(new Event(refreshEvent));
      channel.current?.postMessage(null);
      return true;
    } catch {
      setError('Couldn’t update your watchlist. Check browser storage and try again.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { entries, saving, update, error: entries === null ? storageMessage : error };
}

const snapshotDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
function summary(entry: FollowedBuilding) {
  const label = entry.source === 'dob'
    ? entry.permits.length + (entry.permits.length === 1 ? ' permit' : ' permits') : 'HPD records';
  return label + ' · Reviewed ' + snapshotDate.format(new Date(entry.date));
}

export function FollowBuilding({ target, onManage }: { target: FollowTarget; onManage: () => void }) {
  const { entries, saving, update, error } = useWatchlist();
  const saved = entries?.find(row => row.bin === target.bin);
  const Icon = saved ? BookmarkCheck : Bookmark;
  const hint = useId();
  return <div className="follow-controls">
    <button type="button" className="follow-toggle" aria-describedby={hint} disabled={!entries || saving}
      onClick={() => void update(() => saved ? unfollow(target.bin) : follow(target))}>
      <Icon size={17} aria-hidden="true" />{saved ? 'Unfollow' : 'Follow this building'}
    </button>
    <span id={hint} role="status">{saved ? 'Following · ' + summary(saved) : 'This browser only · No alerts'}</span>
    <button type="button" className="text-button" onClick={onManage}>My watchlist</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function WatchlistDialog({ onClose, onOpen }: {
  onClose: () => void;
  onOpen: (entry: FollowedBuilding, location: MapLocation) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { entries, saving, update, error } = useWatchlist();
  const [labels, setLabels] = useState<Map<string, string>>();
  const [confirm, setConfirm] = useState(false);
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<WatchEntry>();
  const title = useId();

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  // Load labels only when the user opens the list. Even if a citywide file is
  // unavailable, saved IDs, snapshot dates and deletion stay accessible.
  useEffect(() => {
    if (!entries?.length) return;
    let active = true;
    void watchLabels(entries).catch(() => new Map<string, string>()).then(result => {
      if (active) setLabels(result);
    });
    return () => { active = false; };
  }, [entries]);

  async function openEntry(entry: FollowedBuilding, label: string) {
    setOpening(true);
    setMessage('');
    const matches = await resolveAddresses(label).catch(() => []);
    if (!dialog.current?.open) return;
    setOpening(false);
    if (matches.length !== 1) {
      setMessage('I couldn’t verify this address. Try a building records search using another entrance.');
      return;
    }
    dialog.current.close();
    onOpen(entry, matches[0]);
  }

  function remove(bin?: string) {
    setConfirm(false);
    setMessage('');
    heading.current?.focus();
    void update(() => bin ? unfollow(bin) : clearWatchlist());
  }

  function backToList() {
    setSelected(undefined);
    window.dispatchEvent(new Event(refreshEvent));
    heading.current?.focus();
  }

  return <dialog ref={dialog} className="about-dialog watch-dialog" aria-labelledby={title}
    onClose={event => { if (!event.currentTarget.open) onClose(); }}>
    <div className="dialog-content">
      <div className="dialog-top">
        <h2 id={title} ref={heading} tabIndex={-1}>My watchlist</h2>
        <button className="icon-button" type="button" aria-label="Close watchlist" onClick={() => dialog.current?.close()}>
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      <p>Only in this browser. Clearing site data or losing access to this browser removes your list. No alerts or account.</p>
      {selected ? <WatchComparison expected={selected} current={entries?.find(entry => entry.bin === selected.bin)}
        label={labels?.get(selected.bin) ?? 'BIN ' + selected.bin} onBack={backToList}
        onReview={async save => {
          const success = await update(save);
          if (success) {
            setMessage('Marked reviewed.');
            backToList();
          }
          return success;
        }}
      /> : <>
        {entries === undefined && <p role="status">Opening your watchlist…</p>}
        {entries?.length === 0 && <p role="status" className="watch-empty">No buildings followed yet. Open permit history or an HPD building record and choose “Follow this building”.</p>}
        {!!entries?.length && <>
          <ul className="watch-list">
            {entries.map(entry => {
              const label = labels?.get(entry.bin);
              return <li key={entry.bin}>
                <div>
                  <strong>{label ?? 'BIN ' + entry.bin}</strong>
                  <p>{label && 'BIN ' + entry.bin + ' · '}{summary(entry)}</p>
                </div>
                <div className="watch-actions">
                  <button type="button" className="follow-toggle" disabled={opening || saving}
                    onClick={() => { setSelected(entry); setMessage(''); }}>See changes</button>
                  {label && <button type="button" className="text-button" disabled={opening || saving}
                    onClick={() => void openEntry(entry, label)}>{entry.source === 'dob' ? 'View permits' : 'View HPD records'}</button>}
                  <button type="button" className="text-button" disabled={opening || saving}
                    aria-label={'Unfollow ' + (label ?? 'BIN ' + entry.bin)} onClick={() => remove(entry.bin)}>Unfollow</button>
                </div>
              </li>;
            })}
          </ul>
          {!labels && <p role="status">Looking up names in the citywide files…</p>}
          {labels && entries.some(entry => !labels.has(entry.bin)) && <p>Some names are unavailable. You can still remove a building by its ID (BIN).</p>}
          {confirm ? <div className="watch-actions">
            <p role="alert">Remove every building and its saved records from this browser?</p>
            <button type="button" className="follow-toggle" onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" className="text-button" disabled={saving || opening} onClick={() => remove()}>Remove all buildings</button>
          </div> : <button type="button" className="text-button" disabled={saving || opening} onClick={() => setConfirm(true)}>Clear watchlist</button>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  </dialog>;
}
