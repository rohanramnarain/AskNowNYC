import { BookOpen, Building2, ClipboardList, HardHat, KeyRound } from 'lucide-react';
import type { MapLocation } from '../addresses/types';
import { tenantTopics, type ExploreHousing } from './query';

const views = [
  { id: 'overview', label: 'Housing overview', Icon: Building2 },
  { id: 'hpd', label: 'HPD records', Icon: ClipboardList },
  { id: 'rent', label: 'Rent stabilization', Icon: KeyRound },
  { id: 'permits', label: 'Permit history', Icon: HardHat },
] as const;

export function HousingLinks({ location, current, activeQuestion, onExplore }: {
  location: MapLocation; current: typeof views[number]['id'] | 'law'; activeQuestion?: string; onExplore: ExploreHousing;
}) {
  return <section className="housing-links" aria-label={`Housing at ${location.label}`}>
    <div className="housing-views">
      {views.filter(view => view.id !== current)
        .map(({ id, label, Icon }) => <button className="map-result-action" key={id} type="button"
          aria-label={id === 'rent' ? 'Check rent stabilization at this address' : label}
          onClick={() => onExplore(id, location)}>
          <Icon size={16} aria-hidden="true" />{label}
        </button>)}
    </div>
    <h3><BookOpen size={18} aria-hidden="true" />Tenant rights</h3>
    <p>These NYC rules are general. The records for {location.label} can’t establish conditions in your apartment.</p>
    <div className="housing-topics">
      {tenantTopics.map(topic => <button key={topic.label} type="button"
        aria-current={activeQuestion === topic.question ? 'true' : undefined}
        disabled={activeQuestion === topic.question} onClick={() => onExplore(topic, location)}>{topic.label}</button>)}
    </div>
  </section>;
}
