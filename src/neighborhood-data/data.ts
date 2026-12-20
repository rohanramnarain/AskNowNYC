import { containsPoint } from '../boundaries/geometry';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import { lookupBroadband, type BroadbandResult } from './broadband';
import { internetPrivacyQuestion } from './internet-privacy';
import { atlasDataTool, boroughs, rateExample, thresholdExample, workforceExample, type Borough, type DataQuery } from './query';
import { lookupSchoolFunding, type SchoolFundingResult } from './school-funding';
import { lookupWorkforcePlacement } from './workforce-placements';

type Rate = { rate: number; marks?: string };
type Geography = 'NYC overall' | Borough;
type Snapshot = {
  version: string;
  threshold: { year: number; dollars: number; adults: number; children: number };
  rates: Record<number, (Rate | null)[]>;
};

export type NeighborhoodDataResult =
  | BroadbandResult
  | SchoolFundingResult
  | Awaited<ReturnType<typeof lookupWorkforcePlacement>>
  | { kind: 'workforce'; replay: string }
  | { kind: 'internet-privacy'; replay: string }
  | { kind: 'threshold'; year: number; dollars: number; replay: string }
  | { kind: 'rates'; year: number; rows: { area: Geography; rate: number; difference?: number }[]; replay: string; url: string; cityUrl: string }
  | { kind: 'unavailable'; message: string };

const areas: Geography[] = ['NYC overall', ...boroughs];
export const rateLabel = (value: number) => `${value.toFixed(1)}%`;

function boroughName(name: string) {
  return boroughs.find(borough => borough.toLowerCase() === name.toLowerCase().replace(/^the /, ''));
}

export async function lookupNeighborhoodData(query: DataQuery): Promise<NeighborhoodDataResult> {
  if (query.kind === 'internet-privacy') return { kind: query.kind, replay: internetPrivacyQuestion };
  if (query.kind === 'workforce') return { kind: 'workforce', replay: workforceExample };
  if (query.kind === 'placements') return lookupWorkforcePlacement(query.request);
  if (query.kind === 'broadband') return lookupBroadband(query.request);
  if (query.kind === 'school-funding') return lookupSchoolFunding(query.request);
  const { default: snapshot }: { default: Snapshot } = await import('./poverty-2024.json');
  if (query.kind === 'threshold') {
    const { year, dollars } = snapshot.threshold;
    return query.year === undefined || query.year === year ? { kind: 'threshold', year, dollars, replay: thresholdExample }
      : { kind: 'unavailable', message: `The family threshold in this snapshot is for ${year}. See Poverty Atlas for other years.` };
  }

  const years = Object.keys(snapshot.rates).map(Number).sort((a, b) => a - b);
  const year = query.year ?? years.at(-1)!;
  const values = snapshot.rates[year];
  if (!values) {
    return { kind: 'unavailable', message: `The local poverty-rate snapshot covers ${years[0]} through ${years.at(-1)}.` };
  }
  if (!values[0]) {
    return { kind: 'unavailable', message: `Poverty Atlas excluded ${year} from this series because of American Community Survey data quality. No rate is available for that year.` };
  }

  let selected = query.boroughs;
  const point = query.location?.point;
  if (point) {
    const boundaries = await loadLocalMapBoundaries();
    const region = boundaries.layers.find(layer => layer.id === 'borough')?.regions
      .find(item => containsPoint(item, point));
    const borough = region && boroughName(region.name);
    if (!borough) return { kind: 'unavailable', message: 'I couldn’t assign that address to a NYC borough. Try the borough name.' };
    selected = [borough];
  }
  const cityRate = values[0].rate;
  const rows = areas.flatMap((area, index) => {
    const entry = values[index];
    if (!entry || (area !== 'NYC overall' && !selected.includes(area))) return [];
    return [{ area, rate: entry.rate, ...(index > 0 ? { difference: Math.round((entry.rate - cityRate) * 10) / 10 } : {}) }];
  });
  if (rows.length !== selected.length + 1) {
    return { kind: 'unavailable', message: `Poverty Atlas has no comparable ${year} estimate for the selected geography in this snapshot.` };
  }
  const replay = selected.length ? rateExample.replace('the Bronx', selected.join(' and ')).replace('2024', String(year))
    : `What was the NYC citywide poverty rate in ${year}?`;
  const url = new URL(atlasDataTool);
  url.search = new URLSearchParams({ povertyIndicator: '6', population: '4', startYear: String(year), endYear: String(year) }).toString();
  const cityUrl = url.href;
  if (selected.length) url.searchParams.set('borough', selected.map(borough => boroughs.indexOf(borough) + 1).join(','));
  return { kind: 'rates', year, rows, replay, url: url.href, cityUrl };
}
