import type { ModelProgress } from './protocol';

export type SearchMode = 'ai' | 'sources';
const modeKey = 'asknownyc.search-mode';

export function readMode(): SearchMode {
  try { return localStorage.getItem(modeKey) === 'sources' ? 'sources' : 'ai'; }
  catch { return 'ai'; }
}

export function rememberMode(mode: SearchMode) {
  try { localStorage.setItem(modeKey, mode); } catch { /* Storage can be disabled. */ }
}

// A bare reference opens the law directly. A question mentioning a reference can still use AI.
export function isCitationLookup(query: string) {
  const normalized = query.trim().normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-');
  return /^(?:(?:nyc\s+)?(?:charter|(?:\d+\s+)?rcny|admin(?:istrative)?\.?\s+code)\s+)?(?:§+\s*|sections?\s+)?\d+[a-z]*(?:[.-][a-z\d]+)*(?:\s*\([a-z\d]+\))*\.?$/i.test(normalized);
}

export function describeProgress(report?: ModelProgress): { stage: string; detail?: string; fraction?: number } {
  if (!report) return { stage: 'Starting the model worker' };
  if (report.text === 'Start to fetch params') return { stage: 'Checking model files' };
  const fraction = Number.isFinite(report.progress) ? Math.max(0, Math.min(1, report.progress)) : undefined;
  const size = report.text.match(/(\d+)\s*MB\s+(?:fetched|loaded)/i)?.[1];
  if (report.text.startsWith('Fetching param cache')) return { stage: 'Downloading model files', detail: size ? size + ' MB downloaded' : undefined, fraction };
  if (report.text.startsWith('Loading model from cache')) return { stage: 'Loading cached model files', detail: size ? size + ' MB loaded' : undefined, fraction };
  if (report.text.startsWith('Loading GPU shader modules')) return { stage: 'Preparing your GPU', fraction };
  return { stage: report.text || 'Initializing local AI', fraction };
}
