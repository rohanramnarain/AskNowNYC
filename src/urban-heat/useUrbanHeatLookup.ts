import { useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { lookupUrbanHeat } from './data';
import { asksForSummerAirTemperature, isOutdoorWeatherQuestion, isOutsideHeatCoverage, outdoorHeatPlace } from './query';
import type { UrbanHeatRun } from './types';

export function useUrbanHeatLookup() {
  const [run, setRun] = useState<UrbanHeatRun>();
  const sequence = useRef(0);
  const lastRequest = useRef<{ question: string; address?: MapLocation } | undefined>(undefined);

  function clear() {
    lastRequest.current = undefined;
    setRun(undefined);
  }

  function search(question: string, address?: MapLocation) {
    const id = ++sequence.current;
    const weather = isOutdoorWeatherQuestion(question);
    const outside = isOutsideHeatCoverage(question);
    const location = address ?? outdoorHeatPlace(question);
    lastRequest.current = undefined;
    if (weather || outside || !location) {
      setRun({ id, question, state: 'ready', result: { kind: 'unavailable',
        message: outside ? 'The outdoor heat snapshot covers NYC’s five boroughs. Enter a NYC neighborhood or street address.'
          : weather ? 'Outdoor heat compares historical neighborhood exposure. Live temperatures, dated weather, and forecasts aren’t available here. For a historical comparison, ask how hot it gets in a NYC neighborhood.'
          : 'I couldn’t match that location. Enter a house number and street for address suggestions, or try a NYC neighborhood name.' } });
      return;
    }
    lastRequest.current = { question, address };
    setRun({ id, question, address, state: 'loading' });
    void lookupUrbanHeat(location, asksForSummerAirTemperature(question)).then(result => {
      setRun(current => current?.id === id ? { id, question, address, state: 'ready', result } : current);
    }, () => {
      setRun(current => current?.id === id ? { id, question, state: 'error',
        message: 'The outdoor heat data couldn’t load on this device. Try the lookup again.' } : current);
    });
  }

  function retry() {
    const request = lastRequest.current;
    if (request) search(request.question, request.address);
  }

  return { run, search, clear, retry };
}
