import { MapPin } from 'lucide-react';
import { ComposerSuggestionList } from '../ComposerSuggestionList';
import type { AddressAutocomplete } from './useAddressAutocomplete';
import './address-suggestions.css';

export function AddressSuggestions({ autocomplete }: { autocomplete: AddressAutocomplete }) {
  const { addresses, active, listId, optionId, state, choose, indexReady, retry, retryButton, leaveAutocomplete } = autocomplete;
  return <>
    <ComposerSuggestionList label="Matching NYC addresses" listId={listId} optionId={optionId} active={active} choose={choose}
      announcement={`${addresses.length} NYC address suggestions. Use the arrow keys to choose.`}
      options={addresses.map(address => ({ key: `${address.label}:${address.point.join(',')}`, content: <>
        <MapPin size={19} aria-hidden="true" />
        <span><strong>{address.streetAddress}</strong><small>{address.borough}{address.zip && ` ${address.zip}`}</small></span>
      </> }))} />
    {state === 'loading' && <p className="address-suggestion-note" role="status">{indexReady
      ? 'Looking up NYC addresses on this device…' : 'Loading NYC addresses on this device. The first lookup downloads the address index.'}</p>}
    {state === 'error' && <div className="address-suggestion-recovery">
      <p className="address-suggestion-note" role="status">Address suggestions couldn’t load. You can still submit your question.</p>
      <button type="button" ref={retryButton} className="address-suggestion-retry" onMouseDown={event => event.preventDefault()}
        onBlur={event => leaveAutocomplete(event.relatedTarget)} onClick={retry}>Retry address suggestions</button>
    </div>}
  </>;
}
