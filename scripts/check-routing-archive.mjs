import { readdirSync, readFileSync } from 'node:fs';
import { probe } from '../evaluation/b34/router-probe';
import { grade } from './grade-routing.mjs';

// Synthetic regression cases only. Never scan private session folders.
const base = 'evaluation/b34/';
let total = 0;
const misses = [];
for (const file of readdirSync(base).filter(f => /^(pilot-150|holdout-\d{4}-\d{2}-\d{2}(-round\d+)?)\.tsv$/.test(f)).sort()) {
  const rows = readFileSync(base + file, 'utf8').trimEnd().split('\n').slice(1);
  for (const row of rows) {
    const [task, disposition, detail, draft] = row.split('\t');
    const question = draft.replace('|', '');
    const result = probe(question);
    total++;
    if (!grade({ task, disposition, detail }, result)) misses.push([file, task, result.task, question].join('\t'));
  }
}
if (misses.length) console.error(misses.join('\n'));
console.log(total - misses.length + '/' + total, 'archived routing cases passed');
if (!total || misses.length) process.exitCode = 1;
