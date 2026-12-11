import { useRef, useState } from 'react';
import { loadBoardStat, lookupBoardStat } from './data';
import { parseBoardStatQuestion } from './query';
import type { BoardStatOutcome, BoardStatQueryContext } from './types';

type BoardStatRun = { id: number; question: string; context: BoardStatQueryContext; outcome: BoardStatOutcome };

export function useBoardStatLookup() {
  const [run, setRun] = useState<BoardStatRun>();
  const sequence = useRef(0);

  function search(question: string, context: BoardStatQueryContext = {}) {
    const id = ++sequence.current;
    const parsed = parseBoardStatQuestion(question, context);
    setRun({ id, question, context, outcome: parsed.kind === 'ready' ? { kind: 'loading' } : parsed });
    if (parsed.kind !== 'ready') return;
    const publish = (outcome: BoardStatOutcome) => setRun(current => current?.id === id ? { ...current, outcome } : current);
    void loadBoardStat().then(snapshot => lookupBoardStat(parsed.parameters, snapshot)).then(publish, () => {
      publish({ kind: 'error', message: 'The local 311 snapshot couldn’t load. Try again when you’re connected.' });
    });
  }

  return { run, search, clear: () => setRun(undefined) };
}
