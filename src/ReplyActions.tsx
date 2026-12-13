import { Plus, Share2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

const siteUrl = 'https://asknownyc.web.app/';

export type ShareAnswer = {
  title: string;
  text: string;
  sources?: readonly { label: string; url: string }[];
};

function shareText({ text, sources }: ShareAnswer) {
  const links = new Map<string, string>();
  for (const source of sources ?? []) {
    try {
      const url = new URL(source.url, siteUrl);
      if (url.protocol === 'https:' && !links.has(url.href)) links.set(url.href, source.label);
    } catch {
      // Skip malformed links from a snapshot.
    }
  }
  const citations = [...links].map(([url, label]) => `${label}: ${url}`).join('\n');
  return [text, citations].filter(Boolean).join('\n\n');
}

export function ReplyActions({ onNewQuestion, share }: { onNewQuestion: () => void; share?: ShareAnswer }) {
  const copyId = useId();
  const copyField = useRef<HTMLTextAreaElement>(null);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<{ payload: string; kind: 'copied' | 'manual' }>();
  const title = share ? `${share.title} · AskNowNYC` : '';
  const text = share ? shareText(share) : '';
  const copy = share ? [title, text, siteUrl].join('\n\n') : '';
  const status = copy && feedback?.payload === copy ? feedback.kind : undefined;

  useEffect(() => {
    if (status !== 'manual') return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [status]);

  async function shareAnswer() {
    const payload: ShareData = { title, text, url: siteUrl };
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
          await navigator.clipboard.writeText(copy);
          setFeedback({ payload: copy, kind: 'copied' });
          return;
        } catch {
          // A browser can deny clipboard access even when the API is available.
        }
      }
      setFeedback({ payload: copy, kind: 'manual' });
    } finally {
      setSharing(false);
    }
  }

  return <div className="reply-actions">
    <button type="button" className="new-question-button" onClick={onNewQuestion}><Plus size={17} aria-hidden="true" />New question</button>
    {share && <>
      <button type="button" className="share-answer-button" disabled={sharing} onClick={shareAnswer}>
        <Share2 size={16} aria-hidden="true" />Share
      </button>
      <p role="status" className="share-feedback">{status === 'copied' ? 'Answer copied with source links.' : ''}</p>
      {status === 'manual' && <div className="share-copy">
        <label htmlFor={copyId}>Copy this answer</label>
        <textarea id={copyId} ref={copyField} readOnly value={copy} rows={5} spellCheck={false} />
      </div>}
    </>}
  </div>;
}
