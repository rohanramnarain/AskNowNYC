import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import { loadCapitalFunding, type CapitalProject, type CapitalSnapshot } from '../capital-funding/data';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import assets from './asset.json';
import { displayTimelineLine, mckinleyFundingId, mckinleyProjectId, normalizeTimelineLine,
  timelineBoroughs, timelineDataset, timelineLineReference, timelineProjectReference, timelineReleases, timelineSearchTerms,
  type TimelineBorough } from './query';
import type { TimelineTarget } from './record-link';
import type { CapitalProjectPoint } from './CapitalProjectMap';

type AmountSeries = number[] | null;
type TimelineLine = [code: string, fund: 0 | 1, title: string, agency: string, may: AmountSeries, september: AmountSeries];
type PublishedPoint = [longitude: number, latitude: number, borough: TimelineBorough];
type DirectoryProject = [id: string, title: string, agency: string, lines: string[], points: PublishedPoint[]];
type ReviewedRow = [project: string, line: string, release: typeof timelineReleases[number],
  month: string, amount: number, page: number, activity: string];

export interface TimelinePlans {
  schema: number;
  releases: [number, number, number][];
  rows: TimelineLine[];
  reviewed: ReviewedRow[];
}

export interface TimelineDirectory {
  schema: number;
  cpdbVersion: string;
  rows: DirectoryProject[];
}

type AdoptedDetail = { project: CapitalProject; source: string };
type Choice = { target: TimelineTarget; label: string; detail: string };
export type TimelineOutcome =
  | { kind: 'capital-timeline'; target: TimelineTarget; code: string; label: string; title: string;
      lineRows: TimelineLine[]; projectName?: string; reviewed?: ReviewedRow[]; adopted?: AdoptedDetail; points?: CapitalProjectPoint[]; spendingProject?: string }
  | { kind: 'capital-timeline-choices'; choices: Choice[]; total: number; message: string }
  | { kind: 'unsupported'; message: string };

type Lookup = { address?: MapLocation; target?: TimelineTarget };
export const timelinePlanCitations = [
  { release: 20260512, label: 'May 12, 2026 Executive plan', page: 'https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26c.pdf#page=20' },
  { release: 20260928, label: 'September 28, 2026 Adopted plan', page: 'https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26c.pdf#page=18' },
] as const;
const libraryVolumes = [
  'https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26b.pdf',
  'https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf',
] as const;

export function timelineLineCitation(code: string, index: 0 | 1) {
  if (code === 'PD018') return timelinePlanCitations[index].page;
  if (code === 'LBD104') return libraryVolumes[index] + '#page=' + (index === 0 ? 504 : 476);
  const filter = `pub_date=${timelinePlanCitations[index].release} AND replace(replace(budline,' ',''),'-','')='${code}'`;
  return `https://data.cityofnewyork.us/resource/2cmn-uidm.json?$where=${encodeURIComponent(filter)}`;
}

export function timelineReviewCitation(release: typeof timelineReleases[number], page: number) {
  return libraryVolumes[release === timelineReleases[0] ? 0 : 1] + '#page=' + page;
}

export function comparisonYears(row: TimelineLine) {
  const [, , , , may, september] = row;
  return [2027, 2028, 2029, 2030].map((year, offset) => {
    const before = may?.[offset + 1];
    const after = september?.[offset];
    return { year, before, after, delta: before === undefined || after === undefined ? undefined : after - before };
  });
}

function snapshot<T extends { schema: number; rows: unknown[] }>(asset: typeof assets.lines) {
  return retryableSnapshot(async () => {
    const data = await readSnapshotJSON(`${import.meta.env.BASE_URL}capital-timeline/${asset.file}`, asset.decodedSha256) as T;
    if (data.schema !== 1 || data.rows.length !== asset.count) throw new Error('Unexpected capital timeline snapshot');
    return data;
  });
}

const loadPlans = snapshot<TimelinePlans>(assets.lines);
export const loadTimelineDirectory = snapshot<TimelineDirectory>(assets.projects);
const limit = 12;
const libraryLine = 'LBD104';
const unavailable = { kind: 'unsupported', message: 'That public record is unavailable in the two included capital plans.' } as const;

function choices(options: Choice[], message: string): TimelineOutcome {
  return { kind: 'capital-timeline-choices', choices: options.slice(0, limit), total: options.length, message };
}

function adoptedRecord(council: CapitalSnapshot, id: string): AdoptedDetail | undefined {
  const project = council.records.find(record => record.key === id);
  return project && { project, source: council.source };
}

export function findCapitalTimeline(plans: TimelinePlans, directory: TimelineDirectory, council: CapitalSnapshot,
  question: string, { address, target }: Lookup = {}): TimelineOutcome {
  const nameForLine = (code: string) => displayTimelineLine(code, plans.rows.find(row => row[0] === code)?.[3]);
  const site = adoptedRecord(council, mckinleyFundingId)?.project;
  const verifiedPoint: CapitalProjectPoint | undefined = site?.point && { point: site.point, verified: true, label: site.address };

  function lineResult(code: string, ref: TimelineTarget, project?: DirectoryProject, adopted?: AdoptedDetail): TimelineOutcome {
    const lineRows = plans.rows.filter(row => row[0] === code);
    const first = lineRows[0];
    const isLibrary = project?.[0] === mckinleyProjectId;
    // Reviewed OMB entries and a separately verified branch location are used only for that named project.
    const reviewed = project && plans.reviewed.filter(row => row[0] === project[0]);
    if (!first && !adopted && !reviewed?.some(row => row[1] === code)) return unavailable;
    const points = isLibrary && verifiedPoint ? [verifiedPoint] :
      project?.[4].map(([lon, lat]): CapitalProjectPoint => ({ point: [lon, lat], verified: false }));
    return { kind: 'capital-timeline', target: ref, code, label: nameForLine(code), title: first?.[2] ?? 'Council designation',
      lineRows, projectName: project?.[1] ?? adopted?.project.title, reviewed, adopted, points, spendingProject: project?.[0] };
  }

  function projectResult(project: DirectoryProject, specifiedLine?: string): TimelineOutcome {
    const [id, title, , budgetLines] = project;
    const adopted = id === mckinleyProjectId ? adoptedRecord(council, mckinleyFundingId) : undefined;
    const codes = [...new Set([...budgetLines, ...plans.reviewed.filter(row => row[0] === id).map(row => row[1])])]
      .filter(code => plans.rows.some(row => row[0] === code));
    if (specifiedLine && !codes.includes(specifiedLine)) return unavailable;
    const selected = specifiedLine ?? (id === mckinleyProjectId && codes.includes(libraryLine) ? libraryLine : undefined)
      ?? (codes.length === 1 ? codes[0] : undefined);
    if (selected) return lineResult(selected, { kind: 'project', id, line: selected }, project, adopted);
    return choices(codes.map(code => ({
      target: { kind: 'project', id, line: code }, label: nameForLine(code), detail: title,
    })), codes.length ? 'Which budget line should I compare for this project?' : 'No budget line for this project appears in the two OMB releases.');
  }

  if (target?.kind === 'funding') {
    const adopted = adoptedRecord(council, target.id);
    if (!adopted) return unavailable;
    const project = target.id === mckinleyFundingId ? directory.rows.find(row => row[0] === mckinleyProjectId) : undefined;
    return lineResult(normalizeTimelineLine(adopted.project.budgetLine), target, project, adopted);
  }
  if (target?.kind === 'line') return lineResult(target.id, target);
  if (target?.kind === 'project') {
    const project = directory.rows.find(row => row[0] === target.id);
    return project ? projectResult(project, target.line) : unavailable;
  }

  if (/\b(?:actually (?:paid|spent)|payments?|paid out|spend to date|actual spend(?:ing)?)\b/i.test(question)) {
    return { kind: 'unsupported', message: 'This lookup covers OMB’s planned capital commitments. Payment records are needed to verify actual spending.' };
  }
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const topic = span ? question.slice(0, span.start) + ' ' + question.slice(span.end) : question;
  if (!address && (span || hasOutsideNYCAddress(question))) {
    return { kind: 'unsupported', message: 'Pick a NYC address suggestion, or use a project name or budget line.' };
  }
  const line = timelineLineReference(topic);
  const fms = timelineProjectReference(topic);
  if (line && !fms && !address) return lineResult(line, { kind: 'line', id: line });
  const boroughs = timelineBoroughs(topic);
  const terms = timelineSearchTerms(topic);
  if (!fms && !terms.length && !address && !boroughs.length) {
    return { kind: 'unsupported', message: 'Enter a project name, a NYC address, or a budget line such as P D018.' };
  }

  const matches = directory.rows.flatMap(project => {
    const [id, title, agency, lines, publishedPoints] = project;
    if (line && !lines.includes(line) && !plans.reviewed.some(row => row[0] === id && row[1] === line)) return [];
    if (fms && fms !== id) return [];
    if (!fms && !line) {
      const words = new Set(timelineSearchTerms(`${title} ${agency}`));
      if (!terms.every(term => words.has(term))) return [];
    }
    const isLibrary = id === mckinleyProjectId && verifiedPoint;
    if (boroughs.length && !publishedPoints.some(point => boroughs.includes(point[2])) &&
      !(isLibrary && boroughs.includes('Brooklyn'))) return [];
    const mapPoints = isLibrary ? [verifiedPoint.point] : publishedPoints.map(([lon, lat]) => [lon, lat] as MapLocation['point']);
    const distance = address && Math.min(...mapPoints.map(point => distanceMiles(point, address.point)));
    return distance !== undefined && distance > 0.5 ? [] : [{ project, distance }];
  });
  matches.sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
  if (matches.length === 1) return projectResult(matches[0].project, line);
  return choices(matches.map(({ project: [id, title, agency] }) => ({
    target: line ? { kind: 'project', id, line } : { kind: 'project', id },
    label: title || id, detail: [agency, id].filter(Boolean).join(' · '),
  })), matches.length ? 'Which capital project should I open?' :
    address ? 'No matching project is mapped within half a mile of that address in this snapshot.' :
      'No matching project in this snapshot. Try a budget line or a project name.');
}

export async function searchCapitalTimeline(question: string, lookup: Lookup) {
  // Identical fixed assets load for every timeline, including exact record replay.
  const [plans, directory, council] = await Promise.all([loadPlans(), loadTimelineDirectory(), loadCapitalFunding()]);
  if (plans.releases.map(release => release[0]).join() !== timelineReleases.join()) throw new Error('Unexpected OMB plan releases');
  return findCapitalTimeline(plans, directory, council, question, lookup);
}
