export function usesBundledSnapshots() {
  return import.meta.env?.MODE === 'ios';
}

export function performancePagePath() {
  // Capacitor's router sends extensionless paths to the main SPA entry.
  return usesBundledSnapshots() ? '/search-performance/index.html' : '/search-performance/';
}
