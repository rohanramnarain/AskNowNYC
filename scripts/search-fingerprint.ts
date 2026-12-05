import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Pin both the search implementation and the package versions that produced this run.
export function searchImplementationSha256() {
  const hash = createHash('sha256');
  for (const file of ['../src/search/retrieval.ts', '../src/search/citations.ts', '../src/search/embedding.ts', '../src/ai/statutory-answers.ts', '../package-lock.json']) {
    hash.update(readFileSync(new URL(file, import.meta.url))).update('\0');
  }
  return hash.digest('hex');
}
