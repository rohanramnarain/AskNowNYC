import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import { findAddressSpan, replaceAddressSpan, type AddressSpan } from './address-span';
import { suggestAddresses } from './client';
import type { AddressMatch } from './types';

type RequestState = { key: string; state: 'loading' | 'error' }
  | { key: string; state: 'done'; addresses: AddressMatch[] };

function includesAddress(question: string, match: AddressMatch) {
  const first = question.indexOf(match.label);
  if (first === -1) return false;
  const end = first + match.label.length;
  return !/[\p{L}\p{N}\p{M}\p{Pd}]$/u.test(question.slice(0, first))
    && !/^[\p{L}\p{N}\p{M}\p{Pd}]/u.test(question.slice(end))
    && question.indexOf(match.label, end) === -1;
}

export function useAddressAutocomplete(value: string, setValue: (value: string) => void, input: RefObject<HTMLTextAreaElement | null>, enabled = true) {
  const listId = useId();
  const [editing, setEditing] = useState<{ value: string; caret: number; focused: boolean }>();
  const [query, setQuery] = useState<RequestState>();
  const [active, setActive] = useState(-1);
  const [dismissed, setDismissed] = useState<string>();
  const [confirmed, setConfirmed] = useState<AddressMatch>();
  const [offered, setOffered] = useState<{ value: string; span: AddressSpan; addresses: AddressMatch[] }>();
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [indexReady, setIndexReady] = useState(false);
  const composition = useRef(false);
  const acceptedCaret = useRef<number | undefined>(undefined);
  const retryButton = useRef<HTMLButtonElement>(null);

  const offer = offered?.value === value ? offered : undefined;
  const span = offer?.span ?? (editing?.value === value ? findAddressSpan(value, editing.caret) : undefined);
  const revision = span ? `${span.start}:${span.text}:${span.end}` : undefined;
  const confirmedAddress = confirmed && includesAddress(value, confirmed) ? confirmed : undefined;
  const overlapsConfirmed = confirmedAddress && span && value.slice(span.start, span.end).includes(confirmedAddress.streetAddress)
    && value.indexOf(confirmedAddress.label) === span.start;
  const key = enabled && editing?.focused && !offer && !overlapsConfirmed && revision !== dismissed ? revision : undefined;
  const searchText = key ? span?.text : undefined;
  const shown = query && query.key === key ? query : undefined;
  const addresses = offer?.addresses ?? (shown?.state === 'done' ? shown.addresses : []);
  const questionInputActive = Boolean(editing?.focused && editing.value === value && editing.caret === value.length
    && !span && !confirmedAddress);
  const optionId = (index: number) => `${listId}-address-${index}`;

  useEffect(() => {
    if (!key || !searchText) return;
    const controller = new AbortController();
    setActive(-1);
    const timer = window.setTimeout(() => {
      setQuery({ key, state: 'loading' });
      void suggestAddresses(searchText, controller.signal).then(result => {
        if (!controller.signal.aborted) {
          setIndexReady(true);
          setQuery({ key, state: 'done', addresses: result });
        }
      }).catch(() => {
        if (!controller.signal.aborted) setQuery({ key, state: 'error' });
      });
    }, 140);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, searchText, retryAttempt]);

  useLayoutEffect(() => {
    if (acceptedCaret.current === undefined) return;
    const caret = acceptedCaret.current;
    acceptedCaret.current = undefined;
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(caret, caret);
  });

  function recordCaret(element: HTMLTextAreaElement) {
    if (!composition.current && element.selectionStart === element.selectionEnd) {
      const caret = element.selectionStart;
      setEditing(current => current?.value === element.value && current.caret === caret && current.focused
        ? current : { value: element.value, caret, focused: true });
    } else setEditing(undefined);
  }

  function leaveAutocomplete(nextFocus: EventTarget | null) {
    if (nextFocus && (nextFocus === input.current || nextFocus === retryButton.current)) return;
    if (nextFocus instanceof Element && nextFocus.closest('[data-phone-suggestions], [data-phone-clear]')) return;
    setEditing(current => current?.focused ? { ...current, focused: false } : current);
    setQuery(undefined);
    setActive(-1);
    setOffered(undefined);
  }

  function retry() {
    if (!shown || shown.state !== 'error' || !editing) return;
    acceptedCaret.current = editing.caret;
    setQuery({ key: shown.key, state: 'loading' });
    setRetryAttempt(attempt => attempt + 1);
  }

  function dismiss() {
    setDismissed(revision);
    setQuery(undefined);
    setActive(-1);
    setOffered(undefined);
  }

  function reset() {
    dismiss();
    setEditing(undefined);
    setConfirmed(undefined);
  }

  function onEdit(element: HTMLTextAreaElement) {
    setDismissed(undefined);
    setOffered(undefined);
    if (confirmed && !includesAddress(element.value, confirmed)) setConfirmed(undefined);
    recordCaret(element);
  }

  function choose(index: number) {
    const address = addresses[index];
    if (!address || !span) return;
    const replacement = replaceAddressSpan(value, span, address.label);
    if (replacement.value.length > (input.current?.maxLength ?? 500)) return;
    dismiss();
    acceptedCaret.current = replacement.caret;
    setConfirmed(address);
    setValue(replacement.value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || composition.current || event.nativeEvent.keyCode === 229) return true;
    if (event.key === 'Escape' && (key || offer)) {
      event.preventDefault();
      dismiss();
      return true;
    }
    if (!addresses.length) return false;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      setActive(current => {
        const next = current < 0 ? (event.key === 'ArrowDown' ? 0 : addresses.length - 1)
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + addresses.length) % addresses.length;
        return next;
      });
      return true;
    }
    if (event.key === 'Enter' && active >= 0 && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      choose(active);
      return true;
    }
    return false;
  }

  function showMatches(addressSpan: AddressSpan, matches: AddressMatch[]) {
    acceptedCaret.current = addressSpan.end;
    setActive(-1);
    setOffered({ value, span: addressSpan, addresses: matches });
  }

  const inputProps = {
    'aria-autocomplete': 'list' as const,
    'aria-haspopup': 'listbox' as const,
    'aria-controls': addresses.length ? listId : undefined,
    'aria-activedescendant': active >= 0 && addresses[active] ? optionId(active) : undefined,
    onFocus: (event: SyntheticEvent<HTMLTextAreaElement>) => recordCaret(event.currentTarget),
    onSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => recordCaret(event.currentTarget),
    onBlur: (event: FocusEvent<HTMLTextAreaElement>) => leaveAutocomplete(event.relatedTarget),
    onCompositionStart: () => { composition.current = true; setEditing(undefined); },
    onCompositionEnd: (event: SyntheticEvent<HTMLTextAreaElement>) => { composition.current = false; onEdit(event.currentTarget); },
  };
  return { inputProps, onEdit, onKeyDown, dismiss, reset, showMatches, confirmedAddress, span, listId, optionId, addresses, active,
    state: offer ? 'done' : shown?.state, choose, indexReady, retry, retryButton, leaveAutocomplete, questionInputActive };
}

export type AddressAutocomplete = ReturnType<typeof useAddressAutocomplete>;
