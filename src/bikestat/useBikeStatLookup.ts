import { useEffect, useRef, useState } from 'react';
import type { BoundaryRegion } from '../boundaries/types';
import { communityDistrictLabel } from '../locations/community-districts';
import { bikeAddressDistrict, loadBikeCounts, loadBikeDistricts, loadBikeManifest, type BikeManifest, type DistrictCounts } from './data';
import { parseBikeStatQuestion, type BikeParameters, type BikeStatContext, type BikeStatQuery } from './query';

type BikeStatResult = Extract<BikeStatQuery, { kind: 'clarify' | 'unsupported' }>
  | { kind: 'confirmDistrict'; region: BoundaryRegion; label: string }
  | { kind: 'district'; region: BoundaryRegion; label: string; parameters: BikeParameters; manifest: BikeManifest; counts: DistrictCounts };

export type BikeStatRun = { id: number; question: string; context: BikeStatContext } & (
  | { state: 'loading' }
  | { state: 'ready'; result: BikeStatResult }
  | { state: 'error' }
);

export function useBikeStatLookup() {
  const [run, setRun] = useState<BikeStatRun>();
  const sequence = useRef(0);

  useEffect(() => () => { sequence.current++; }, []);

  function search(question: string, context: BikeStatContext = {}) {
    const request = { id: ++sequence.current, question, context };
    function ready(result: BikeStatResult) {
      if (sequence.current === request.id) setRun({ ...request, state: 'ready', result });
    }
    async function lookup(query: Extract<BikeStatQuery, { kind: 'ready' }>) {
      const regions = await loadBikeDistricts();
      if (sequence.current !== request.id) return;
      const region = query.useAddress && context.address ? bikeAddressDistrict(regions, context.address)
        : regions.find(candidate => candidate.id === query.parameters.districtId);
      if (!region) {
        ready({ kind: 'clarify', missing: 'district', prompt: 'I couldn’t place that address in one community district. Which borough and district number should I check?' });
        return;
      }
      const label = communityDistrictLabel(region.id) ?? region.name;
      if (query.confirmDistrict) {
        ready({ kind: 'confirmDistrict', region, label });
        return;
      }
      const [manifest, districts] = await Promise.all([loadBikeManifest(), loadBikeCounts()]);
      if (!districts[region.id]) throw new Error('Missing community district counts');
      ready({ kind: 'district', region, label, parameters: query.parameters, manifest, counts: districts[region.id] });
    }
    const query = parseBikeStatQuestion(question, context);
    if (query.kind !== 'ready') {
      ready(query);
      return;
    }
    setRun({ ...request, state: 'loading' });
    void lookup(query).catch(() => { if (sequence.current === request.id) setRun({ ...request, state: 'error' }); });
  }

  return {
    run,
    search,
    clear() { sequence.current++; setRun(undefined); },
    retry() { if (run) search(run.question, run.context); },
    clarify(detail: string) {
      if (run?.state !== 'ready' || run.result.kind !== 'clarify') return;
      search(run.question, { ...run.context, detail: { ...run.context.detail, [run.result.missing]: detail } });
    },
    acceptDistrict() {
      if (run?.state !== 'ready' || run.result.kind !== 'confirmDistrict') return;
      search(run.question, { ...run.context, acceptDistrict: true });
    },
  };
}
