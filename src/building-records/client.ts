import type { MapLocation } from '../addresses/types';
import { resolveAddresses } from '../addresses/client';
import type { BuildingRecordsResult } from './data';
import type { RentStabilizationResult } from './rent-stabilization';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { BuildingLookupResult, BuildingRequest } from './building-records.worker';
import { searchContractTimeline, type ContractRequest, type ContractTimeline } from './contract-timeline';

const lookup = createSnapshotWorkerClient<BuildingRequest, BuildingLookupResult>(
  () => new Worker(new URL('./building-records.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-building-records' }),
  'The building records lookup couldn’t load.',
);

type OverviewRequest = { lookup: 'housing'; address: MapLocation; buildingId?: number };
export type BuildingView = BuildingLookupResult | ContractTimeline | {
  kind: 'housing'; location: MapLocation; hpd?: BuildingRecordsResult; rent?: RentStabilizationResult;
};

export async function searchBuildingRecords(request: BuildingRequest['request'] | OverviewRequest | ContractRequest): Promise<BuildingView> {
  if (request.lookup === 'contract-timeline') return searchContractTimeline(request);
  if (request.lookup === 'shared-permit' || request.lookup === 'permits') {
    const result = await lookup({ request });
    if ((result.kind === 'shared-permit' || (result.kind === 'permits' && result.state === 'history')) && result.address) {
      for (const label of [result.address, ...(result.aliases ?? [])]) {
        const matches = await resolveAddresses(label).catch(() => []);
        if (matches.length === 1) {
          result.location = matches[0];
          break;
        }
      }
    }
    return result;
  }
  if (request.lookup !== 'housing') return lookup({ request });
  const { address, buildingId } = request;
  // Each snapshot has its own coverage and can be retried independently.
  const [records, registrations] = await Promise.allSettled([
    lookup({ request: { address, buildingId } }),
    lookup({ request: { address, lookup: 'rent-stabilization' } }),
  ]);
  const hpd = records.status === 'fulfilled' ? records.value : undefined;
  const rent = registrations.status === 'fulfilled' ? registrations.value : undefined;
  return {
    kind: 'housing', location: address,
    hpd: hpd && (hpd.kind === 'building' || hpd.kind === 'unmatched' || hpd.kind === 'ambiguous') ? hpd : undefined,
    rent: rent && (rent.kind === 'rent-listed' || rent.kind === 'rent-unverified') ? rent : undefined,
  };
}
