import { ArrowUpRight, Trees } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { ReplyActions } from '../ReplyActions';
import { cityTreeInventoryUrl, commonTreeName, treeRadiusFeet, treeSources, type StreetTree, type StreetTreeResult } from './data';
import { StreetTreeMap } from './StreetTreeMap';
import './street-trees.css';

type Outcome = StreetTreeResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const day = (value: string) => date.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
const label = (tree: StreetTree) => commonTreeName(tree.species);

function Results({ result, onNewQuestion }: { result: StreetTreeResult; onNewQuestion: () => void }) {
  const [selected, setSelected] = useState<number>();
  const active = [...result.confirmed, ...result.newer].find(tree => tree.id === selected);
  const count = result.confirmed.length;
  const newer = result.newer.length;
  const { treeUpdatedAt, spaceUpdatedAt } = result;
  return <>
    <div className="answer-card street-tree-answer">
      <p className="street-tree-scope">Within {treeRadiusFeet} feet of {result.location.label} · NYC Parks inventory</p>
      <p className="street-tree-count" role="status">{count} confirmed street {count === 1 ? 'tree' : 'trees'}</p>
      {count === 0 && <p>The NYC Parks snapshot has no confirmed street-tree records in this radius.</p>}
      {result.common.length > 0 && <ul className="street-tree-species" aria-label="Most common identified trees">{result.common.map(item =>
        <li key={item.name}><strong>{item.count}</strong> {item.name}</li>)}</ul>}
      <div className="street-tree-newer">
        <p><strong>{newer} newer {newer === 1 ? 'planting' : 'plantings'}</strong></p>
        {newer > 0 && <p>NYC Parks’ newer tree records give planting dates. The older planting-space file still lists those sites as empty, so these have a separate count and map symbol.</p>}
      </div>
    </div>
    <StreetTreeMap result={result} selected={selected} onSelect={setSelected} />
    {active && <p className="street-tree-selection" role="status"><strong>{label(active)}</strong> · {Math.round(active.feet)} ft · {active.planted
      ? `Newer planting, reported ${day(active.planted)}` : `Confirmed · reported condition ${active.condition.toLowerCase()}`} · NYC Parks ID {active.id}</p>}
    {count + newer > 0 && <details className="street-tree-list">
      <summary>Explore tree records</summary>
      {([{ title: 'Confirmed trees', rows: result.confirmed }, { title: 'Newer plantings', rows: result.newer }]).map(({ title, rows }) => rows.length > 0 &&
        <section key={title} aria-label={title}>
          <h3>{title}</h3>
          <ul>{rows.map(tree => <li key={tree.id}>
            <button type="button" aria-pressed={selected === tree.id} onClick={() => setSelected(tree.id)}>
              <strong>{label(tree)}</strong><span>{Math.round(tree.feet)} ft · {tree.planted ? `Planted ${day(tree.planted)}` : tree.condition}</span>
              <span>NYC Parks ID {tree.id}</span>
            </button>
          </li>)}</ul>
        </section>)}
    </details>}
    <div className="street-tree-sources">
      <p>Tree Points updated <time dateTime={treeUpdatedAt}>{day(treeUpdatedAt)}</time>. Planting Spaces updated <time dateTime={spaceUpdatedAt}>{day(spaceUpdatedAt)}</time>.</p>
      <ul aria-label="Street tree sources">{treeSources.map(source => <li key={source.url}>
        <a href={source.url} rel="noreferrer" target="_blank">{source.label}<ArrowUpRight size={13} aria-hidden="true" /></a>
      </li>)}</ul>
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      title: 'Street trees near you',
      text: `Within ${treeRadiusFeet} feet of the searched location, NYC Parks listed ${count} confirmed street ${count === 1 ? 'tree' : 'trees'} and ${newer} newer ${newer === 1 ? 'planting' : 'plantings'}. Tree Points updated ${day(treeUpdatedAt)}. Planting Spaces updated ${day(spaceUpdatedAt)}.`,
      sources: treeSources,
    }} />
  </>;
}

export function StreetTreeReply({ question, editedQuestion, outcome, onEdit, onNewQuestion, onRetry }: {
  question: string; editedQuestion: string; outcome: Outcome; onEdit: () => void; onNewQuestion: () => void; onRetry: () => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const element = heading.current;
    element?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!element) return;
      const rect = element.getBoundingClientRect();
      if (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight)) {
        element.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply street-tree-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Trees size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Street trees near you</h2>
    </div>
    {editedQuestion.trim() !== question && <p className="reply-question">Reply to “{question}”</p>}
    {outcome.kind === 'loading' && <PendingLine text="Checking the street-tree snapshot on this device…" />}
    {outcome.kind === 'trees' && <Results result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'trees' && outcome.kind !== 'loading' && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
      {outcome.kind === 'error' ? <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
        : <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
      <p><a href={cityTreeInventoryUrl} target="_blank" rel="noreferrer">Open NYC Parks’ citywide tree inventory</a></p>
    </div>}
    {outcome.kind !== 'loading' && outcome.kind !== 'trees' && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
