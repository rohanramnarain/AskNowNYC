import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import asset from './asset.json';
import { capitalBoroughs, capitalTokens, readCapitalFilters, type CapitalBorough } from './query';

export interface CapitalProject {
  key: string;
  subId: string;
  budgetLine: string;
  title: string;
  borough: CapitalBorough;
  agency: string;
  sponsor: string;
  amounts: [number, number];
  pdfPage: number;
  address?: string;
  point?: MapLocation['point'];
}

export interface CapitalSnapshot {
  schema: 1;
  reportFiscalYear: 2027;
  source: string;
  records: CapitalProject[];
}

export type CapitalOutcome =
  | { kind: 'capital-funding'; source: string; year: 2027 | 2028; projects: CapitalProject[]; total: number;
      siteOnly: boolean; siteBorough?: string; exact: boolean }
  | { kind: 'unsupported'; message: string };

type Detail = { address?: MapLocation; key?: string };
const matchLimit = 12;
const sourcePath = `${import.meta.env.BASE_URL}capital-funding/${asset.file}`;
export const loadCapitalFunding = retryableSnapshot(async () => {
  const snapshot: CapitalSnapshot = await readSnapshotJSON(sourcePath, asset.decodedSha256);
  if (snapshot.schema !== 1 || snapshot.reportFiscalYear !== asset.fiscalYear || snapshot.records.length !== asset.count) {
    throw new Error('Unexpected Council capital funding snapshot');
  }
  return snapshot;
});

export function capitalCitation(source: string, project: CapitalProject) {
  return `${source}#page=${project.pdfPage}`;
}

export function capitalAmount(project: CapitalProject, year: 2027 | 2028) {
  return project.amounts[year === 2027 ? 0 : 1];
}

function requestFilters(question: string, address?: MapLocation) {
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const topic = span ? question.slice(0, span.start) + ' ' + question.slice(span.end) : question;
  return { ...readCapitalFilters(topic), unresolved: !address && (Boolean(span) || hasOutsideNYCAddress(question)),
    radius: span && /\b(?:near|around|close to)\s*$/i.test(question.slice(0, span.start)) ? 0.5 : 0.002 };
}

export function findCapitalProjects(snapshot: CapitalSnapshot, question: string, { address, key }: Detail = {}): CapitalOutcome {
  const { year, boroughs, terms, subId, spending, unresolved, radius } = requestFilters(question, address);
  if (spending) return { kind: 'unsupported',
    message: 'This budget shows what the Council added. It does not report actual spending or payments.' };
  if (year !== 2027 && year !== 2028) return { kind: 'unsupported',
    message: 'This lookup covers the FY2027 adopted Council capital additions, including the separate FY2028 amounts in that report.' };
  if (unresolved) return { kind: 'unsupported',
    message: 'I couldn’t verify that street address. Pick an address suggestion, or search by project name, borough, or Council Sub ID.' };

  const matches = snapshot.records.flatMap(project => {
    if (key) return project.key === key ? [{ project, score: 1 }] : [];
    if (boroughs.length && !boroughs.includes(project.borough)) return [];
    if (address && (!project.point || distanceMiles(address.point, project.point) > radius)) return [];
    if (subId) {
      const printed = project.subId.split(' ').at(-1);
      return (subId.full ? project.subId === subId.full : printed === subId.code) ? [{ project, score: 1 }] : [];
    }
    if (year === 2028 && !capitalAmount(project, year)) return [];
    const title = new Set(capitalTokens(project.title));
    const other = new Set(capitalTokens(`${project.sponsor} ${project.agency} ${project.subId} ${project.budgetLine}`));
    if (!terms.every(word => title.has(word) || other.has(word))) return [];
    const score = terms.filter(word => title.has(word)).length;
    return [{ project, score }];
  });
  matches.sort((a, b) => b.score - a.score || capitalAmount(b.project, year) - capitalAmount(a.project, year));
  const locality = address?.label.split(',').at(-1)?.trim();
  const siteBorough = locality && Object.values(capitalBoroughs).find(name => locality === name || locality.startsWith(name + ' '));
  return { kind: 'capital-funding', source: snapshot.source, year, total: matches.length,
    projects: matches.slice(0, matchLimit).map(({ project }) => project), siteOnly: Boolean(address), siteBorough: siteBorough || undefined,
    exact: Boolean(key || subId) };
}

export async function searchCapitalFunding(question: string, detail: Detail) {
  return findCapitalProjects(await loadCapitalFunding(), question, detail);
}
