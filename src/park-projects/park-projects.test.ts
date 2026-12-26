// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { suggestQuestions } from '../capabilities/question-suggestions';
import { resolveCapability } from '../capabilities/registry';
import { readSharedQuestion, sharedQuestionUrl } from '../shared-question';
import { decodeParkProjects, groupParkMatches, matchingParkProjects, parkProjectSources, searchParkProjectSnapshot } from './data';
import { parkProjectDraft, parkProjectExample, parkProjectQuestion, parseParkProjectQuestion } from './query';

const manifest = JSON.parse(readFileSync('public/park-projects/PROVENANCE.json', 'utf8'));
const data = JSON.parse(gunzipSync(readFileSync(`public/park-projects/${manifest.asset}`)).toString());
const snapshot = decodeParkProjects(data, manifest);
const adams = { label: '360 Adams St, Brooklyn 11201', point: [-73.98921, 40.69390] as [number, number] };

describe('park projects', () => {
  it('returns only the Cadman site for construction near Borough Hall with the shared project estimate', () => {
    const result = searchParkProjectSnapshot(snapshot, { location: adams, filter: 'construction' });
    expect(result.nearby).toHaveLength(9);
    const matches = matchingParkProjects(result.nearby, result.request.filter);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      project: { id: 8985, phase: 'construction', forecast: '2028-10-01', forecastKind: 'original', updated: '2026-12-15' },
      site: { name: 'Cadman Plaza Park', parkId: 'B113A', point: [-73.991014, 40.696824] },
    });
    expect(matches[0].project.sites.map(site => site.parkId)).toEqual(['B113A', 'B272']);
    expect(matches[0].distance).toBeCloseTo(0.223, 3);
    expect(parkProjectSources(matches[0].project.id).map(source => source.url)).toEqual([
      'https://www.nycgovparks.org/planning-and-building/capital-project-tracker/project/8985',
      'https://data.cityofnewyork.us/resource/4hcv-tc5r.json?trackerid=8985',
    ]);
  });

  it('shows completed and proposed sites only when the requested phase includes them', () => {
    const { nearby } = searchParkProjectSnapshot(snapshot, { location: adams, filter: 'all' });
    expect(matchingParkProjects(nearby, 'completed')).toHaveLength(7);
    expect(matchingParkProjects(nearby, 'upcoming')).toMatchObject([{ project: { phase: 'proposed' } }]);
    expect(matchingParkProjects(nearby, 'all')).toHaveLength(9);
    expect(groupParkMatches(nearby, match => match.pointId).flat()).toHaveLength(9);
    expect(groupParkMatches(nearby, match => match.project.id).flat()).toHaveLength(9);
  });

  it.each([
    [6326, 'Manhattan', 'M131'], [1505111, 'Bronx', 'X010'], [8985, 'Brooklyn', 'B113A'],
    [10072, 'Queens', 'Q052'], [10431, 'Staten Island', 'R025'],
  ])('finds the audited project %d in %s', (id, borough, parkId) => {
    const project = snapshot.projects.find(project => project.id === id);
    const site = project?.sites.find(site => site.parkId === parkId);
    expect(site?.borough).toBe(borough);
    if (!site) throw new Error('Missing audited site');
    const result = searchParkProjectSnapshot(snapshot, { location: { label: site.name, point: site.point }, filter: 'construction' });
    expect(matchingParkProjects(result.nearby, 'construction')).toContainEqual(expect.objectContaining({
      project, site, distance: 0,
    }));
  });

  it('preserves adjusted estimates and missing estimates distinctly', () => {
    expect(snapshot.projects.find(project => project.id === 6326)).toMatchObject({ forecast: '2027-08-01', forecastKind: 'adjusted' });
    expect(snapshot.projects.some(project => project.phase === 'construction' && project.forecast === null && project.forecastKind === null)).toBe(true);
  });

  it('routes the topic into the existing composer and remembers phase in shared questions', () => {
    expect(resolveCapability(parkProjectExample, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'parks.capital_projects' } });
    expect(resolveCapability('360 Adams St, Brooklyn', { area: 'park-projects', hasAddressFragment: true })).toMatchObject({
      invocation: { id: 'parks.capital_projects' },
    });
    expect(suggestQuestions('park pro', 'neighborhood')).toContainEqual({ area: 'park-projects', question: parkProjectDraft });
    expect(parseParkProjectQuestion(parkProjectExample)).toMatchObject({ kind: 'clarify', missing: 'address' });
    expect(parseParkProjectQuestion('Show park projects near 123 Main St, Newark, NJ', adams).kind).toBe('unsupported');
    const share = { area: 'park-projects', question: parkProjectQuestion(adams.label, 'completed'), place: adams } as const;
    expect(readSharedQuestion(new URL(sharedQuestionUrl(share)).hash)).toEqual(share);
    expect(parseParkProjectQuestion(share.question, adams)).toMatchObject({ parameters: { filter: 'completed' } });
    expect(resolveCapability('What are the laws on construction permits in NYC parks?', { area: 'laws' }))
      .not.toMatchObject({ invocation: { id: 'parks.capital_projects' } });
  });

  it('looks up capital work near Pacific Street across phases unless the question limits the phase', () => {
    const question = 'Look up NYC Parks capital work near 314 Pacific St.';
    const location = { label: '314 Pacific St, Brooklyn 11201', point: [-73.98814, 40.68732] as [number, number] };
    expect(resolveCapability(question, { area: 'neighborhood' })).toMatchObject({ invocation: { id: 'parks.capital_projects' } });
    const request = parseParkProjectQuestion(question, location);
    expect(request).toMatchObject({ kind: 'ready', parameters: { filter: 'all' } });
    if (request.kind !== 'ready') throw new Error('Expected a capital project lookup');
    const { nearby } = searchParkProjectSnapshot(snapshot, request.parameters);
    expect(new Set(nearby.map(match => match.project.id)).size).toBe(8);
    expect(nearby[0]).toMatchObject({ project: { id: 10254, phase: 'design' }, site: { name: 'Boerum Park' } });
    expect(parseParkProjectQuestion('Show ongoing Parks capital work near 314 Pacific St.', location))
      .toMatchObject({ parameters: { filter: 'construction' } });
    expect(parseParkProjectQuestion('Show Parks capital construction near 314 Pacific St.', location))
      .toMatchObject({ parameters: { filter: 'construction' } });
    expect(resolveCapability('What permits are required for Parks capital work?', { area: 'laws' }))
      .not.toMatchObject({ invocation: { id: 'parks.capital_projects' } });
  });
});
