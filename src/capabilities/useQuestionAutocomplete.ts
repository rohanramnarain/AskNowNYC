import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { addressSlot, suggestQuestions, type QuestionSuggestion, type SuggestionArea } from './question-suggestions';

export function useQuestionAutocomplete(value: string, area: SuggestionArea, enabled: boolean,
  input: RefObject<HTMLTextAreaElement | null>, apply: (suggestion: QuestionSuggestion) => void) {
  const listId = useId();
  const revision = `${area}:${value}`;
  const [dismissed, setDismissed] = useState<string>();
  const [selection, setSelection] = useState<{ revision: string; index: number }>();
  const accepted = useRef<string>(undefined);
  const options = useMemo(() => enabled && dismissed !== revision ? suggestQuestions(value, area) : [], [enabled, dismissed, revision, value, area]);
  const active = selection?.revision === revision && options[selection.index] ? selection.index : -1;
  const optionId = (index: number) => `${listId}-question-${index}`;

  useLayoutEffect(() => {
    if (accepted.current !== value) return;
    accepted.current = undefined;
    const field = input.current;
    field?.focus({ preventScroll: true });
    const start = value.indexOf(addressSlot);
    if (start >= 0) field?.setSelectionRange(start, start + addressSlot.length);
    else field?.setSelectionRange(value.length, value.length);
  }, [input, value]);

  function dismiss() {
    setDismissed(revision);
    setSelection(undefined);
  }

  function reset() {
    setDismissed(undefined);
    setSelection(undefined);
  }

  function choose(index: number) {
    const suggestion = options[index];
    if (!suggestion) return;
    accepted.current = suggestion.question;
    setDismissed(`${suggestion.area}:${suggestion.question}`);
    setSelection(undefined);
    apply(suggestion);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!options.length) return false;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return true;
    }
    if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const index = active < 0 ? (direction === 1 ? 0 : options.length - 1) : (active + direction + options.length) % options.length;
      setSelection({ revision, index });
      return true;
    }
    if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      choose(active);
      return true;
    }
    return false;
  }

  return { listId, optionId, active, options, choose, dismiss, reset, onKeyDown };
}
