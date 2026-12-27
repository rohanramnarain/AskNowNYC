export type PermitEntry = [lot: string | null, filing: string, id: string, sequence: string, tracking: string | null,
  status: string | null, issued: string, expires: string | null, description: string | null, types: string[]];

export function permitBuildingRanges(data: Uint8Array, start: number): Generator<{ offset: number; tab: number; end: number }>;

export function openPermitPack(data: Uint8Array, schema: number): {
  start: number;
  readHeader(start: number, end: number): [bin: string, addresses: [house: string, street: string][], lots: string[]];
  readRows(payload: string, lots: string[]): PermitEntry[];
};
