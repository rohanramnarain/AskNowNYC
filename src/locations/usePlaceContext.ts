import { useCallback, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import type { BoundaryResult } from '../boundaries/types';
import type { ActivityCategory, NeighborhoodFilters, NeighborhoodResult } from '../neighborhood/types';
import { acceptBoundaryPlace, acceptNeighborhoodPlace, retainLocation, selectPlaceCategory, type PlaceContext, type PlaceOrigin } from './place-context';

export function usePlaceContext() {
  const [place, setPlace] = useState<PlaceContext>();
  const remember = useCallback((location: MapLocation, origin: PlaceOrigin) => setPlace(current => retainLocation(current, location, origin)), []);
  const rememberHeatLocation = useCallback((location: MapLocation) => setPlace(current => ({
    ...retainLocation(current, location, 'mapped'), area: 'urban-heat',
  })), []);
  const acceptBoundary = useCallback((result: BoundaryResult) => setPlace(current => acceptBoundaryPlace(current, result)), []);
  const acceptNeighborhood = useCallback((result: NeighborhoodResult) => setPlace(current => acceptNeighborhoodPlace(current, result)), []);
  const rememberCategory = useCallback((category: ActivityCategory | 'all', applied?: NeighborhoodFilters) =>
    setPlace(current => selectPlaceCategory(current, category, applied)), []);
  const clear = useCallback(() => setPlace(undefined), []);
  return { place, remember, rememberHeatLocation, acceptBoundary, acceptNeighborhood, rememberCategory, clear };
}
