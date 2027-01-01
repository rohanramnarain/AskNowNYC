import { Plus, Share2 } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { hasShareLocation, publicShareReplay, sharedQuestionUrl, type ShareResult } from './shared-question';

const labels = {
  en: {
    newQuestion: 'New question', share: 'Share', shareLink: 'Share link', title: 'AskNowNYC result',
    include: 'Include the exact address or location',
    exact: 'Anyone with this link can see the exact location and the question.',
    area: 'The link opens the area result without the exact location.',
    law: 'The link opens the same NYC rule without your building address.',
    draft: 'The link opens a question the recipient can complete with their own details.',
    copied: 'Link copied.', copy: 'Copy this link',
  },
  es: {
    newQuestion: 'Nueva pregunta', share: 'Compartir', shareLink: 'Compartir enlace', title: 'Resultado de AskNowNYC',
    include: 'Incluir la dirección o ubicación exacta',
    exact: 'Cualquier persona con el enlace puede ver la ubicación exacta y la pregunta.',
    area: 'El enlace abre el resultado de la zona sin la ubicación exacta.',
    law: 'El enlace abre la misma norma de NYC sin la dirección del edificio.',
    draft: 'El enlace abre una pregunta que la otra persona puede completar con sus propios datos.',
    copied: 'Enlace copiado.', copy: 'Copiar este enlace',
  },
};

export function ReplyActions({ onNewQuestion, share, shareDetails, language = 'en' }: {
  onNewQuestion: () => void; share?: ShareResult; shareDetails?: ReactNode; language?: keyof typeof labels;
}) {
  const copy = labels[language];
  const choice = share && hasShareLocation(share.replay) ? {
    label: copy.include, selected: copy.exact,
    default: share.replay.area === 'laws' && share.replay.place ? copy.law
      : share.withoutAddress && !share.withoutAddress.edit ? copy.area : copy.draft,
  } : undefined;
  return <ReplyActionButtons onNewQuestion={onNewQuestion} language={language} shareDetails={shareDetails} choice={choice}
    link={share && (optIn => sharedQuestionUrl(optIn ? share.replay : publicShareReplay(share)))} />;
}

export function ReplyActionButtons({ onNewQuestion, link, choice, shareDetails, language = 'en' }: {
  onNewQuestion: () => void;
  link?: (optIn: boolean) => string;
  choice?: { label: string; default: ReactNode; selected: ReactNode };
  shareDetails?: ReactNode;
  language?: keyof typeof labels;
}) {
  const copyId = useId();
  const optionsId = useId();
  const hintId = useId();
  const copyField = useRef<HTMLTextAreaElement>(null);
  const [sharing, setSharing] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optIn, setOptIn] = useState(false);
  const [feedback, setFeedback] = useState<{ payload: string; kind: 'copied' | 'manual' }>();
  const hasOptions = Boolean(choice || shareDetails);
  const copy = labels[language];
  const status = feedback?.kind;

  useEffect(() => {
    if (status !== 'manual') return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [status]);

  async function shareLink(url: string) {
    const payload = { title: copy.title, url };
    setFeedback(undefined);
    setSharing(true);
    try {
      try {
        if (Capacitor.getPlatform() === 'ios') {
          await Share.share(payload);
          return;
        } else if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(payload))) {
          await navigator.share(payload);
          return;
        }
      } catch (error) {
        if (error instanceof Error && (error.name === 'AbortError' || error.message === 'Share canceled')) return;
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

  return <div className="reply-actions" lang={language}>
    <button type="button" className="new-question-button" onClick={onNewQuestion}><Plus size={17} aria-hidden="true" />{copy.newQuestion}</button>
    {link && <>
      <button type="button" className="share-answer-button" disabled={sharing}
        aria-expanded={hasOptions ? optionsOpen : undefined} aria-controls={optionsOpen ? optionsId : undefined}
        onClick={() => {
          if (!hasOptions) { void shareLink(link(false)); return; }
          setOptIn(false);
          setFeedback(undefined);
          setOptionsOpen(!optionsOpen);
        }}>
        <Share2 size={16} aria-hidden="true" />{copy.share}
      </button>
      {hasOptions && optionsOpen && <div className="share-copy share-options" id={optionsId}>
        {choice && <>
          <label className="share-address-option">
            <input type="checkbox" aria-describedby={hintId} checked={optIn} disabled={sharing}
              onChange={event => { setOptIn(event.target.checked); setFeedback(undefined); }} />
            {choice.label}
          </label>
          <p id={hintId} aria-live="polite">{optIn ? choice.selected : choice.default}</p>
        </>}
        {shareDetails}
        <button type="button" className="new-question-button" disabled={sharing}
          onClick={() => { void shareLink(link(Boolean(choice) && optIn)); }}>{copy.shareLink}</button>
      </div>}
      <p role="status" className="share-feedback">{status === 'copied' ? copy.copied : ''}</p>
      {status === 'manual' && <div className="share-copy">
        <label htmlFor={copyId}>{copy.copy}</label>
        <textarea id={copyId} ref={copyField} readOnly value={feedback?.payload} rows={3} spellCheck={false} />
      </div>}
    </>}
  </div>;
}
