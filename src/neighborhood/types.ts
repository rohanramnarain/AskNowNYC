import type { MapLocation } from '../addresses/types';

export const activityCategories = ['liquor', 'cannabis', 'dining', 'events'] as const;
export type ActivityCategory = typeof activityCategories[number];

export interface ActivityRecord {
  id: string;
  category: ActivityCategory;
  name: string;
  status?: string;
  address?: string;
  date?: string;
  endDate?: string;
  dateLabel?: string;
  sourceUrl: string;
  sourceLabel: string;
  detail?: string;
  point?: [latitude: number, longitude: number];
  addressId?: string;
  zip?: string;
}

export interface ActivityDistrict {
  id: string;
  name: string;
  borough: string;
  number: number;
  url: string;
  records: ActivityRecord[];
}

export interface NeighborhoodSnapshot {
  schema: 1;
  snapshotDate: string;
  districts: ActivityDistrict[];
}

export type FoundActivity = ActivityRecord & { distanceMeters?: number };
export type LocationChoice = { label: string; query: string };

export interface NeighborhoodResult {
  kind: 'address' | 'district' | 'ambiguous' | 'unmatched';
  title: string;
  location?: MapLocation;
  district?: Pick<ActivityDistrict, 'id' | 'name' | 'url'>;
  coverage?: 'outside' | 'uncertain';
  otherDistrict?: string;
  snapshotDate: string;
  categories: ActivityCategory[];
  records: FoundActivity[];
  choices?: LocationChoice[];
  radiusMeters?: number;
  center?: NonNullable<ActivityRecord['point']>;
  total: number;
  counts?: Partial<Record<ActivityCategory, number>>;
}

export type NeighborhoodRun = { id: number; question: string } & (
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; result: NeighborhoodResult }
);
