// @vitest-environment happy-dom
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddressSuggestions } from './AddressSuggestions';
import { suggestAddresses } from './client';
import type { AddressMatch } from './types';
import { useAddressAutocomplete } from './useAddressAutocomplete';

vi.mock('./client', () => ({ suggestAddresses: vi.fn() }));

const greenwich: AddressMatch = { label: '375 Greenwich St, Manhattan 10013', streetAddress: '375 Greenwich St',
  borough: 'Manhattan', zip: '10013', point: [-74.01026, 40.71963] };
const queens: AddressMatch = { label: '90-10 Queens Blvd, Queens 11373', streetAddress: '90-10 Queens Blvd',
  borough: 'Queens', zip: '11373', point: [-73.872, 40.733] };

function Composer({ onSubmit }: { onSubmit: (addressFragment?: string) => void }) {
  const [question, setQuestion] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const autocomplete = useAddressAutocomplete(question, setQuestion, input);
  return <form onSubmit={event => { event.preventDefault(); onSubmit(autocomplete.span?.text); }}>
    <textarea {...autocomplete.inputProps} value={question} ref={input} maxLength={500} onChange={event => {
      setQuestion(event.currentTarget.value);
      autocomplete.onEdit(event.currentTarget);
    }} onKeyDown={event => {
      if (!autocomplete.onKeyDown(event) && event.key === 'Enter') event.currentTarget.form?.requestSubmit();
    }} />
    <AddressSuggestions autocomplete={autocomplete} />
    <output>{autocomplete.confirmedAddress?.label}</output>
    <button type="submit">Search nearby</button>
  </form>;
}

describe('address suggestion controls', () => {
  let root: Root;
  let host: HTMLDivElement;
  let input: HTMLTextAreaElement;
  const submit = vi.fn();

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    vi.mocked(suggestAddresses).mockReset();
    submit.mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(() => root.render(<Composer onSubmit={submit} />));
    input = host.querySelector('textarea')!;
  });

  afterEach(async () => {
    await act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function edit(value: string, caret = value.length) {
    await act(() => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
      input.setSelectionRange(caret, caret);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  const key = (key: string) => act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
  const advance = () => act(async () => { await vi.advanceTimersByTimeAsync(150); });

  it('fills only the active span with the keyboard and leaves submission to the user', async () => {
    vi.mocked(suggestAddresses).mockResolvedValue([greenwich]);
    const question = 'What is licensed around 375 Greenw?';
    await edit(question, question.length - 1);
    await advance();
    expect(vi.mocked(suggestAddresses).mock.calls[0][0]).toBe('375 Greenw');
    const option = host.querySelector<HTMLElement>('[role="option"]')!;
    await key('ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBe(option.id);
    await key('Enter');
    expect(input.value).toBe(`What is licensed around ${greenwich.label}?`);
    expect(host.querySelector('output')?.textContent).toBe(greenwich.label);
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    expect(submit).not.toHaveBeenCalled();
    await key('Enter');
    expect(submit).toHaveBeenCalledOnce();
  });

  it('discards stale responses and supports choosing a new suggestion by tapping it', async () => {
    let finishFirst: (addresses: AddressMatch[]) => void = () => undefined;
    vi.mocked(suggestAddresses).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce([queens]);
    await edit('What’s licensed near 375 Greenw');
    await advance();
    await edit('Which district covers 90-10 Quee, Queens?');
    await advance();
    await act(() => finishFirst([greenwich]));
    const option = host.querySelector<HTMLElement>('[role="option"]')!;
    expect(option.textContent).toContain(queens.streetAddress);
    expect(vi.mocked(suggestAddresses).mock.calls[0][1]?.aborted).toBe(true);
    await act(() => option.click());
    expect(input.value).toBe(`Which district covers ${queens.label}?`);
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([
    `What is licensed around ${greenwich.label}4?`,
    `What is licensed around ${greenwich.label}-5000?`,
    `What is licensed around 1${greenwich.label}?`,
    `What is licensed around 1-${greenwich.label}?`,
  ])('clears address confirmation when the address becomes part of a longer token (%s)', async changedQuestion => {
    vi.mocked(suggestAddresses).mockResolvedValue([greenwich]);
    await edit('What is licensed around 375 Greenw?');
    await advance();
    await key('ArrowDown');
    await key('Enter');
    expect(host.querySelector('output')?.textContent).toBe(greenwich.label);

    await edit(`What is licensed around (${greenwich.label})?`);
    expect(host.querySelector('output')?.textContent).toBe(greenwich.label);
    await edit(changedQuestion);
    expect(host.querySelector('output')?.textContent).toBe('');
  });

  it('retries a failed download from the keyboard without losing the address fragment', async () => {
    let failFirst: (error: Error) => void = () => undefined;
    vi.mocked(suggestAddresses).mockImplementationOnce(() => new Promise((_, reject) => { failFirst = reject; }))
      .mockResolvedValueOnce([greenwich]);
    const question = 'What is licensed around 375 Greenw, and where do I start?';
    const caret = 'What is licensed around 375 Greenw'.length;
    await edit(question, caret);
    await advance();
    expect(host.querySelector('.address-suggestion-note[role="status"]')?.textContent).toContain('Loading the NYC address index');
    await act(() => failFirst(new Error('Asset unavailable')));
    const retry = host.querySelector<HTMLButtonElement>('button[type="button"]')!;
    expect(retry.textContent).toBe('Retry address suggestions');

    await act(() => retry.focus());
    expect(retry.isConnected).toBe(true);
    expect(document.activeElement).toBe(retry);
    await act(() => retry.click());
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(question);
    expect(input.selectionStart).toBe(caret);
    await advance();
    expect(vi.mocked(suggestAddresses).mock.calls.map(call => call[0])).toEqual(['375 Greenw', '375 Greenw']);
    expect(host.querySelector('[role="option"]')?.textContent).toContain(greenwich.streetAddress);
    expect(submit).not.toHaveBeenCalled();
  });

  it('preserves a middle address fragment when the submit button takes focus', async () => {
    vi.mocked(suggestAddresses).mockResolvedValue([greenwich]);
    const left = 'What’s licensed near 375 Greenw';
    await edit(`${left} after tonight?`, left.length);
    await advance();
    expect(host.querySelector('[role="option"]')).not.toBeNull();

    const button = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(() => button.focus());
    expect(host.querySelector('[role="option"]')).toBeNull();
    await act(() => button.click());
    expect(submit).toHaveBeenCalledWith('375 Greenw');
  });

  it('preserves the rest of the question after filling a partial street in the middle', async () => {
    const broad: AddressMatch = { label: '30 Broad St, Manhattan 10004', streetAddress: '30 Broad St', borough: 'Manhattan',
      zip: '10004', point: [-74.011, 40.706] };
    vi.mocked(suggestAddresses).mockResolvedValue([broad]);
    const left = 'What’s licensed near 30 Broa';
    await edit(`${left} next weekend?`, left.length);
    await advance();

    const option = host.querySelector<HTMLElement>('[role="option"]')!;
    await act(() => option.click());
    expect(input.value).toBe(`What’s licensed near ${broad.label} next weekend?`);
    expect(submit).not.toHaveBeenCalled();
  });
});
