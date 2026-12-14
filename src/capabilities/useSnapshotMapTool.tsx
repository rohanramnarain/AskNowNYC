import type { MapLocation } from '../addresses/types';
import { searchFreeWifi } from '../free-wifi/data';
import { FreeWifiReply } from '../free-wifi/FreeWifiReply';
import { parseFreeWifiQuestion } from '../free-wifi/query';
import { searchRestaurants } from '../restaurants/client';
import { parseRestaurantQuestion, type RestaurantQuery } from '../restaurants/query';
import { RestaurantReply } from '../restaurants/RestaurantReply';
import { useSnapshotLookup } from '../useSnapshotLookup';
import { snapshotMapTools, type SnapshotMapArea } from './snapshot-map-tools';

type Context = { area: SnapshotMapArea; address?: MapLocation };
type Parameters = { area: 'free-wifi'; address: MapLocation } | { area: 'restaurants'; query: RestaurantQuery };

function parse(question: string, { area, address }: Context) {
  if (area === 'free-wifi') {
    const query = parseFreeWifiQuestion(question, address);
    return query.kind === 'ready' ? { kind: 'ready', parameters: { area, address: query.parameters } } as const : query;
  }
  const query = parseRestaurantQuestion(question, address);
  return query.kind === 'ready' ? { kind: 'ready', parameters: { area, query: query.parameters } } as const : query;
}

export function useSnapshotMapTool() {
  return useSnapshotLookup({ parse, lookup: async (params: Parameters) => params.area === 'free-wifi'
    ? searchFreeWifi(params.address) : searchRestaurants(params.query), loadError: ({ area }) => snapshotMapTools[area].loadError });
}

export function SnapshotMapToolReply({ run, onNewQuestion, onEdit, onRetry }: {
  run: NonNullable<ReturnType<typeof useSnapshotMapTool>['run']>;
  onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
}) {
  const { outcome, question } = run;
  const actions = { onNewQuestion, onEdit, onRetry };
  if (outcome.kind === 'wifi' || (outcome.kind !== 'restaurants' && run.context.area === 'free-wifi')) {
    return <FreeWifiReply outcome={outcome} {...actions} />;
  }
  return <RestaurantReply outcome={outcome} question={question} {...actions} />;
}
