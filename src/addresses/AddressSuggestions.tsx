import { LockKeyhole, MapPin } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { AddressAutocomplete } from './useAddressAutocomplete';
import './address-suggestions.css';

export function AddressSuggestions({ autocomplete }: { autocomplete: AddressAutocomplete }) {
  const { addresses, active, listId, optionId, state, choose, indexReady, retry, retryButton, leaveAutocomplete } = autocomplete;
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (active < 0) return;
    const option = list.current?.children[active] as HTMLElement | undefined;
    option?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [active]);

  return <>
    <span className="address-suggestion-announcement" role="status" aria-live="polite">
      {addresses.length ? `${addresses.length} NYC address suggestions. Use the arrow keys to choose.` : ''}
    </span>
    {addresses.length > 0 && <div className="address-suggestions">
      <div className="address-suggestions-heading"><span>Matching NYC addresses</span><span><LockKeyhole size={13} aria-hidden="true" />On device</span></div>
      <ul id={listId} ref={list} role="listbox" aria-label="Matching NYC addresses" className="address-suggestion-list">
        {addresses.map((address, index) => <li key={`${address.label}:${address.point.join(',')}`} id={optionId(index)} role="option"
          aria-selected={active === index} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
          <MapPin size={19} aria-hidden="true" />
          <span><strong>{address.streetAddress}</strong><small>{address.borough}{address.zip && ` ${address.zip}`}</small></span>
        </li>)}
      </ul>
    </div>}
    {state === 'loading' && <p className="address-suggestion-note" role="status">{indexReady
      ? 'Looking up NYC addresses on this device…' : 'Loading NYC addresses on this device. The first lookup downloads the address index.'}</p>}
    {state === 'error' && <div className="address-suggestion-recovery">
      <p className="address-suggestion-note" role="status">Address suggestions couldn’t load. You can still submit your question.</p>
      <button type="button" ref={retryButton} className="address-suggestion-retry" onMouseDown={event => event.preventDefault()}
        onBlur={event => leaveAutocomplete(event.relatedTarget)} onClick={retry}>Retry address suggestions</button>
    </div>}
  </>;
}
