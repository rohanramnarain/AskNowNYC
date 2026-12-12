export type CommunityBudgetFact = 'board' | 'year';

export interface CommunityBudgetContext {
  districtId?: string;
  detail?: Partial<Record<CommunityBudgetFact, string>>;
}

export interface CommunityBudgetParameters {
  boardId: string;
  fiscalYear: number;
}

export type CommunityBudgetQuery = { kind: 'ready'; parameters: CommunityBudgetParameters }
  | { kind: 'clarify'; missing: CommunityBudgetFact; prompt: string }
  | { kind: 'unsupported'; message: string };

export interface CommunityBudgetUnit {
  code: string;
  label: string;
  amount: number;
}

export interface CommunityBudgetSnapshot {
  schema: 1;
  version: string;
  snapshotDate: string;
  fiscalYears: number[];
  releases: Record<string, string>;
  boards: Record<string, { label: string; agencyCode: string; budgets: Record<string, { total: number; units: CommunityBudgetUnit[] }> }>;
  sources: { explorerUrl: string; dataUrl: string; licenseUrl: string };
}

export interface CommunityBudgetCitation {
  label: string;
  sourceUrl: string;
  dataUrl: string;
  releaseUrl?: string;
  releaseName?: string;
  licenseUrl: string;
  provenanceUrl: string;
  snapshotDate: string;
  version: string;
}

type BudgetLocation = { boardLabel: string; fiscalYear: number; citation: CommunityBudgetCitation };
export type CommunityBudgetResult = BudgetLocation & ({ kind: 'budget'; adoptedTotal: number; units: CommunityBudgetUnit[] }
  | { kind: 'unavailable'; reason: 'board' | 'year' | 'missing'; coverage: { from: number; through: number } });

export type CommunityBudgetOutcome = CommunityBudgetResult | Exclude<CommunityBudgetQuery, { kind: 'ready' }>
  | { kind: 'loading' } | { kind: 'error'; message: string };
