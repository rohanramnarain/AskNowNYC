import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AddressSpan } from '../addresses/address-span';
import { capabilities } from './registry';
import type { ComposerSelection } from './composer-routing';

type Guidance = { kind: 'matched' | 'address' | 'prompt' | 'open'; text: string };

const leadingLocation = /^(?:at|near|around|by)?$/i;
const afterLocation = /^[\s.,?!]*$/;
const boroughOnly = /^(?:the bronx|bronx|manhattan|brooklyn|queens|staten island)(?:,?\s+(?:ny|nyc))?[.?!]*$/i;

export function composerGuidance(
  draft: string, selection: ComposerSelection, address?: AddressSpan, specificTool?: string,
): Guidance | undefined {
  const question = draft.trim();
  if (!question || selection.kind === 'invalid') return;
  if (selection.kind === 'unmatched' && address && leadingLocation.test(draft.slice(0, address.start).trim()) && afterLocation.test(draft.slice(address.end))) {
    return { kind: 'address', text: 'What would you like to know about this address?' };
  }
  if (selection.kind === 'unmatched' && boroughOnly.test(question)) return { kind: 'address', text: 'What would you like to know about this borough?' };
  if (selection.kind === 'unmatched' && selection.reason) return { kind: 'prompt', text: selection.prompt };
  if (selection.kind === 'missing' || selection.kind === 'choose') return { kind: 'prompt', text: selection.prompt };
  if (selection.kind === 'unmatched' || selection.basis === 'selected-area') {
    const words = question.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    if (words < 3) return;
    return {
      kind: 'open',
      text: words >= 5 || question.endsWith('?')
        ? 'No specific NYC tool matched yet. Try another phrase or choose a tool.'
        : 'Add a little more about what you’d like to find.',
    };
  }
  const tool = capabilities[selection.invocation.id];
  return { kind: 'matched', text: specificTool ?? (tool.area === 'laws' ? 'NYC laws' : tool.label) };
}

export function ComposerGuidance({ draft, guidance }: { draft: string; guidance?: Guidance }) {
  const kind = guidance?.kind;
  const text = guidance?.text;
  const [settled, setSettled] = useState<Guidance>();
  useEffect(() => {
    if (!kind || !text) {
      setSettled(undefined);
      return;
    }
    const timer = window.setTimeout(() => setSettled({ kind, text }), kind === 'open' ? 720 : 320);
    return () => window.clearTimeout(timer);
  }, [draft, kind, text]);

  const visible = settled && settled.kind === kind && settled.text === text ? settled : undefined;
  return <p className="composer-guidance" role="status" aria-atomic="true" data-guidance={visible?.kind}>
    {visible && <>
      <Sparkles size={16} aria-hidden="true" />
      <span>{visible.kind === 'matched' && <strong>Looks like </strong>}{visible.text}</span>
    </>}
  </p>;
}
