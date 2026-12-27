import { describe, expect, it } from 'vitest';
import { packStreet } from './codec.mjs';
import { parseAddressIndex, searchAddressIndex } from './index';

const index = parseAddressIndex([
  packStreet('3 AVENUE', '1', [['362', '10016', '-73.98034', '40.74140']]),
  packStreet('CENTRE STREET', '1', [['1', '10007', '-74.00489', '40.71289']]),
  packStreet('CENTRE STREET', '2', [['1', '10464', '-73.78841', '40.84667']]),
  packStreet('GRAND CONC', '2', [['851', '10451', '-73.92341', '40.82616']]),
  packStreet('GREENWICH STREET', '1', [['375', '10013', '-74.00990', '40.71962'], ['375', '10013', '-74.00991', '40.71963']]),
  packStreet('117 ST', '4', [['88-10', '11418', '-73.83001', '40.69700']]),
  packStreet('QUEENS BOULEVARD', '4', [['90-10', '11373', '-73.87398', '40.73480']]),
  packStreet('RICHMOND TERRACE', '5', [['10', '10301', '-74.07701', '40.64381']]),
].join(''));

describe('local address index', () => {
  it('matches the DOB Concourse spelling to the abbreviated address point in both directions', () => {
    for (const query of ['851 Grand Concourse', '851 Grand Conc, Bronx', '851 Grand Concourse Bronx 10451']) {
      expect(searchAddressIndex(index, query, true).map(match => match.label)).toEqual(['851 Grand Conc, Bronx 10451']);
    }
    expect(searchAddressIndex(index, '851 Grand Concou')).toHaveLength(1);
    expect(searchAddressIndex(index, '851 Grand Concourse, Queens', true)).toHaveLength(0);
  });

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

  it('returns the indexed Queens house number for compact input and matches postal localities', () => {
    const label = '88-10 117 St, Queens 11418';
    expect(searchAddressIndex(index, '8810 117th St, Richmond Hill, NY 11418', true)[0]?.label).toBe(label);
    expect(searchAddressIndex(index, '88-10 117th St, Richmond Hill', true)[0]?.label).toBe(label);
    expect(searchAddressIndex(index, '8810 117th St')[0]?.label).toBe(label);
    expect(searchAddressIndex(index, '8810 117th St, Richmond Hill, NY 11373', true)).toEqual([]);
    expect(searchAddressIndex(index, '8810 117th St, Brooklyn', true)).toEqual([]);
    expect(searchAddressIndex(index, '8810 117th St, Albany, NY 11418', true)).toEqual([]);
  });
});
