import { useSnapshotLookup } from '../useSnapshotLookup';
import { loadCommunityBudget, lookupCommunityBudget } from './data';
import { parseCommunityBudgetQuestion } from './query';
import type { CommunityBudgetContext } from './types';

export function useCommunityBudgetLookup() {
  return useSnapshotLookup({
    parse: (question, context: CommunityBudgetContext) => parseCommunityBudgetQuestion(question, context),
    lookup: async parameters => lookupCommunityBudget(parameters, await loadCommunityBudget()),
    loadError: 'The local budget snapshot couldn’t load. Try again when you’re connected.',
  });
}
