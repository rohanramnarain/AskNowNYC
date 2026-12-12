import { useSnapshotLookup } from '../useSnapshotLookup';
import { loadCommunityBudget, lookupCommunityBudget } from './data';
import { parseCommunityBudgetQuestion } from './query';
import type { CommunityBudgetContext } from './types';

export function useCommunityBudgetLookup() {
  return useSnapshotLookup({
    parse: (question, context: CommunityBudgetContext) => parseCommunityBudgetQuestion(question, context),
    load: loadCommunityBudget,
    lookup: lookupCommunityBudget,
    loadError: 'The local budget snapshot couldn’t load. Try again when you’re connected.',
  });
}
