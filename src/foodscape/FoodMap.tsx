import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { foodRadiusMiles, type FoodResult } from './data';

export function FoodMap({ result, label, selected }: { result: FoodResult; label: string; selected?: number }) {
  const center = result.request.area.kind === 'address' ? result.request.area.location.point : undefined;
  return <LocalResultsMap boundaries={result.boundaries} region={result.region} center={center} radius={foodRadiusMiles}
    label={`Food help map for ${label}`} descriptionText="The numbered sites match the location list below the map."
    markers={result.shown.map(({ site, matching }) => ({ ...site, unknown: !matching.length }))}
    selected={selected} />;
}
