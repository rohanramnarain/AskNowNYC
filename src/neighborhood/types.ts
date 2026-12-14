import type { MapLocation } from '../addresses/types';

export const activityCategories = ['liquor', 'cannabis', 'dining', 'events'] as const;
export type CityLicenseCategory = 'business' | 'dining';
export type ActivityCategory = typeof activityCategories[number] | CityLicenseCategory;

export type FilterOrigin = 'selected' | 'inherited' | 'default';

export interface NeighborhoodFilters {
  categories: { value: ActivityCategory[]; origin: FilterOrigin };
  liquor: { value: 'all' | 'pending' | 'active'; origin: FilterOrigin };
  period?: { year: number; start: string; endExclusive: string; origin: Exclude<FilterOrigin, 'default'> };
}

export interface NeighborhoodRequestFilters {
  inherited?: NeighborhoodFilters;
  year?: number;
  districtId?: string;
}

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

export interface CityLicenseSource {
  publisher: string;
  url: string;
  date: string;
}

export type CityLicenseCoverage = { state: 'unavailable' } |
  { state: 'ready'; sources: (CityLicenseSource & { category: CityLicenseCategory })[] };

export interface NeighborhoodResult {
  kind: 'address' | 'district' | 'ambiguous' | 'unmatched';
  title: string;
  detail?: string;
  location?: MapLocation;
  district?: Pick<ActivityDistrict, 'id' | 'name' | 'url'>;
  coverage?: 'outside' | 'uncertain' | 'unavailable';
  cityLicenses?: CityLicenseCoverage;
  otherDistrict?: string;
  snapshotDate?: string;
  categories: ActivityCategory[];
  filters?: NeighborhoodFilters;
  history?: 'dated-records' | 'unavailable';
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
