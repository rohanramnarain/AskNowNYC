import { LockKeyhole } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import './composer-suggestions.css';

export function ComposerSuggestionList({ label, announcement, listId, optionId, active, options, choose }: {
  label: string; announcement: string; listId: string; optionId: (index: number) => string; active: number;
  options: readonly { key: string; content: ReactNode }[]; choose: (index: number) => void;
}) {
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (active < 0) return;
    (list.current?.children[active] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [active, options.length]);

  return <>
    <span className="composer-suggestion-announcement" role="status" aria-live="polite">{options.length ? announcement : ''}</span>
    {options.length > 0 && <div className="composer-suggestions">
      <div className="composer-suggestions-heading"><span>{label}</span><span><LockKeyhole size={13} aria-hidden="true" />On device</span></div>
      <ul id={listId} ref={list} role="listbox" aria-label={label} className="composer-suggestion-list">
        {options.map((option, index) => <li key={option.key} id={optionId(index)} role="option" aria-selected={active === index}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>{option.content}</li>)}
      </ul>
    </div>}
  </>;
}
