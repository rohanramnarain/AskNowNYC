import type { MapLocation } from '../addresses/types';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { PendingLine } from '../ai/SearchControls';

export type CapitalProjectPoint = { point: MapLocation['point']; verified: boolean; label?: string };

export function CapitalProjectMap({ points: locations, name, label, sources }: {
  points: CapitalProjectPoint[]; name: string; label: string; sources: readonly { label: string; url: string }[];
}) {
  const points = locations.slice(0, 8);
  const { boundaries, retry } = useLocalMapSnapshot(Boolean(points.length));
  const interaction = useMapPreview<string>();
  if (!points.length) return null;
  if (boundaries === null) return <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading the local map…" />;
  return <>
    <LocalResultsMap boundaries={boundaries} center={points.length === 1 ? points[0].point : undefined}
      viewPoints={points.map(entry => entry.point)} radius={0.25} interaction={interaction} showCenterPin={false}
      label={label} descriptionText="The map shows published project locations."
      markers={points.map(({ point, verified, label }, index) => ({
        id: String(index), point, name, summary: <p>{label ?? (verified ? 'Verified project site' : 'Location published by NYC Planning')}</p>,
        sources: [...sources],
      }))} />
    <p className="tracker-meta">{points[0].verified ? 'Pin at the verified library address.' :
      `Showing ${points.length} published ${points.length === 1 ? 'point' : 'points'}${locations.length > points.length ? ` of ${locations.length}` : ''}. NYC Planning locations can be approximate.`}</p>
  </>;
}
