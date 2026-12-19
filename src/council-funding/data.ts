import { containsPoint, nearBoundary } from '../boundaries/geometry';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { councilSchedulePdf, matchesFundingTopic, type CouncilFundingQuery } from './query';
import snapshotUrl from './fy27-awards.json.gz?url';

export type CouncilAward = [id: string, district: number, recipient: string, amount: number, agency: string, purpose: string, page: number];
export type CouncilFundingSnapshot = { schema: 1; year: 2027; awards: CouncilAward[] };
export type CouncilFundingResult = {
  kind: 'council-funding'; request: CouncilFundingQuery; district: number; awards: CouncilAward[];
} | { kind: 'council-funding-place'; message: string };

const snapshot = retryableSnapshot(async () => {
  const result: CouncilFundingSnapshot = await readSnapshotJSON(snapshotUrl);
  if (result.schema !== 1 || result.year !== 2027 || !Array.isArray(result.awards)) {
    throw new Error('Invalid Council funding snapshot');
  }
  return result;
});

export const councilAwardSource = (award: CouncilAward) => `${councilSchedulePdf}#page=${award[6]}`;

export function councilFundingDistrict(boundaries: BoundarySnapshot, point: NonNullable<CouncilFundingQuery['location']>['point']) {
  const districts = boundaries.layers.find(layer => layer.id === 'council')?.regions ?? [];
  if (districts.some(district => nearBoundary(district, point))) return;
  const matches = districts.filter(district => containsPoint(district, point));
  return matches.length === 1 ? Number(matches[0].id) : undefined;
}

export function filterCouncilAwards(awards: CouncilAward[], district: number, { agency, topic }: CouncilFundingQuery) {
  return awards.filter(row => row[1] === district && (!agency || row[4] === agency || row[4].split('/').includes(agency))
    && (!topic || matchesFundingTopic(`${row[2]} ${row[5]}`, topic)));
}

export async function searchCouncilFunding(request: CouncilFundingQuery): Promise<CouncilFundingResult> {
  const addressDistrict = request.location
    ? councilFundingDistrict(await loadLocalMapBoundaries(), request.location.point) : undefined;
  if (request.location && !addressDistrict) return {
    kind: 'council-funding-place', message: 'I couldn’t verify one Council district for that address. Try the district number or Council member.',
  };
  if (addressDistrict && request.district && addressDistrict !== request.district) return {
    kind: 'council-funding-place', message: `The address maps to Council District ${addressDistrict}. Which district should I check?`,
  };
  const district = addressDistrict ?? request.district;
  if (!district) return { kind: 'council-funding-place', message: 'Enter a NYC street address, Council district, or Council member.' };
  return {
    kind: 'council-funding', request, district,
    awards: filterCouncilAwards((await snapshot()).awards, district, request),
  };
}
