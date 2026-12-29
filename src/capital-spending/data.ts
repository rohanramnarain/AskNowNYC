import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import type { CapitalProject, CapitalSnapshot } from '../capital-funding/data';
import { loadCapitalFunding } from '../capital-funding/data';
import { loadTimelineDirectory, type TimelineDirectory } from '../capital-timeline/data';
import { mckinleyFundingId } from '../capital-timeline/query';
import type { CapitalProjectPoint } from '../capital-timeline/CapitalProjectMap';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import asset from './asset.json';
import { readSpendingQuery, spendingTerms } from './query';
import type { SpendingKey, SpendingTarget } from './record-link';

type Schedule = [pid: string | null, title: string | null, borough: string | null, lines: string[]];
export type SpendingYear = [year: number, budget: number, city: number, nonCity: number, spent: number | null];
type SpendingRow = [agency: string, id: string, title: string | null, budget: number, spent: number, schedules: Schedule[], years: SpendingYear[]];
export interface SpendingSnapshot {
  schema: number;
  reportingPeriod: string;
  fmsDate: string;
  rows: SpendingRow[];
  aliases: [planningId: string, agency: string, projectId: string][];
}

type Project = {
  key: SpendingKey; name: string; budget: number; spent: number; schedules: Schedule[]; years: SpendingYear[];
  borough?: string; planningId?: string; nameTerms: string[]; searchTerms: Set<string>;
};
type AdoptedDetail = { project: CapitalProject; source: string };
export type SpendingOutcome =
  | { kind: 'capital-spending'; project: Project; financialDate: string; requestedYear?: number; points: CapitalProjectPoint[]; adopted?: AdoptedDetail }
  | { kind: 'spending-choices'; projects: Project[]; total: number }
  | { kind: 'unsupported'; message: string };
type Lookup = { address?: MapLocation; target?: SpendingTarget };
const limit = 10;
const mckinleyKey = { agency: 'BPL', id: 'LBM27MPOH' };
const keyFor = ({ agency, id }: SpendingKey) => `${agency}:${id}`;
const missingRecord = { kind: 'unsupported', message: 'No spending record matches this project in the September 2026 dashboard.' } as const;

function tokensForTitle(title: string, agency: string) {
  return spendingTerms(title).filter(word => word !== agency.toLowerCase() && word !== 'nypl');
}

export function indexCapitalSpending(snapshot: SpendingSnapshot) {
  const namesByKey = new Map(snapshot.aliases.map(([planningId, agency, id]) => [keyFor({ agency, id }), planningId]));
  const projects: Project[] = snapshot.rows.map(([agency, id, title, budget, spent, schedules, years]) => {
    const key = { agency, id };
    const borough = schedules.find(schedule => schedule[2])?.[2] ?? undefined;
    const name = title || schedules.find(schedule => schedule[1])?.[1] || id;
    return { key, name, budget, spent, schedules, years, borough, planningId: namesByKey.get(keyFor(key)),
      nameTerms: tokensForTitle(name, agency), searchTerms: new Set(spendingTerms([name, agency, borough, ...schedules.map(schedule => schedule[1])].join(' '))) };
  });
  const byKey = new Map(projects.map(project => [keyFor(project.key), project]));
  const byId = new Map<string, Project[]>();
  for (const project of projects) {
    const old = byId.get(project.key.id);
    if (old) old.push(project);
    else byId.set(project.key.id, [project]);
  }
  const byPlanningId = new Map(projects.flatMap(project => project.planningId ? [[project.planningId, project] as const] : []));
  return { projects, byKey, byId, byPlanningId, financialDate: snapshot.fmsDate };
}

type Index = ReturnType<typeof indexCapitalSpending>;
const loadSpending = retryableSnapshot(async () => {
  const snapshot = await readSnapshotJSON(`${import.meta.env.BASE_URL}capital-spending/${asset.file}`, asset.decodedSha256) as SpendingSnapshot;
  if (snapshot.schema !== 1 || snapshot.reportingPeriod !== asset.reportingPeriod || snapshot.rows.length !== asset.projectCount
      || snapshot.aliases.length !== asset.aliasCount || snapshot.rows.reduce((sum, row) => sum + row[6].length, 0) !== asset.fiscalRowCount) {
    throw new Error('Unexpected capital spending snapshot');
  }
  return indexCapitalSpending(snapshot);
});

function matchProjects(index: Index, { terms, ids, boroughs, reference }: ReturnType<typeof readSpendingQuery>, allowPrefix = false) {
  const referenced = reference ? [reference.id] : ids;
  const exact = [...new Set(referenced.flatMap(id => {
    const planning = index.byPlanningId.get(id);
    return planning ? [planning] : index.byId.get(id) ?? [];
  }))];
  const filteredByBorough = (project: Project) => !boroughs.length || boroughs.includes(project.borough?.toLowerCase() ?? '');
  if (exact.length || reference && !allowPrefix) {
    return exact.filter(project => filteredByBorough(project) && (!reference?.agency || reference.agency === project.key.agency));
  }
  if (allowPrefix && reference?.id && reference.id.length >= 3) {
    return index.projects.filter(project => filteredByBorough(project) && (!reference.agency || reference.agency === project.key.agency) &&
      (project.key.id.startsWith(reference.id) || project.planningId?.startsWith(reference.id)));
  }
  return index.projects.filter(project => filteredByBorough(project) && terms.every(word => project.searchTerms.has(word) ||
    allowPrefix && [...project.searchTerms].some(term => term.startsWith(word)))).sort((a, b) => {
    const matches = (project: Project) => terms.filter(word => project.nameTerms.some(term => term === word)).length;
    return matches(b) - matches(a) || a.nameTerms.length - b.nameTerms.length || a.name.localeCompare(b.name);
  });
}

function adoptedRecord(council: CapitalSnapshot | undefined) {
  const project = council?.records.find(record => record.key === mckinleyFundingId);
  return project && council && { project, source: council.source };
}

function projectPoints(project: Project, directory: TimelineDirectory | undefined, adopted: AdoptedDetail | undefined): CapitalProjectPoint[] {
  if (keyFor(project.key) === keyFor(mckinleyKey) && adopted?.project.point) {
    return [{ point: adopted.project.point, verified: true, label: adopted.project.address }];
  }
  const known = project.planningId && directory?.rows.find(row => row[0] === project.planningId);
  return known ? known[4].map(([lon, lat]) => ({ point: [lon, lat], verified: false })) : [];
}

function spendingRequest(question: string, address?: MapLocation) {
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const topic = span ? question.slice(0, span.start) + ' ' + question.slice(span.end) : question;
  const radius = span && /\b(?:near|around|close to|by)\s*$/i.test(question.slice(0, span.start)) ? 0.5 : 0.002;
  return { ...readSpendingQuery(topic), radius, unresolved: !address && (Boolean(span) || hasOutsideNYCAddress(question)) };
}

export function findCapitalSpending(index: Index, question: string, { address, target }: Lookup = {},
  directory?: TimelineDirectory, council?: CapitalSnapshot): SpendingOutcome {
  const request = spendingRequest(question, address);
  const adopted = adoptedRecord(council);
  const result = (project: Project): SpendingOutcome => ({ kind: 'capital-spending', project, financialDate: index.financialDate,
    requestedYear: request.years.length === 1 ? request.years[0] : undefined, points: projectPoints(project, directory, adopted),
    adopted: keyFor(project.key) === keyFor(mckinleyKey) ? adopted : undefined });
  if (target) {
    const project = target.kind === 'record' ? index.byKey.get(keyFor(target.key)) : index.byPlanningId.get(target.id);
    return project ? result(project) : missingRecord;
  }
  if (request.unresolved) return { kind: 'unsupported', message: 'Pick a NYC address suggestion, or search by project name or public FMS ID.' };
  if (!request.reference && !request.ids.length && !request.terms.length && !request.boroughs.length && !address) {
    return { kind: 'unsupported', message: 'Which capital project, NYC address, or public FMS ID should I check?' };
  }
  let matches = matchProjects(index, request);
  if (address) {
    const pointsByPlanning = new Map(directory?.rows.map(row => [row[0], row[4]]));
    matches = matches.flatMap(project => {
      const verified = keyFor(project.key) === keyFor(mckinleyKey) ? adopted?.project.point : undefined;
      const points = verified ? [verified] : project.planningId ? pointsByPlanning.get(project.planningId) ?? [] : [];
      const distance = Math.min(...points.map(([lon, lat]) => distanceMiles(address.point, [lon, lat])));
      return distance <= request.radius ? [{ project, distance }] : [];
    }).sort((a, b) => a.distance - b.distance).map(match => match.project);
  }
  const exactName = matches.filter(project => request.terms.length > 1 && project.nameTerms.length === request.terms.length &&
    request.terms.every(word => project.nameTerms.includes(word)));
  if (!matches.length) return address
    ? { kind: 'unsupported', message: 'No project with a published location matched this address and question. Try a project name or FMS ID.' }
    : missingRecord;
  if (matches.length === 1) return result(matches[0]);
  if (!request.reference && exactName.length === 1) return result(exactName[0]);
  return { kind: 'spending-choices', projects: matches.slice(0, limit), total: matches.length };
}

export async function searchCapitalSpending(question: string, lookup: Lookup) {
  const index = await loadSpending();
  if (lookup.address && !lookup.target) {
    const [directory, council] = await Promise.all([loadTimelineDirectory(), loadCapitalFunding()]);
    return findCapitalSpending(index, question, lookup, directory, council);
  }
  const result = findCapitalSpending(index, question, lookup);
  if (result.kind !== 'capital-spending' || !result.project.planningId) return result;
  if (keyFor(result.project.key) === keyFor(mckinleyKey)) {
    const adopted = adoptedRecord(await loadCapitalFunding().catch(() => undefined));
    return { ...result, adopted, points: projectPoints(result.project, undefined, adopted) };
  }
  const directory = await loadTimelineDirectory().catch(() => undefined);
  return { ...result, points: projectPoints(result.project, directory, undefined) };
}

export async function suggestSpendingProjects(question: string) {
  const request = readSpendingQuery(question);
  if (!request.terms.length && !request.reference && !request.ids.length) return [];
  const index = await loadSpending();
  return matchProjects(index, request, true).slice(0, 5).map(project => ({
    area: 'capital-spending' as const,
    label: `${project.name} · ${project.key.agency} / ${project.key.id}`,
    question: `How much has NYC spent on FMS project ${project.key.agency} / "${project.key.id}"${request.years.length === 1 ? ` in FY${request.years[0]}` : ''}?`,
  }));
}

export function spendingCitation(key: SpendingKey, dataset: 'project' | 'fiscal', year?: number) {
  const url = new URL(`https://data.cityofnewyork.us/resource/${dataset === 'project' ? 'fb86-vt7u' : 'gyhf-rsr3'}.json`);
  url.search = new URLSearchParams({ reporting_period: asset.reportingPeriod, managing_agency: key.agency, fms_id: key.id }).toString();
  if (dataset === 'fiscal' && year !== undefined) url.searchParams.set('fiscal_year', String(year));
  return url.href;
}
