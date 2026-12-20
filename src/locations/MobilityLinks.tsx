import { Accessibility, Armchair, ChevronRight, TrainFront } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { matchingSeats, searchPublicSeating, seatingStatus, seatingType } from '../public-seating/data';
import { seatingQuestion } from '../public-seating/query';
import { matchingRestrooms, restroomHours, searchRestrooms } from '../restrooms/data';
import { restroomQuestion } from '../restrooms/query';
import { stationQuestion } from '../step-free/query';

const destinations = [
  { area: 'step-free', label: 'Step-free stations', Icon: TrainFront },
  { area: 'restrooms', label: 'Accessible restrooms', Icon: Accessibility },
  { area: 'public-seating', label: 'Places to sit', Icon: Armchair },
] as const;
export type MobilityArea = typeof destinations[number]['area'];
export type ExploreMobility = (area: MobilityArea, location: MapLocation) => void;
const accessibleRestrooms = { wheelchair: true, changing: false };

export function isMobilityArea(area: string): area is MobilityArea {
  return destinations.some(destination => destination.area === area);
}

export function mobilityQuestion(area: MobilityArea, address: string) {
  switch (area) {
    case 'step-free': return stationQuestion(address);
    case 'restrooms': return restroomQuestion(address, accessibleRestrooms);
    case 'public-seating': return seatingQuestion(address);
  }
}

type Amenity = Exclude<MobilityArea, 'step-free'>;

async function preview(area: Amenity, location: MapLocation) {
  if (area === 'restrooms') {
    const result = await searchRestrooms({ location, filters: accessibleRestrooms });
    const first = matchingRestrooms(result.nearby, accessibleRestrooms)[0];
    return first ? `${first.site.facility_name} · ${restroomHours(first.site)}` : 'No accessible listing within half a mile';
  }
  const result = await searchPublicSeating({ location, backed: false });
  const first = result.nearby[0];
  if (!first) return 'No seating listed within half a mile';
  const backed = matchingSeats(result, true)[0];
  const nearest = `${first.label} · ${seatingType(first.subtype)} · ${seatingStatus(first.installed)}`;
  return backed && backed !== first ? `${nearest}. Backed bench listed at ${backed.label}.` : nearest;
}

function AmenityPreview({ area, location, id }: { area: Amenity; location: MapLocation; id: string }) {
  const [summary, setSummary] = useState<string>();
  useEffect(() => {
    let active = true;
    void preview(area, location).then(text => {
      if (active) setSummary(text);
    }, () => {
      if (active) setSummary('Preview unavailable. Open to retry.');
    });
    return () => { active = false; };
  }, [area, location]);
  return <span className="mobility-preview" id={id} role="status">{summary ?? 'Checking nearby listings…'}</span>;
}

export function MobilityLinks({ current, location, onExplore, showPreviews }: {
  current: MobilityArea; location: MapLocation; onExplore: ExploreMobility; showPreviews?: boolean;
}) {
  const id = useId();
  return <div className="mobility-links" role="group" aria-label={`Also near ${location.label}`}>
    <p>Also near <strong>{location.label}</strong></p>
    <div className={showPreviews ? 'mobility-previews' : undefined}>
      {destinations.filter(({ area }) => area !== current).map(({ area, label, Icon }) => {
        const previewId = showPreviews && area !== 'step-free' ? `${id}-${area}` : undefined;
        return <button key={area} type="button" className="map-result-action" aria-label={label}
          aria-describedby={previewId} onClick={() => onExplore(area, location)}>
          <Icon size={16} aria-hidden="true" />
          <span>{label}{previewId && area !== 'step-free' && <AmenityPreview id={previewId} area={area} location={location} />}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>;
      })}
    </div>
  </div>;
}
