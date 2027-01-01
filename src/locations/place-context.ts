import type { MapLocation } from '../addresses/types';
import type { BoundaryLayerId, BoundaryResult } from '../boundaries/types';
import type { ActivityCategory, NeighborhoodFilters, NeighborhoodResult } from '../neighborhood/types';

export type PlaceOrigin = 'device' | 'selected' | 'resolved' | 'mapped';

export interface PlaceDistrict {
  id: string;
  layer: BoundaryLayerId;
  label: string;
  source: 'boundaries' | 'slam';
  url: string;
  date: string;
}

export interface PlaceContext {
  label: string;
  location?: MapLocation;
  origin: PlaceOrigin;
  area?: 'boundaries' | 'neighborhood' | 'urban-heat';
  districts: PlaceDistrict[];
  neighborhoodDistrictId?: string;
  filters?: NeighborhoodFilters;
}

const sameAddress = /\b(?:same (?:address|place)|that address)\b/i;
const previousYear = /\blast year\b/i;
const standalone = /^(?:(?:and|(?:how|what) about)\s+)?(?:(?:at|near|around)\s+)?(?:the\s+)?(?:same (?:address|place)|that address|last year)[.!?]*$/i;
const nycYear = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'America/New_York' });

export function placeFollowUp(question: string) {
  return { reusePlace: sameAddress.test(question), lastYear: previousYear.test(question), bare: standalone.test(question.trim()) };
}

export function lastCalendarYear(now = new Date()) {
  return Number(nycYear.format(now)) - 1;
}

function samePoint(left: MapLocation | undefined, right: MapLocation) {
  return left?.point[0] === right.point[0] && left.point[1] === right.point[1];
}

export function inheritNeighborhoodFilters(place: PlaceContext | undefined, location?: MapLocation) {
  return !location || samePoint(place?.location, location) ? place?.filters : undefined;
}

export function retainLocation(previous: PlaceContext | undefined, location: MapLocation, origin: PlaceOrigin): PlaceContext {
  if (previous && samePoint(previous.location, location)) {
    return { ...previous, label: location.label, location, origin: origin === 'mapped' ? previous.origin : origin };
  }
  return { label: location.label, location, origin, districts: [] };
}

export function acceptBoundaryPlace(previous: PlaceContext | undefined, result: BoundaryResult): PlaceContext | undefined {
  const assignments = result.matches ?? (result.regionId ? [{ layerId: result.layerId, regionId: result.regionId }] : []);
  const districts = assignments.flatMap(({ layerId, regionId }): PlaceDistrict[] => {
    const layer = result.snapshot.layers.find(item => item.id === layerId);
    const region = layer?.regions.find(item => item.id === regionId);
    return layer && region ? [{ id: regionId, layer: layerId, label: region.name, source: 'boundaries',
      url: layer.sourceUrl, date: layer.sourceDate ?? result.snapshot.snapshotDate }] : [];
  });
  if (result.kind === 'address' && result.point) {
    const next = retainLocation(previous, { label: result.title, point: result.point }, 'mapped');
    return { ...next, area: 'boundaries', districts: [...districts, ...next.districts.filter(item => item.source === 'slam')] };
  }
  if (result.kind === 'region') return { label: result.title, origin: 'mapped', area: 'boundaries', districts };
  return result.kind === 'overview' ? undefined : previous;
}

export function acceptNeighborhoodPlace(previous: PlaceContext | undefined, result: NeighborhoodResult): PlaceContext | undefined {
  const district = result.district;
  const districts: PlaceDistrict[] = district && result.snapshotDate ? [{ id: district.id, layer: 'community', label: district.name, source: 'slam',
    url: district.url, date: result.snapshotDate }] : [];
  const details = { area: 'neighborhood' as const, neighborhoodDistrictId: district?.id, filters: result.filters };
  if (result.kind === 'address' && result.location) {
    const next = retainLocation(previous, result.location, 'mapped');
    return { ...next, ...details, districts: [...next.districts.filter(item => item.source === 'boundaries'), ...districts] };
  }
  if (result.kind === 'district' && district) {
    return { label: result.title, origin: 'mapped', ...details, districts };
  }
  return previous;
}

export function selectPlaceCategory(place: PlaceContext | undefined, category: ActivityCategory | 'all', applied?: NeighborhoodFilters) {
  if (!place?.filters) return place;
  const categories = category === 'all' ? applied?.categories ?? place.filters.categories
    : { value: [category], origin: 'selected' as const };
  return { ...place, filters: { ...place.filters, categories } };
}
