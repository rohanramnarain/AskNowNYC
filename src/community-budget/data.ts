import { communityDistrictLabel } from '../locations/community-districts';
import type { CommunityBudgetCitation, CommunityBudgetParameters, CommunityBudgetResult, CommunityBudgetSnapshot } from './types';

const directory = `${import.meta.env.BASE_URL}community-budget/`;
const officialExpenseBudget = 'https://data.cityofnewyork.us/resource/mwzb-yiwb.json';
let snapshotRequest: Promise<CommunityBudgetSnapshot> | undefined;

function safeHttps(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function validDay(date: unknown) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const instant = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0, 10) === date;
}

export function validateCommunityBudgetSnapshot(value: unknown): CommunityBudgetSnapshot {
  const snapshot = value as Partial<CommunityBudgetSnapshot> | null;
  if (!snapshot || snapshot.schema !== 1 || typeof snapshot.version !== 'string' || !snapshot.version.trim()
    || typeof snapshot.snapshotDate !== 'string' || !validDay(snapshot.snapshotDate)
    || !Array.isArray(snapshot.fiscalYears) || !snapshot.fiscalYears.length || !snapshot.boards || !snapshot.sources || !snapshot.releases
    || ![snapshot.sources.explorerUrl, snapshot.sources.dataUrl, snapshot.sources.licenseUrl].every(safeHttps)) throw new Error('Invalid community budget snapshot');

  const { fiscalYears, releases, boards } = snapshot;
  if (fiscalYears.some((year, index) => !Number.isSafeInteger(year) || year < 1900 || year > 9999 || !validDay(releases[year])
    || (index > 0 && year <= fiscalYears[index - 1]))) throw new Error('Invalid community budget fiscal years');
  const entries = Object.entries(boards);
  const agencyCodes = new Set(entries.map(([, board]) => board?.agencyCode));
  if (!entries.length || entries.length !== agencyCodes.size || entries.some(([boardId, board]) => !communityDistrictLabel(boardId)
    || !board || typeof board.label !== 'string' || !board.label.trim() || typeof board.agencyCode !== 'string' || !/^\d{3}$/.test(board.agencyCode)
    || !board.budgets || typeof board.budgets !== 'object')) throw new Error('Invalid community budget boards');

  for (const [, { budgets }] of entries) {
    for (const [year, budget] of Object.entries(budgets)) {
      if (!fiscalYears.includes(Number(year)) || String(Number(year)) !== year || !budget || !Number.isSafeInteger(budget.total)
        || !Array.isArray(budget.units) || !budget.units.length || budget.units.some(unit => !unit || typeof unit.code !== 'string'
          || !unit.code.trim() || typeof unit.label !== 'string' || !unit.label.trim() || !Number.isSafeInteger(unit.amount))
        || new Set(budget.units.map(unit => unit.code)).size !== budget.units.length
        || budget.units.reduce((sum, unit) => sum + BigInt(unit.amount), 0n) !== BigInt(budget.total)) throw new Error('Invalid community budget units');
    }
  }
  return snapshot as CommunityBudgetSnapshot;
}

export function loadCommunityBudget() {
  snapshotRequest ??= fetch(`${directory}adopted.json`).then(async response => {
    if (!response.ok) throw new Error('Community budget snapshot unavailable');
    return validateCommunityBudgetSnapshot(await response.json());
  }).catch(error => { snapshotRequest = undefined; throw error; });
  return snapshotRequest;
}

function publisherLink(explorerUrl: string, agencyCode: string) {
  const url = new URL(explorerUrl);
  url.hash = new URLSearchParams({ board: agencyCode }).toString();
  return url.href;
}

function releaseLink(agencyCode: string, fiscalYear: number, releaseDate: string) {
  const url = new URL(officialExpenseBudget);
  const fields = 'publication_date,fiscal_year,agency_number,unit_appropriation_number,unit_appropriation_name';
  url.searchParams.set('$where', `publication_date='${releaseDate.replaceAll('-', '')}' AND fiscal_year=${fiscalYear} AND agency_number='${agencyCode}'`);
  url.searchParams.set('$select', `${fields},sum(financial_plan_amount) AS amount`);
  url.searchParams.set('$group', fields);
  url.searchParams.set('$order', 'unit_appropriation_number');
  return url.href;
}

export function lookupCommunityBudget({ boardId, fiscalYear }: CommunityBudgetParameters, snapshot: CommunityBudgetSnapshot): CommunityBudgetResult {
  const board = snapshot.boards[boardId];
  const budget = board?.budgets[fiscalYear];
  const release = snapshot.releases[fiscalYear];
  const citation: CommunityBudgetCitation = {
    label: 'BetaNYC Budget Explorer',
    sourceUrl: board ? publisherLink(snapshot.sources.explorerUrl, board.agencyCode) : snapshot.sources.explorerUrl,
    dataUrl: snapshot.sources.dataUrl,
    releaseUrl: board && release ? releaseLink(board.agencyCode, fiscalYear, release) : undefined,
    releaseName: release,
    licenseUrl: snapshot.sources.licenseUrl,
    provenanceUrl: `${directory}PROVENANCE.json`,
    snapshotDate: snapshot.snapshotDate,
    version: snapshot.version,
  };
  const boardLabel = board?.label ?? communityDistrictLabel(boardId)?.replace('Community District', 'Community Board') ?? 'NYC community board';
  if (budget) return { kind: 'budget', boardLabel, fiscalYear, adoptedTotal: budget.total, units: budget.units, citation };
  return { kind: 'unavailable', reason: !board ? 'board' : !release ? 'year' : 'missing', boardLabel, fiscalYear, citation,
    coverage: { from: snapshot.fiscalYears[0], through: snapshot.fiscalYears.at(-1)! } };
}
