import type { MapLocation } from '../addresses/types';

export type UrbanHeatResult = { kind: 'unavailable'; message: string } | {
  kind: 'heat';
  neighborhood: string;
  borough: string;
  point: MapLocation['point'];
  polygons: MapLocation['point'][][][];
  contextPolygons?: MapLocation['point'][][][];
  comparison: string;
  detail: string;
  source: { label: string; url: string };
  supportingSources?: { label: string; url: string }[];
  snapshotDate: string;
  datasetNote?: string;
};

export type UrbanHeatRun = { id: number; question: string } & (
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; result: UrbanHeatResult }
);
