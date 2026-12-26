import { findAddressSpan } from '../../src/addresses/address-span';
import {
  capabilities, executeCapability, mapInvocation,
} from '../../src/capabilities/registry';
import { resolveComposerCapability, type ComposerSelection } from '../../src/capabilities/composer-routing';
import { isContractTimelineQuestion } from '../../src/building-records/contract-timeline';
import {
  isHousingOverviewQuestion, isPermitHistoryQuestion, isRentStabilizationQuestion, parseBuildingRecordsQuestion,
} from '../../src/building-records/query';
import { foodSnapHandoff } from '../../src/foodscape/snap';
import { placeFollowUp } from '../../src/locations/place-context';
import { parseNeighborhoodDataQuestion } from '../../src/neighborhood-data/query';

function taskFor(id: string, question: string) {
  if (id === 'building_records.hpd') {
    const subtool = isContractTimelineQuestion(question) ? 'contract-timeline'
      : isPermitHistoryQuestion(question) ? 'permits'
        : isHousingOverviewQuestion(question) ? 'housing'
          : isRentStabilizationQuestion(question) ? 'rent-stabilization' : 'hpd';
    return id + '/' + subtool;
  }
  if (id === 'foodscape.nearby') return id + (foodSnapHandoff(question) ? '/snap' : '/pantry');
  if (id === 'neighborhood_data.lookup') {
    const parsed = parseNeighborhoodDataQuestion(question);
    if (parsed.kind === 'ready') return id + '/' + parsed.parameters.kind;
    if (parsed.kind === 'clarify' && parsed.missing === 'family') return id + '/threshold';
  }
  return id;
}

// Fresh homepage, with no selected category, prior result, or inherited address.
// Mirror only App's neutral launch context and bare place follow-up wrapper.
function selectionFor(question: string): ComposerSelection {
  if (placeFollowUp(question).bare) {
    const invocation = mapInvocation('neighborhood', question);
    return { kind: 'missing', invocation, prompt: capabilities[invocation.id].requiredFacts[0].prompt };
  }
  return resolveComposerCapability(question, {
    hasAddressFragment: Boolean(findAddressSpan(question, question.length) ?? findAddressSpan(question, question.length, true)),
  });
}

export function probe(question: string) {
  const selection = selectionFor(question);
  if (selection.kind === 'invalid' || selection.kind === 'unmatched') return { kind: selection.kind, task: 'neutral' };
  if (selection.kind === 'choose') return {
    kind: selection.kind, task: 'choose', choices: selection.choices.map(item => taskFor(item.id, question)),
  };
  let dispatch: string | undefined;
  if (selection.kind === 'ready') {
    executeCapability(selection.invocation, {
      law: (_, id) => { dispatch = id; },
      map: area => { dispatch = area; },
      budget: () => { dispatch = 'community-budget'; },
      boardstat: () => { dispatch = 'boardstat'; },
    });
  }
  const { id } = selection.invocation;
  const parsed = id === 'building_records.hpd' ? parseBuildingRecordsQuestion(question, {}) : undefined;
  return { kind: selection.kind, task: taskFor(id, question), area: capabilities[id].area, dispatch,
    ...(parsed?.kind === 'unsupported' ? { localRefusal: parsed.message } : {}) };
}

export function inventory() {
  return Object.keys(capabilities).sort();
}

export function labels() {
  return Object.fromEntries(Object.entries(capabilities).map(([id, value]) => [id, value.label]));
}
