import { describe, expect, it } from 'vitest';
import { parseAddressIndex, searchAddressIndex } from './index';

const index = parseAddressIndex([
  '\t3 AVENUE\t1', '362\t10016\t-73.98034\t40.74140',
  '\tCENTRE STREET\t1', '1\t10007\t-74.00489\t40.71289',
  '\tCENTRE STREET\t2', '1\t10464\t-73.78841\t40.84667',
  '\tGREENWICH STREET\t1', '375\t10013\t-74.00990\t40.71962', '375\t10013\t-74.00991\t40.71963',
  '\tQUEENS BOULEVARD\t4', '90-10\t11373\t-73.87398\t40.73480',
  '\tRICHMOND TERRACE\t5', '10\t10301\t-74.07701\t40.64381',
].join('\n'));

describe('local address index', () => {
  it('offers a prefix match and avoids duplicating nearby copies of one address', () => {
    expect(searchAddressIndex(index, '375 Greenw')).toEqual([
      { label: '375 Greenwich Street, Manhattan 10013', streetAddress: '375 Greenwich Street',
        borough: 'Manhattan', zip: '10013', point: [-74.0099, 40.71962] },
    ]);
    expect(searchAddressIndex(index, '375 Greenwich Str')).toHaveLength(1);
    expect(searchAddressIndex(index, '375 Greenw', true)).toEqual([]);
  });

  it('honors borough and ZIP without silently choosing among exact matches', () => {
    expect(searchAddressIndex(index, '1 Centre St', true).map(result => result.borough)).toEqual(['Manhattan', 'Bronx']);
    expect(searchAddressIndex(index, '1 Centre St, 10464', true)[0]?.borough).toBe('Bronx');
    expect(searchAddressIndex(index, '1 Centre St, Man')[0]?.borough).toBe('Manhattan');
    expect(searchAddressIndex(index, '1 Centre St, Manhattan 10464', true)).toEqual([]);
    expect(searchAddressIndex(index, '1 Centre St, Jersey City', true)).toEqual([]);
  });

  it('accepts Queens hyphens, street ordinals and an unpunctuated borough', () => {
    expect(searchAddressIndex(index, '90–10 Queens Blvd Queens 11373', true)[0]?.label).toMatch(/^90-10 Queens Boulevard/);
    expect(searchAddressIndex(index, '362 Third Avenue, Manhattan 10016', true)[0]?.borough).toBe('Manhattan');
    expect(searchAddressIndex(index, '10 Richmond Ter, Staten Island', true)[0]?.borough).toBe('Staten Island');
  });
});
