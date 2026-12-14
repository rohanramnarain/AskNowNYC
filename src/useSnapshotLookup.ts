import { useRef, useState } from 'react';

type Query<Parameters, Fact extends string> = { kind: 'ready'; parameters: Parameters }
  | { kind: 'clarify'; missing: Fact; prompt: string }
  | { kind: 'unsupported'; message: string };

export function useSnapshotLookup<Context, Parameters, Fact extends string, Result>({ parse, lookup, loadError }: {
  parse: (question: string, context: Context) => Query<Parameters, Fact>;
  lookup: (parameters: Parameters) => Promise<Result>;
  loadError: string | ((context: Context) => string);
}) {
  type Outcome = Result | Exclude<Query<Parameters, Fact>, { kind: 'ready' }> | { kind: 'loading' } | { kind: 'error'; message: string };
  const [run, setRun] = useState<{ id: number; question: string; context: Context; outcome: Outcome; parameters?: Parameters }>();
  const sequence = useRef(0);

  function search(question: string, context: Context, restoredParameters?: Parameters) {
    const id = ++sequence.current;
    const parsed = restoredParameters === undefined ? parse(question, context) : { kind: 'ready', parameters: restoredParameters } as const;
    if (parsed.kind !== 'ready') {
      setRun({ id, question, context, outcome: parsed });
      return;
    }
    setRun({ id, question, context, outcome: { kind: 'loading' }, parameters: parsed.parameters });
    const publish = (outcome: Outcome) => setRun(current => current?.id === id ? { ...current, outcome } : current);
    void lookup(parsed.parameters).then(publish, () => {
      publish({ kind: 'error', message: typeof loadError === 'string' ? loadError : loadError(context) });
    });
  }

  return { run, search, clear: () => setRun(undefined) };
}
