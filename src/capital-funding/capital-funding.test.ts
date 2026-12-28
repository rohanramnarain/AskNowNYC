import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { resolveCapability } from '../capabilities/registry';
import { readSharedQuestion } from '../shared-question';
import asset from './asset.json';
import { capitalCitation, findCapitalProjects, type CapitalSnapshot } from './data';
import { capitalExample } from './query';
import { capitalRecordHash, readCapitalRecordHash } from './record-link';

const snapshot: CapitalSnapshot = JSON.parse(gunzipSync(readFileSync(`public/capital-funding/${asset.file}`)).toString());
const key = '2027-i-lb-cc0719-lb-d104';
const location = { label: '6802 Fort Hamilton Pkwy, Brooklyn 11219', point: [-74.0118, 40.62913] as [number, number] };

describe('Council capital funding', () => {
  it.each([
    capitalExample,
    'How much did the Council put toward renovating McKinley Park Library in FY2027?',
    'What FY27 capital funding went to McKinley Park Library?',
    'Show record LB CC0719',
  ])('finds and cites the same McKinley Park Library record for %s', question => {
    const result = findCapitalProjects(snapshot, question);
    expect(result).toMatchObject({ kind: 'capital-funding', total: 1, year: 2027, projects: [
      { key, amounts: [1000000, 0], sponsor: 'AVILÉS', pdfPage: 48, point: location.point },
    ] });
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({
      kind: 'ready', invocation: { id: 'council.capital_funding' },
    });
    if (result.kind === 'capital-funding') expect(capitalCitation(result.source, result.projects[0])).toMatch(/\.pdf#page=48$/);
  });

  it('requires verified site coordinates for a direct address answer', () => {
    const question = 'What FY2027 City capital funding is listed at ' + location.label + '?';
    expect(findCapitalProjects(snapshot, question, { address: location })).toMatchObject({
      total: 1, projects: [{ key }], siteOnly: true, siteBorough: 'Brooklyn',
    });
    expect(findCapitalProjects(snapshot, question)).toMatchObject({ kind: 'unsupported' });
    const anotherSite = { label: '360 Adams St, Brooklyn 11201', point: [-73.9898, 40.6936] as [number, number] };
    expect(findCapitalProjects(snapshot, question.replace(location.label, anotherSite.label), { address: anotherSite })).toMatchObject({
      total: 0, siteOnly: true, siteBorough: 'Brooklyn',
    });
  });

  it('keeps identically named designations separate', () => {
    const result = findCapitalProjects(snapshot, 'Show capital funding for Highlawn Library Upgrade.');
    expect(result).toMatchObject({ kind: 'capital-funding', total: 2, projects: [
      { subId: 'LB CC0766', amounts: [500000, 0] }, { subId: 'LB CC1076', amounts: [500000, 0] },
    ] });
  });

  it('uses published borough codes and honors a complete Council Sub ID', () => {
    expect(findCapitalProjects(snapshot, 'Brooklyn City capital funding')).toMatchObject({ total: 285 });
    expect(findCapitalProjects(snapshot, 'Find FY2027 Council capital funding for libraries in Queens.')).toMatchObject({
      projects: expect.arrayContaining([expect.objectContaining({ borough: 'Q' })]),
    });
    expect(findCapitalProjects(snapshot, 'Show capital funding for BPL.')).toMatchObject({
      projects: expect.arrayContaining([expect.objectContaining({ agency: 'BROOKLYN PUBLIC LIBRARY' })]),
    });
    expect(findCapitalProjects(snapshot, 'Show record ED CC0719.')).toMatchObject({ total: 0 });
    expect(findCapitalProjects(snapshot, 'Show record for CC0719.')).toMatchObject({ total: 1 });
    expect(snapshot.records.every(project => readCapitalRecordHash(capitalRecordHash(project.key)!) === project.key)).toBe(true);
  });

  it('separates out-year budget figures from actual spending and other reports', () => {
    expect(findCapitalProjects(snapshot, 'Find City capital funding in FY2028.')).toMatchObject({
      year: 2028, total: 6,
    });
    expect(findCapitalProjects(snapshot, 'What City capital funding was spent on McKinley Park Library?')).toMatchObject({ kind: 'unsupported' });
    expect(findCapitalProjects(snapshot, 'Find City capital funding in FY2026.')).toMatchObject({ kind: 'unsupported' });
  });

  it('replays one exact public record and rejects a question or address inside the fragment', () => {
    const hash = capitalRecordHash(key);
    expect(hash).toBe('#question-capital-funding-v1=' + key);
    expect(readCapitalRecordHash(hash!)).toBe(key);
    expect(readCapitalRecordHash(hash + '&address=6802%20Fort%20Hamilton')).toBeUndefined();
    expect(readSharedQuestion('#question-v1=' + encodeURIComponent(JSON.stringify({
      area: 'capital-funding', question: 'show private question',
    })))).toBeUndefined();
    expect(findCapitalProjects(snapshot, 'Show this shared City capital funding record.', { key })).toMatchObject({
      total: 1, exact: true, projects: [{ key }],
    });
  });
});
