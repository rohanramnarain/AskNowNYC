import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from 'react';

export function useMapPreview<Id extends string | number>() {
  const detailsId = useId();
  const tooltipId = useId();
  const details = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [hovered, setHovered] = useState<Id>();
  const [focused, setFocused] = useState<Id>();
  const [selected, setSelected] = useState<Id>();
  const preview = hovered ?? focused;

  const close = useCallback(() => {
    if (details.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true });
    clearTimeout(leaveTimer.current);
    setHovered(undefined);
    setFocused(undefined);
    setSelected(undefined);
  }, []);

  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  useEffect(() => {
    if (preview === undefined && selected === undefined) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, selected, close]);

  function hoverProps(id: Id) {
    return {
      onPointerEnter(event: PointerEvent) {
        if (event.pointerType === 'touch') return;
        clearTimeout(leaveTimer.current);
        setHovered(id);
      },
      onPointerLeave(event: PointerEvent) {
        if (event.pointerType === 'touch') return;
        clearTimeout(leaveTimer.current);
        // Leave time to move from the marker into its preview.
        leaveTimer.current = setTimeout(() => setHovered(current => current === id ? undefined : current), 150);
      },
    };
  }

  function buttonProps(id: Id) {
    return {
      'aria-pressed': selected === id,
      'aria-controls': detailsId,
      'aria-describedby': preview === id && selected !== id ? tooltipId : undefined,
      onFocus(event: FocusEvent<HTMLButtonElement>) {
        if (event.currentTarget.matches(':focus-visible')) setFocused(id);
      },
      onBlur() { setFocused(current => current === id ? undefined : current); },
      onClick(event: MouseEvent<HTMLButtonElement>) {
        if (selected === id) {
          close();
        } else {
          trigger.current = event.currentTarget;
          setSelected(id);
        }
      },
    };
  }

  return { preview, selected, details, detailsId, tooltipId, hoverProps, buttonProps, close };
}
