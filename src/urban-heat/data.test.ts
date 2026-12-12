import { expect, test } from 'vitest';
import type { BoundaryPoint, BoundaryRegion } from '../boundaries/types';
import { findNeighborhoodHeat, findUrbanHeat, readHeatScores } from './data';
import { outdoorHeatPlace } from './query';
import { readSummerAirTemperatures } from './temperatures';

const header = 'NTA_Unq_ID,ntacode,ntaname,Outdooor_Heat_Volnerability_Index';
const scores = readHeatScores(`${header}\r\n10,BK38,Sample neighborhood,2.8\r\n11,MN17,Another neighborhood,3.2\r\n`);
const area: BoundaryRegion = { id: 'BK38', name: 'Map area', borough: 'Brooklyn', polygons: [[[
  [-74, 40.69], [-73.98, 40.69], [-73.98, 40.71], [-74, 40.71], [-74, 40.69],
]]] };
const snapshot = { regions: [area], scores, average: 3 };
const location = (point: BoundaryPoint) => ({ label: 'Test address', point });

test('uses the selected neighborhood and its source score for a direct comparison', () => {
  expect(findUrbanHeat(location([-73.99, 40.7]), snapshot)).toMatchObject({
    kind: 'heat', neighborhood: 'Sample neighborhood', borough: 'Brooklyn',
    comparison: 'Sample neighborhood scored 2.8 out of 5 for outdoor heat exposure, below the NYC average of 3.0 across 2 scored areas.',
    source: { url: 'https://urbanheat.nyc/#/download' },
  });
});

test('matches a unique published neighborhood without inventing an address point', () => {
  const place = outdoorHeatPlace('How hot does it get in Sample Neighborhood, Brooklyn, NY?');
  expect(place).toEqual({ name: 'Sample Neighborhood', borough: 'Brooklyn' });
  const result = findNeighborhoodHeat(place!, snapshot);
  expect(result).toMatchObject({ kind: 'heat', neighborhood: 'Sample neighborhood', point: undefined });
  expect(findNeighborhoodHeat({ name: 'Sample neighborhood', borough: 'Queens' }, snapshot).kind).toBe('unavailable');
  expect(findNeighborhoodHeat({ name: 'Sample' }, snapshot).kind).toBe('unavailable');
  expect(outdoorHeatPlace('How hot does it get in Sample neighborhood, NJ?')).toBeUndefined();
});

test('joins summer air temperatures by the publisher ID and ignores surface, heat-index and off-season columns', () => {
  const summerTemperatures = readSummerAirTemperatures([
    'NTA_Unq_ID,Air_temp_raster_20230801,ST_20200706,Air_temp_raster_20200902,Air_temp_raster_20200706,Air_Heat_Index_outputs20200706',
    '10,78.8,120,94,88.6,103',
    '11,-inf,122,98,,110',
  ].join('\n'));
  expect(summerTemperatures.has('11')).toBe(true);
  expect(summerTemperatures.get('11')).toBeUndefined();
  expect(findNeighborhoodHeat({ name: 'Sample Neighborhood' }, { ...snapshot, summerTemperatures })).toMatchObject({
    kind: 'heat', summerTemperature: { sample: {
      warmest: 88.6, coolest: 78.8, warmestDate: '2020-07-06', firstYear: 2020, lastYear: 2023, samples: 2,
    }, source: { url: expect.stringContaining('/air_temp_nta.csv') } },
  });
  expect(findUrbanHeat(location([-73.99, 40.7]), { ...snapshot, summerTemperatures: new Map() })).toMatchObject({
    kind: 'heat', summerTemperature: { message: expect.stringContaining('no sampled summer afternoons') },
  });
  expect(findUrbanHeat(location([-73.99, 40.7]), { ...snapshot, summerTemperatures: null })).toMatchObject({
    kind: 'heat', summerTemperature: { message: expect.stringContaining('couldn’t load') },
  });
});

test('withholds invalid summer export data instead of inventing coverage', () => {
  const header = 'NTA_Unq_ID,Air_temp_raster_20230801';
  expect(() => readSummerAirTemperatures(`${header}\n10,83\n10,84`)).toThrow();
  expect(() => readSummerAirTemperatures(`${header}\n10,151`)).toThrow();
  expect(() => readSummerAirTemperatures('NTA_Unq_ID,Air_temp_raster_20230832\n10,86')).toThrow();
});

test('withholds a comparison for imprecise or uncovered locations', () => {
  expect(findUrbanHeat(location([-73.9999, 40.7]), snapshot)).toMatchObject({
    kind: 'unavailable', message: expect.stringContaining('neighborhood edge'),
  });
  expect(findUrbanHeat(location([-74.0001, 40.7]), snapshot)).toMatchObject({
    kind: 'unavailable', message: expect.stringContaining('neighborhood edge'),
  });
  expect(findUrbanHeat(location([-75, 41]), snapshot)).toMatchObject({
    kind: 'unavailable', message: expect.stringContaining('outside'),
  });
  expect(findUrbanHeat(location([-73.99, 40.7]), { ...snapshot, scores: new Map() })).toMatchObject({
    kind: 'unavailable', message: expect.stringContaining('no Outdoor Heat Exposure Index score'),
  });
});

test.each([
  '10,BK38,Neighborhood,',
  '10,BK38,Neighborhood,5.1',
  '10,BK38,Neighborhood,3.0\n11,BK38,Neighborhood,3.0',
  '10,BK38,Neighborhood,3.0\n10,MN17,Other neighborhood,3.1',
  '10,BK0401,Neighborhood,4.0',
])('rejects unverified rows from the export (%s)', (row) => {
  expect(() => readHeatScores(`${header}\n${row}`)).toThrow();
});
