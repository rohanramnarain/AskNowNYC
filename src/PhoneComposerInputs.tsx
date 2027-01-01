import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { CornerDownLeft, LocateFixed, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MapLocation } from './addresses/types';
import { loadLocalMapBoundaries } from './boundaries/local-map-data';
import { containsPoint } from './boundaries/geometry';

interface PhoneInputPlugin {
  locate(): Promise<{ longitude: number; latitude: number }>;
  dictate(): Promise<{ text: string }>;
  stopDictation(): Promise<void>;
  addListener(event: 'partial', handler: (result: { text: string }) => void): Promise<PluginListenerHandle>;
}
const phone = registerPlugin<PhoneInputPlugin>('PhoneInputs');

export function PhoneComposerInputs({ question, suggestion, hasPlace, onDraft, onLocation, onRecording }: {
  question: string; suggestion: string; hasPlace: boolean;
  onDraft: (text: string) => void; onLocation: (place: MapLocation) => void; onRecording: (active: boolean) => void;
}) {
  const [offerLocation, setOfferLocation] = useState(() => {
    try { return !localStorage.getItem('asknow.location-offer-seen'); } catch { return true; }
  });
  function dismissOffer() {
    setOfferLocation(false);
    try { localStorage.setItem('asknow.location-offer-seen', '1'); } catch { /* Available for this session. */ }
  }
  const [locating, setLocating] = useState(false);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);
  const active = useRef(false);
  const locatingRef = useRef(false);
  const update = useRef(onDraft);
  useEffect(() => { update.current = onDraft; }, [onDraft]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current) void phone.stopDictation().catch(() => {});
    };
  }, []);

  async function locate() {
    if (locatingRef.current) return;
    dismissOffer();
    locatingRef.current = true;
    setLocating(true);
    setNotice('Finding your location…');
    try {
      const fix = await phone.locate();
      const point: [number, number] = [fix.longitude, fix.latitude];
      const boundaries = await loadLocalMapBoundaries();
      if (!mounted.current) return;
      if (!boundaries.layers.find(layer => layer.id === 'borough')?.regions.some(region => containsPoint(region, point))) {
        setNotice('This location is outside the mapped NYC boroughs. Enter an NYC address.');
        return;
      }
      onLocation({ label: 'Current location', point });
      setNotice('Location ready. Ask what’s near you.');
    } catch (error) {
      if (mounted.current) setNotice(error instanceof Error ? error.message : 'Location unavailable. Enter an address instead.');
    } finally {
      locatingRef.current = false;
      if (mounted.current) setLocating(false);
    }
  }
  async function voice() {
    if (active.current) { await phone.stopDictation().catch(() => {}); return; }
    active.current = true;
    setRecording(true);
    onRecording(true);
    setNotice('Starting dictation…');
    const prefix = question.trimEnd();
    const apply = (text: string) => {
      if (mounted.current && text.trim()) update.current((prefix ? prefix + ' ' + text.trim() : text.trim()).slice(0, 500));
    };
    let listener: PluginListenerHandle | undefined;
    try {
      listener = await phone.addListener('partial', result => apply(result.text));
      if (!mounted.current) return;
      setNotice('Dictating. Tap Stop when you’re done.');
      const result = await phone.dictate();
      apply(result.text);
      if (mounted.current) setNotice(result.text ? 'Review your question, then tap Ask.' : 'Dictation stopped.');
    } catch (error) {
      if (mounted.current) setNotice(error instanceof Error ? error.message : 'Dictation unavailable. You can still type.');
    } finally {
      active.current = false;
      if (mounted.current) { setRecording(false); onRecording(false); }
      await listener?.remove().catch(() => {});
    }
  }
  return <>
    <div className="phone-input-actions">
      {!question && <button type="button" onClick={() => onDraft(suggestion)} disabled={recording}
        aria-label="Use suggested question"><CornerDownLeft aria-hidden="true" />Use suggestion</button>}
      <button type="button" onClick={() => void voice()} aria-pressed={recording} aria-label={recording ? 'Stop dictation' : 'Dictate question'}>
        {recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}{recording ? 'Stop' : 'Dictate'}</button>
      {!offerLocation && <button type="button" onClick={() => void locate()} disabled={locating} aria-label="Use my location">
        <LocateFixed aria-hidden="true" />{locating ? 'Locating…' : hasPlace ? 'Update location' : 'Use my location'}</button>}
    </div>
    {offerLocation && !hasPlace && <div className="phone-location-offer">
      <p>Use your location for nearby NYC results?</p>
      <button type="button" onClick={() => void locate()}>Use my location</button>
      <button type="button" onClick={dismissOffer}>Not now</button>
    </div>}
    <p role="status" className="phone-input-notice">{notice}</p>
  </>;
}
