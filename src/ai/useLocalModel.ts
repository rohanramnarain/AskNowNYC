import { useEffect, useState } from 'react';
import { checkLocalAI, createLocalAI, type LocalAI, type ModelProgress } from './client';

export type ModelState =
  | { status: 'idle' | 'checking' }
  | { status: 'loading'; progress?: ModelProgress }
  | { status: 'unavailable' | 'error'; reason: string }
  | { status: 'ready'; engine: LocalAI };

export function useLocalModel(requested: boolean) {
  const [capability, setCapability] = useState<Awaited<ReturnType<typeof checkLocalAI>>>();
  const [load, setLoad] = useState<ModelState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void checkLocalAI().then(result => { if (active) setCapability(result); }).catch(() => {
      if (active) setCapability({ supported: false, reason: 'This browser could not check WebGPU support.' });
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!requested || !capability?.supported) {
      setLoad({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    let engine: LocalAI | undefined;
    setLoad({ status: 'loading' });
    void createLocalAI(progress => {
      if (!controller.signal.aborted) setLoad({ status: 'loading', progress });
    }, { signal: controller.signal }).then(client => {
      if (controller.signal.aborted) { client.dispose(); return; }
      engine = client;
      setLoad({ status: 'ready', engine });
    }).catch(() => {
      if (!controller.signal.aborted) setLoad({ status: 'error', reason: 'The model could not load. Check your connection and available browser storage, then try again.' });
    });
    return () => {
      controller.abort();
      engine?.dispose();
    };
  }, [requested, capability, attempt]);

  let state: ModelState = load;
  if (!capability) state = { status: 'checking' };
  else if (!capability.supported) state = { status: 'unavailable', reason: capability.reason ?? 'WebGPU is unavailable on this device.' };
  else if (!requested) state = { status: 'idle' };
  else if (load.status === 'idle') state = { status: 'loading' };

  return { state, retry: () => setAttempt(value => value + 1) };
}
