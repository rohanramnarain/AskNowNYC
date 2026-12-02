import { BookOpen, Cpu } from 'lucide-react';
import type { ModelProgress } from './protocol';
import { describeProgress, type SearchMode } from './search-mode';

export function ModePicker({ mode, unavailable, onChange }: { mode: SearchMode; unavailable: boolean; onChange: (value: SearchMode) => void }) {
  return (
    <fieldset className="mode-picker" id="local-ai" aria-describedby="mode-help">
      <legend className="sr-only">Search mode</legend>
      <label><input type="radio" name="search-mode" value="ai" checked={mode === 'ai'} disabled={unavailable} onChange={() => onChange('ai')} /><span><Cpu size={15} aria-hidden="true" />Local AI</span></label>
      <label><input type="radio" name="search-mode" value="sources" checked={mode === 'sources'} onChange={() => onChange('sources')} /><span><BookOpen size={15} aria-hidden="true" />Sources only</span></label>
    </fieldset>
  );
}

export function ReplyActivity() {
  return <span className="reply-activity" aria-hidden="true"><i /><i /><i /></span>;
}

export function PendingLine({ text }: { text: string }) {
  return <p className="pending-line" role="status"><ReplyActivity />{text}</p>;
}

export function LoadingModel({ progress, onCancel }: { progress?: ModelProgress; onCancel: () => void }) {
  const { stage, fraction, detail } = describeProgress(progress);
  const percent = fraction === undefined ? undefined : Math.floor(fraction * 100);
  return (
    <section className="answer-card loading-card" aria-labelledby="model-loading-title">
      <div className="answer-top"><h3 id="model-loading-title"><ReplyActivity />Loading local AI…</h3>
        <button className="text-button" type="button" onClick={onCancel}>Use sources only</button>
      </div>
      <div className="load-stage"><span role="status">{stage}</span><span>{detail}{detail && percent !== undefined && ' · '}{percent !== undefined && percent + '%'}</span></div>
      <progress max={1} value={fraction} aria-label={stage} />
      <p className="load-foot">You can open the legal passages while the model loads.</p>
    </section>
  );
}
