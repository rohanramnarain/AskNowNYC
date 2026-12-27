export interface PackedStreet {
  street: string;
  borough: string;
  count: number;
  columns: string[];
}

export function packStreet(street: string, borough: string, rows: string[][]): string;
export function addressGroups(text: string): Generator<PackedStreet>;
export function streetRows(group: PackedStreet, wanted?: string, alternate?: string): Generator<{
  row: number; house: string; zip: string; lon: number; lat: number;
}>;
export function expandedStreets(text: string): Generator<string>;
