export const boundaryLayerIds = ['borough', 'community', 'council', 'police', 'school'] as const;
export type BoundaryLayerId = typeof boundaryLayerIds[number];
export type BoundaryPoint = [longitude: number, latitude: number];

export interface BoundaryRegion {
  id: string;
  name: string;
  borough?: string;
  polygons: BoundaryPoint[][][];
}

export interface BoundaryLayer {
  id: BoundaryLayerId;
  label: string;
  sourceUrl: string;
  sourceDate?: string;
  regions: BoundaryRegion[];
}

export interface BoundarySnapshot {
  schema: 1;
  snapshotDate: string;
  layers: BoundaryLayer[];
}

export interface BoundaryResult {
  kind: 'region' | 'address' | 'overview' | 'unmatched' | 'ambiguous';
  title: string;
  detail?: string;
  layerId: BoundaryLayerId;
  regionId?: string;
  focusBoroughId?: string;
  point?: BoundaryPoint;
  choices?: { label: string; query: string }[];
  snapshot: BoundarySnapshot;
  matches?: { layerId: BoundaryLayerId; regionId: string }[];
}

export type BoundaryRun = { id: number; question: string } & (
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; result: BoundaryResult }
);
