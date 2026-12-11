import { MapPin } from 'lucide-react';
import type { PlaceContext } from './place-context';
import './place-context.css';

export function PlaceContextBar({ place, onChange, onClear }: {
  place: PlaceContext;
  onChange: () => void;
  onClear: () => void;
}) {
  const year = place.filters?.period?.year;
  return <div className="place-context" role="group" aria-label="Saved place">
    <span className="place-context-current"><MapPin size={15} aria-hidden="true" />
      <span><strong>{place.label}</strong>{year && <span className="place-context-period">{year} record dates</span>}</span>
    </span>
    <span className="place-context-actions">
      <button type="button" className="text-button" onClick={onChange}>Change place</button>
      <button type="button" className="text-button" aria-label="Clear saved place" onClick={onClear}>Clear</button>
    </span>
  </div>;
}
