import type { MapLocation } from '../addresses/types';
import type { SummerAirTemperature } from './temperatures';

export type UrbanHeatResult = { kind: 'unavailable'; message: string } | {
  kind: 'heat';
  neighborhood: string;
  borough: string;
  point?: MapLocation['point'];
  polygons: MapLocation['point'][][][];
  contextPolygons?: MapLocation['point'][][][];
  comparison: string;
  detail: string;
  summerTemperature?: { sample: SummerAirTemperature; source: { label: string; url: string } } | { message: string };
  source: { label: string; url: string };
  supportingSources?: { label: string; url: string }[];
  snapshotDate: string;
  datasetNote?: string;
};

export type UrbanHeatRun = { id: number; question: string; address?: MapLocation } & (
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; result: UrbanHeatResult }
);
