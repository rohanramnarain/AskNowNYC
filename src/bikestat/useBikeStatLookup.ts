import { useEffect, useRef, useState } from 'react';
import { resolveAddresses } from '../addresses/client';
import type { MapLocation } from '../addresses/types';
import type { BoundaryRegion } from '../boundaries/types';
import { communityDistrictLabel } from '../locations/community-districts';
import { bikeAddressDistrict, loadBikeCounts, loadBikeDistricts, loadBikeManifest, type BikeManifest, type DistrictCounts } from './data';
import { bikePeriodPrompt, parseBikeStatQuestion, type BikeParameters, type BikeStatContext, type BikeStatQuery } from './query';

type BikeStatResult = Extract<BikeStatQuery, { kind: 'clarify' | 'unsupported' }>
  | { kind: 'clarify'; missing: 'period'; prompt: string }
  | { kind: 'district'; region: BoundaryRegion; label: string; parameters: BikeParameters; manifest: BikeManifest; counts: DistrictCounts;
    address?: MapLocation; neighborhood?: string };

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
      const { place, period, vehicle } = query;
      let address = 'address' in place ? place.address : undefined;
      if ('addressText' in place) {
        const matches = await resolveAddresses(place.addressText);
        if (sequence.current !== request.id) return;
        if (matches.length !== 1) {
          ready({ kind: 'clarify', missing: 'district', prompt: matches.length
            ? 'That address matches more than one place. Add the borough or ZIP code.'
            : 'I couldn’t confirm that street address. Try the full NYC address with its borough or ZIP code.' });
          return;
        }
        address = matches[0];
      }
      const regions = await loadBikeDistricts();
      if (sequence.current !== request.id) return;
      const region = 'districtId' in place ? regions.find(candidate => candidate.id === place.districtId)
        : address && bikeAddressDistrict(regions, address);
      if (!region) {
        ready({ kind: 'clarify', missing: 'district', prompt: 'I couldn’t place that location in one community district. Try another address or enter the borough and district number.' });
        return;
      }
      const label = communityDistrictLabel(region.id) ?? region.name;
      const neighborhood = 'neighborhood' in place ? place.neighborhood : undefined;
      if (!period) {
        const scope = neighborhood ? `${neighborhood} is listed in ${label}.` : address ? `That address is in ${label}.` : `I’ll check ${label}.`;
        ready({ kind: 'clarify', missing: 'period', prompt: `${scope} ${bikePeriodPrompt}` });
        return;
      }
      const [manifest, districts] = await Promise.all([loadBikeManifest(), loadBikeCounts()]);
      if (!districts[region.id]) throw new Error('Missing community district counts');
      ready({ kind: 'district', region, label, parameters: { period, vehicle }, manifest, counts: districts[region.id], address, neighborhood });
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
  };
}
