export type BoardStatFact = 'district' | 'month';

export interface BoardStatParameters {
  districtId: string;
  month: string;
}

export interface BoardStatQueryContext {
  districtId?: string;
  now?: Date;
  detail?: Partial<Record<BoardStatFact, string>>;
}

export type BoardStatQuery = { kind: 'ready'; parameters: BoardStatParameters }
  | { kind: 'clarify'; missing: BoardStatFact; prompt: string }
  | { kind: 'unsupported'; message: string };

export interface BoardStatCitation {
  label: string;
  sourceUrl: string;
  dataUrl: string;
  licenseUrl: string;
  provenanceUrl: string;
  snapshotDate: string;
  version: string;
}

export interface BoardStatSnapshot {
  schema: 1;
  version: string;
  snapshotDate: string;
  months: string[];
  districts: Record<string, { label: string; counts: (number | null)[]; sourceUrl?: string }>;
  sources: { boardstatUrl: string; dataUrl: string; licenseUrl: string };
}

export type BoardStatResult = { kind: 'count'; count: number; districtLabel: string; month: string; citation: BoardStatCitation }
  | { kind: 'unavailable'; reason: 'district' | 'period' | 'missing'; districtLabel: string; month: string;
    coverage: { from: string; through: string }; citation: BoardStatCitation };

export type BoardStatOutcome = BoardStatResult | Exclude<BoardStatQuery, { kind: 'ready' }>
  | { kind: 'loading' } | { kind: 'error'; message: string };
