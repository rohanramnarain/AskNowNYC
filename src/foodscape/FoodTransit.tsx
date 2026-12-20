import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { searchStepFree, type StationMatch } from '../step-free/data';
import { elevatorStatus } from '../step-free/query';
import { foodCopy } from './copy';
import type { FoodSite } from './data';
import type { FoodLanguage } from './snap';

export function FoodTransit({ id, site, language }: { id: string; site: FoodSite; language: FoodLanguage }) {
  const copy = foodCopy(language);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ station: StationMatch | undefined } | 'error'>();
  useEffect(() => {
    let active = true;
    void searchStepFree({ location: { point: site.point, label: site.name }, routes: [] }).then(({ matches }) => {
      if (active) setResult({ station: matches[0] });
    }, () => {
      if (active) setResult('error');
    });
    return () => { active = false; };
  }, [site, attempt]);

  const station = result && result !== 'error' ? result.station : undefined;
  const status = station?.name ?? (result === 'error' ? copy.stationError : result ? copy.stationEmpty : copy.stationLoading);
  return <div id={id} className="food-transit" role="region" aria-label={`${copy.stationButton} · ${site.name}`}>
    <p role="status"><strong>{status}</strong></p>
    {result === 'error' && <button type="button" className="map-result-action" onClick={() => {
      setResult(undefined);
      setAttempt(count => count + 1);
    }}>{copy.retry}</button>}
    {station && <>
      <p>{copy.stationDistance(station.distance)}</p>
      <ul>{station.services.map(({ routes, departures, notes }) => <li key={`${routes.join('/')}-${departures.map(item => item.direction).join('/')}`}>
        <strong>{routes.join(' / ')}</strong> · {copy.stationDirections} {departures.map(item => item.label).join(' / ')}
        {notes && <p lang="en">{notes}</p>}
      </li>)}</ul>
      <p>{copy.stationNote}</p>
    </>}
    <a href={elevatorStatus} target="_blank" rel="noreferrer">{copy.stationStatus}<ArrowUpRight size={13} aria-hidden="true" /></a>
  </div>;
}
