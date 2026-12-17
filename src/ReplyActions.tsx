import { Plus, Share2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { hasShareLocation, publicShareReplay, sharedQuestionUrl, type SharedQuestion, type ShareResult } from './shared-question';

export function ReplyActions({ onNewQuestion, share }: { onNewQuestion: () => void; share?: ShareResult }) {
  const copyId = useId();
  const optionsId = useId();
  const copyField = useRef<HTMLTextAreaElement>(null);
  const [sharing, setSharing] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [includeAddress, setIncludeAddress] = useState(false);
  const [feedback, setFeedback] = useState<{ payload: string; kind: 'copied' | 'manual' }>();
  const privateLocation = Boolean(share && hasShareLocation(share.replay));
  const status = feedback?.kind;

  useEffect(() => {
    if (status !== 'manual') return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [status]);

  async function shareLink(replay: SharedQuestion) {
    const url = sharedQuestionUrl(replay);
    const payload: ShareData = { title: 'AskNowNYC result', url };
    setFeedback(undefined);
    setSharing(true);
    try {
      try {
        if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(payload))) {
          await navigator.share(payload);
          return;
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }

      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(url);
          setFeedback({ payload: url, kind: 'copied' });
          return;
        } catch {
          // A browser can deny clipboard access even when the API is available.
        }
      }
      setFeedback({ payload: url, kind: 'manual' });
    } finally {
      setSharing(false);
    }
  }

  return <div className="reply-actions" lang="en">
    <button type="button" className="new-question-button" onClick={onNewQuestion}><Plus size={17} aria-hidden="true" />New question</button>
    {share && <>
      <button type="button" className="share-answer-button" disabled={sharing}
        aria-expanded={privateLocation ? optionsOpen : undefined} aria-controls={privateLocation ? optionsId : undefined}
        onClick={() => {
          if (!privateLocation) { void shareLink(share.replay); return; }
          setIncludeAddress(false);
          setFeedback(undefined);
          setOptionsOpen(!optionsOpen);
        }}>
        <Share2 size={16} aria-hidden="true" />Share
      </button>
      {privateLocation && optionsOpen && <div className="share-copy" id={optionsId}>
        <label className="share-address-option">
          <input type="checkbox" checked={includeAddress} onChange={event => { setIncludeAddress(event.target.checked); setFeedback(undefined); }} />
          Include the exact address or location
        </label>
        <p>{includeAddress ? 'Anyone with this link can see the exact location and the question.'
          : share.withoutAddress && !share.withoutAddress.edit ? 'The link opens the area result without the exact location.'
            : 'The link opens a question the recipient can complete with their own details.'}</p>
        <button type="button" className="new-question-button" disabled={sharing}
          onClick={() => { void shareLink(includeAddress ? share.replay : publicShareReplay(share)); }}>Share link</button>
      </div>}
      <p role="status" className="share-feedback">{status === 'copied' ? 'Link copied.' : ''}</p>
      {status === 'manual' && <div className="share-copy">
        <label htmlFor={copyId}>Copy this link</label>
        <textarea id={copyId} ref={copyField} readOnly value={feedback?.payload} rows={3} spellCheck={false} />
      </div>}
    </>}
  </div>;
}
