export interface MapLocation {
  label: string;
  point: [longitude: number, latitude: number];
}

export interface AddressMatch extends MapLocation {
  streetAddress: string;
  borough: string;
  zip?: string;
}

export interface AddressRequest {
  id: number;
  text: string;
  exact: boolean;
}

export type AddressReply = { id: number; matches: AddressMatch[] } | { id: number; error: string };
