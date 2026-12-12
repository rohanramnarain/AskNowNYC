import { useSnapshotLookup } from '../useSnapshotLookup';
import { loadBoardStat, lookupBoardStat } from './data';
import { parseBoardStatQuestion } from './query';
import type { BoardStatQueryContext } from './types';

export function useBoardStatLookup() {
  return useSnapshotLookup({
    parse: (question, context: BoardStatQueryContext) => parseBoardStatQuestion(question, context),
    load: loadBoardStat,
    lookup: lookupBoardStat,
    loadError: 'The local 311 snapshot couldn’t load. Try again when you’re connected.',
  });
}
