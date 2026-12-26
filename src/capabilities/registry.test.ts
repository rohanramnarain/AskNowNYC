import { describe, expect, it, vi } from 'vitest';
import {
  capabilities, executeCapability, lawInvocation, mapCapabilityExamples, mapInvocation, questionCollections, resolveCapability,
  type SearchArea,
} from './registry';

const point = { label: '375 Greenwich St, Manhattan 10013', point: [-74.01, 40.72] as [number, number] };
const resolve = (question: string, area: SearchArea = 'laws') => resolveCapability(question, { area });

describe('registered civic capabilities', () => {
  it.each([
    ['§ 27-2029', 'law.search'],
    ['Which Charter section sets up community boards?', 'law.search'],
    ['How warm must my NYC apartment be overnight?', 'law.rule_summary'],
    ['Can I ask for window guards if I don’t have kids?', 'law.rule_summary'],
    ['What City Council district is 375 Greenwich St in?', 'geography.districts'],
    ['What permits are around 375 Greenwich St?', 'neighborhood.records'],
    ['What outdoor dining is nearby 375 Greenwich St after tonight?', 'neighborhood.records'],
    ['Show pending liquor applications near 375 Greenwich St', 'neighborhood.records'],
    ['How many 311 service requests were made in Brooklyn CD 4 in October 2026?', 'boardstat.monthly_requests'],
    ['What was Brooklyn Community Board 4’s adopted budget for FY2027?', 'budget.community_board_adopted'],
    ['How many e-bike summonses were reported in Brooklyn Community District 4 in 2025?', 'bikestat.summonses'],
    ['How much is the fine for an e-bike ticket?', 'law.search'],
    ['What street trees are near 360 Adams St, Brooklyn?', 'street_trees.nearby'],
    ['How many trees are around 360 Adams St, Brooklyn?', 'street_trees.nearby'],
    ['Do I need a permit to prune a street tree near 360 Adams St?', 'law.search'],
    ['How does summer heat around 375 Greenwich St, Manhattan compare with the rest of NYC?', 'heat.outdoor_exposure'],
    ['How hot is it outside near 375 Greenwich St in summer?', 'heat.outdoor_exposure'],
    ['How hot is it outside my apartment at 350 5 Ave in summer?', 'heat.outdoor_exposure'],
    ['Can you compare outdoor heat around 11 Home St, Bronx?', 'heat.outdoor_exposure'],
    ['How hot does it get in Oakland Gardens, NY', 'heat.outdoor_exposure'],
    ['How hot can it get near 375 Greenwich St?', 'heat.outdoor_exposure'],
    ['How hot can my apartment get in summer?', 'law.search'],
    ['How hot can my apartment get in summer before my building needs to provide air conditioning?', 'law.search'],
    ['What temperature should my building stay at in the summer?', 'law.search'],
    ['How hot is it outside near 375 Greenwich St today?', 'heat.outdoor_exposure'],
    ['How many 311 heating complaints were made in Brooklyn CD 4 in October 2026?', 'boardstat.monthly_requests'],
    ['Show the adopted budget for the same community board in FY2027.', 'budget.community_board_adopted'],
    ['What does the NYC Charter say about community board budgets?', 'law.search'],
    ['Where is the NYC law about 311?', 'law.search'],
    ['What did I have for breakfast?', 'law.search'],
  ])('matches %s to %s', (question, id) => expect(resolve(question)).toMatchObject({
    kind: 'ready', invocation: { id, parameters: { question } },
  }));

  it('identifies fallback decisions without changing which capability runs', () => {
    expect(resolve('Who won the Super Bowl?', 'neighborhood')).toMatchObject({
      basis: 'law-fallback', invocation: { id: 'law.search' },
    });
    expect(resolve('Who won the Super Bowl?', 'public-hearings')).toMatchObject({
      basis: 'selected-area', invocation: { id: 'dcas.public_hearings' },
    });
    const citation = resolve('NYC Administrative Code § 27-2029', 'neighborhood');
    expect(citation).toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
    expect(citation).not.toHaveProperty('basis');
  });

  it('resolves ambiguity only for genuine district and public-record requests', () => {
    const question = 'Which Council district covers 375 Greenwich St, and what liquor licenses are nearby?';
    expect(resolve(question)).toEqual({ kind: 'choose', prompt: 'Do you want the district map or nearby public records?',
      choices: [mapInvocation('boundaries', question), mapInvocation('neighborhood', question)] });
    expect(resolve(question, 'boundaries')).toMatchObject({ kind: 'ready', invocation: { id: 'geography.districts' } });
    expect(resolve(question, 'neighborhood')).toMatchObject({ kind: 'ready', invocation: { id: 'neighborhood.records' } });
    expect(resolve('Do I need a license to sell goods on the sidewalk?', 'neighborhood')).toMatchObject({
      kind: 'ready', invocation: { id: 'law.rule_summary' },
    });
  });

  it('asks for a needed place and keeps named districts and map overview queries usable', () => {
    expect(resolve('What’s licensed near me?')).toEqual({
      kind: 'missing', invocation: mapInvocation('neighborhood', 'What’s licensed near me?'),
      prompt: 'What NYC street address or covered community district should I look around?',
    });
    expect(resolve('Which precinct covers this address?')).toEqual({
      kind: 'missing', invocation: mapInvocation('boundaries', 'Which precinct covers this address?'),
      prompt: 'Which NYC address or district would you like to map?',
    });
    expect(resolve('Show all school districts')).toMatchObject({ kind: 'ready', invocation: { id: 'geography.districts' } });
    expect(resolve('Brooklyn Community District 4', 'neighborhood')).toMatchObject({
      kind: 'ready', invocation: { id: 'neighborhood.records' },
    });
    expect(resolveCapability('What’s licensed near the same address?', { area: 'neighborhood', location: point })).toEqual({
      kind: 'ready', invocation: mapInvocation('neighborhood', 'What’s licensed near the same address?', point),
    });
  });

  it('keeps outdoor heat selected while editing and asks for a place when it needs one', () => {
    const question = 'How exposed is my block to summer heat?';
    expect(resolve(question)).toEqual({
      kind: 'missing', invocation: mapInvocation('urban-heat', question),
      prompt: 'Which NYC street address or neighborhood should I check for outdoor heat exposure?',
    });
    expect(resolveCapability(question, { area: 'laws', location: point })).toEqual({
      kind: 'ready', invocation: mapInvocation('urban-heat', question, point),
    });
    expect(resolve('375 Greenwich St, Manhattan', 'urban-heat')).toEqual({
      kind: 'ready', invocation: mapInvocation('urban-heat', '375 Greenwich St, Manhattan'),
    });
    expect(resolve('How', 'urban-heat')).toMatchObject({ kind: 'missing', invocation: { id: 'heat.outdoor_exposure' } });
    expect(resolve('Oakland Gardens, Queens', 'urban-heat')).toMatchObject({ kind: 'ready', invocation: { id: 'heat.outdoor_exposure' } });
    expect(resolveCapability('How hot near 375 Greenw', { area: 'urban-heat', hasAddressFragment: true })).toMatchObject({
      kind: 'ready', invocation: { id: 'heat.outdoor_exposure' },
    });
    expect(resolve('How warm must my NYC apartment be overnight?', 'urban-heat')).toMatchObject({
      kind: 'ready', invocation: { id: 'law.rule_summary' },
    });
    expect(resolveCapability('What’s licensed near the same address?', { area: 'urban-heat', location: point })).toMatchObject({
      kind: 'ready', invocation: { id: 'neighborhood.records' },
    });
  });

  it('uses BikeStat for district shorthand in the selected mode and still recognizes explicit law and map questions', () => {
    const shorthand = 'Brooklyn Community District 4 in 2025';
    expect(resolve(shorthand, 'bikestat')).toEqual({ kind: 'ready', invocation: mapInvocation('bikestat', shorthand) });
    expect(resolve(shorthand)).toMatchObject({ kind: 'choose' });
    expect(resolve('How much is the fine for an e-bike ticket?', 'bikestat')).toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
    expect(resolve('Which council district covers 375 Greenwich St?', 'bikestat')).toMatchObject({ kind: 'ready', invocation: { id: 'geography.districts' } });
  });

  it('routes playground questions and the selected address flow while preserving legal requests', () => {
    expect(resolve('Which wheelchair-accessible playgrounds with accessible restrooms are near 360 Adams St?'))
      .toMatchObject({ kind: 'ready', invocation: { id: 'playgrounds.nearby' } });
    expect(resolve('360 Adams St, Brooklyn', 'playgrounds'))
      .toMatchObject({ kind: 'ready', invocation: { id: 'playgrounds.nearby' } });
    expect(resolve('What NYC rules govern dogs in playgrounds?', 'playgrounds'))
      .toMatchObject({ kind: 'ready', invocation: { id: 'law.search' } });
  });

  it('validates the question and coordinates before calling a registered executor', () => {
    const executors = { law: vi.fn(), map: vi.fn(), boardstat: vi.fn(), budget: vi.fn() };
    expect(resolve('   ')).toEqual({ kind: 'invalid' });
    expect(resolve('a'.repeat(501))).toEqual({ kind: 'invalid' });
    expect(executeCapability(lawInvocation('law.search', ' '), executors)).toBe(false);
    expect(executeCapability(mapInvocation('boundaries', 'Which district?', { ...point, point: [NaN, 40] }), executors)).toBe(false);
    expect(executors.law).not.toHaveBeenCalled();
    expect(executors.map).not.toHaveBeenCalled();
    expect(executeCapability(mapInvocation('boundaries', ' Which district? ', point), executors)).toBe(true);
    expect(executors.map).toHaveBeenCalledExactlyOnceWith('boundaries', 'Which district?', point);
  });

  it('runs every registered suggestion through its executor and labels the benchmark source-search deck honestly', () => {
    const examples = [...questionCollections.everyday, ...questionCollections.benchmark,
      ...mapCapabilityExamples('neighborhood'), ...mapCapabilityExamples('boundaries'), ...mapCapabilityExamples('urban-heat')];
    expect(questionCollections.benchmark).toHaveLength(14);
    expect(questionCollections.benchmark.every(({ invocation }) => invocation.id === 'law.search')).toBe(true);
    expect(questionCollections.everyday.find(({ id }) => id === 'dogs')?.invocation.id).toBe('law.rule_summary');
    expect(questionCollections.everyday.find(({ id }) => id === 'hot-water')?.invocation.id).toBe('law.rule_summary');

    for (const { invocation } of examples) {
      const entry = capabilities[invocation.id];
      const executors = { law: vi.fn(), map: vi.fn(), boardstat: vi.fn(), budget: vi.fn() };
      const { question } = invocation.parameters;
      expect(entry.templates.some(template => template.invocation === invocation), question).toBe(true);
      expect(executeCapability(invocation, executors), question).toBe(true);
      if (entry.area === 'laws') {
        expect(executors.law).toHaveBeenCalledExactlyOnceWith(question, invocation.id);
        expect(executors.map).not.toHaveBeenCalled();
      } else if (entry.area === 'boardstat') {
        expect(executors.boardstat).toHaveBeenCalledExactlyOnceWith(question);
        expect(executors.law).not.toHaveBeenCalled();
        expect(executors.map).not.toHaveBeenCalled();
      } else if (entry.area === 'community-budget') {
        expect(executors.budget).toHaveBeenCalledExactlyOnceWith(question);
        expect(executors.law).not.toHaveBeenCalled();
        expect(executors.map).not.toHaveBeenCalled();
        expect(executors.boardstat).not.toHaveBeenCalled();
      } else {
        expect(executors.map).toHaveBeenCalledExactlyOnceWith(entry.area, question, undefined);
        expect(executors.law).not.toHaveBeenCalled();
      }
    }
  });
});
