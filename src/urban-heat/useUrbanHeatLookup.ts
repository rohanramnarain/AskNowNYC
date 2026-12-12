import { useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { lookupUrbanHeat } from './data';
import type { UrbanHeatRun } from './types';

export function useUrbanHeatLookup() {
  const [run, setRun] = useState<UrbanHeatRun>();
  const sequence = useRef(0);
  const lastRequest = useRef<{ question: string; address: MapLocation } | undefined>(undefined);

  function clear() {
    lastRequest.current = undefined;
    setRun(undefined);
  }

  function search(question: string, address?: MapLocation) {
    const id = ++sequence.current;
    lastRequest.current = address ? { question, address } : undefined;
    if (!address) {
      setRun({ id, question, state: 'ready', result: { kind: 'unavailable',
        message: 'I couldn’t match a NYC street address. Enter a house number and street, then select an address suggestion.' } });
      return;
    }
    setRun({ id, question, state: 'loading' });
    void lookupUrbanHeat(address).then(result => {
      setRun(current => current?.id === id ? { id, question, state: 'ready', result } : current);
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
