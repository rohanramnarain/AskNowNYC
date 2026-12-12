import { expect, test } from 'vitest';
import type { BoundaryPoint, BoundaryRegion } from '../boundaries/types';
import { findUrbanHeat, readHeatScores } from './data';

const header = 'ntacode,ntaname,Outdooor_Heat_Volnerability_Index';
const scores = readHeatScores(`${header}\r\nBK38,Sample neighborhood,2.8\r\nMN17,Another neighborhood,3.2\r\n`);
const area: BoundaryRegion = { id: 'BK38', name: 'Map area', polygons: [[[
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
  'BK38,Neighborhood,',
  'BK38,Neighborhood,5.1',
  'BK38,Neighborhood,3.0\nBK38,Neighborhood,3.0',
  'BK0401,Neighborhood,4.0',
])('rejects unverified rows from the export (%s)', (row) => {
  expect(() => readHeatScores(`${header}\n${row}`)).toThrow();
});
