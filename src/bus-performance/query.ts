import routes from './routes-v1.json';
import { asksForTimepoints, parseTimepoints, refineTimepoints, timepointRouteIds, type TimepointQuery } from './timepoint-query';

export const busSpeedSource = 'https://data.ny.gov/Transportation/MTA-Bus-Speeds-Beginning-2015/cudb-vcni';
export const busTime = { label: 'Open MTA Bus Time', url: 'https://bustime.mta.info/' };
export const b41Explorer = 'https://chromatika.net/experiments/B41/';
export const busExample = 'Did the B41 get faster after the Flatbush bus lanes opened?';
export const busMonthlyExample = 'Compare weekday speeds on the M15 SBS in November 2025 and November 2026.';
export const busRoutePrompt = 'Which NYC bus route should I check? Enter a route ID such as B41, M15 SBS, or SIM1.';
export const busFirstMonth = '2025-11';
export const busLatestMonth = '2026-11';

const routePattern = /\b((?:BXM|SIM|BM|QM|BX|B|M|Q|S|T|X|J|L)\s*-?\s*\d{1,3}[A-D]?)(\+)?(?=$|[^\w+])/gi;
const routeCatalog = new Set(routes);
const routeIds = (text: string) => [...new Set([...text.matchAll(routePattern)]
  .map(match => (match[1].replace(/[\s-]/g, '') + (match[2] ?? '')).toUpperCase()))];
const performance = /\b(?:speeds?|faster|slower|travel times?|trip times?|ride times?|bus lanes?|busway|on[- ]time|reliability|bunching|headways?|frequency|how (?:fast|slow|long))\b/i;
const busTopic = /\b(?:bus(?:es)?|busway|SBS|Select Bus Service)\b/i;
const busProject = /\b(?:flatbush(?:\s+(?:ave?\.?|avenue))?\s+(?:bus(?:\s+lanes?|way)|lanes?)|B41\b.*\b(?:busway|bus lanes?))\b/i;
const legal = /\b(?:law|laws|legal|illegal|regulations?|rules?|fine|tickets?|enforcement|parking)\b/i;
const live = /\b(?:live|real[- ]time|right now|next|arriv(?:e|es|al|als|ing)|when (?:is|does|will)|how (?:far away|soon)|wait time)\b/i;
const minutes = /\b(?:how long (?:is|does|will)|in minutes|trip time|travel time|ride time)\b/i;
const historicalScope = /\b(?:historical|used to|last|before|after|average|typical|20\d{2})\b/i;

export function isBusArrivalQuestion(question: string) {
  return (routeIds(question).length > 0 || busTopic.test(question)) && live.test(question)
    && !legal.test(question) && !busProject.test(question)
    && !historicalScope.test(question) && !/\b(?:school bus|bus lane|shuttle bus|tour buses?)\b/i.test(question);
}

export function isBusPerformanceQuestion(question: string) {
  const hasRoute = routeIds(question).length > 0;
  return !legal.test(question) && !isBusArrivalQuestion(question)
    && (busProject.test(question) || performance.test(question) && (busTopic.test(question) || hasRoute)
      || asksForTimepoints(question, false) && (hasRoute || busTopic.test(question))
      || hasRoute && /\b(?:compare|show)\b/i.test(question) && asksForTimepoints(question, true));
}

const months = 'january february march april may june july august september october november december'.split(' ');
const monthName = '(?:' + months.map(month => month.slice(0, 3) + '(?:' + month.slice(3) + ')?').join('|') + ')';
const monthExpression = new RegExp(`\\b(${monthName})\\.?\\s+(20\\d{2})\\b|\\b(20\\d{2})-(0[1-9]|1[0-2])(?![-\\d])`, 'gi');
const dateExpression = new RegExp(`\\b(?:${monthName}\\.?\\s+\\d{1,2}(?!\\d)(?:st|nd|rd|th)?\\b|\\d{1,2}\\s+${monthName}\\b|20\\d{2}-\\d{2}-\\d{2}\\b)`, 'i');
const dateLanguage = new RegExp(`\\b(?:${monthName}|20\\d{2}|last month|last year|this year|this month|today|yesterday|tomorrow|last week|this week|spring|summer|fall|autumn|winter)\\b`, 'i');
const portion = /\b(?:corridor|segment|timepoints?)\b/i;
const spatialOrigin = new RegExp(`\\bfrom\\s+(?!downtown\\b|the (?:MTA|city)\\b|20\\d{2}\\b|${monthName}\\b)[a-z\\d]`, 'i');
const locationLimit = /\b(?:near|around)\s+(?!the city\b)|\b(?:at|to|via)\s+\d+\s+[a-z\d]+\s+(?:st(?:reet)?|av(?:e(?:nue)?)?|rd|road|pl(?:ace)?)\b/i;
const b41Ends = /\b(?:8(?:th)?|eighth)\s+av(?:e(?:nue)?)?\.?\s+(?:to|and)\s+smith\s+st(?:reet)?\b/i;
const b41Reverse = /\bsmith\s+st(?:reet)?\s+(?:to|and)\s+(?:8(?:th)?|eighth)\s+av(?:e(?:nue)?)?\b/i;
const towards = /\b(?:downtown[- ]bound|toward(?:s)? downtown|inbound)\b/i;
const away = /\b(?:away from downtown|from downtown|outbound)\b/i;
const reverse = /\b(?:other|opposite|reverse) direction\b/i;
const morning = /\b(?:morning|a\.?m\.? rush|7\s*(?:a\.?m\.?)?\s*(?:to|[-–])\s*10(?:\s*a\.?m\.?)?)\b/i;
const midday = /\bmidday\b/i;
const evening = /\b(?:evening rush|afternoon rush|p\.?m\.? rush)\b/i;
const weekend = /\bweekends?\b/i;
const weekdays = /\bweekdays?\b/i;
const offPeak = /\boff[- ]peak\b/i;
const peak = /\b(?:peak|rush hour)\b/i;
const finerTime = /\b(?:[0-9]{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\d{1,2}:\d{2}|morning|afternoon|evening|night|noon|overnight)\b/i;

export type BusPeriod = 'morning' | 'midday' | 'evening';
export type BusDirection = 0 | 1;
export type BusService = 'LCL/LTD' | 'SBS' | 'EXP';
export type BusQuery = TimepointQuery | { kind: 'corridor'; direction: BusDirection; period: BusPeriod }
  | { kind: 'monthly'; route: string; months: string[]; day: '1' | '2'; peak: 'all' | 'Peak' | 'Off-Peak'; service?: BusService };

type Parsed = { kind: 'ready'; parameters: BusQuery } | { kind: 'clarify'; missing: 'bus-route' | 'bus-month'; prompt: string }
  | { kind: 'unsupported'; message: string };
const unavailable = (message: string): Parsed => ({ kind: 'unsupported', message });
const ready = (parameters: BusQuery): Parsed => ({ kind: 'ready', parameters });
const monthPrompt = 'Include one or two months with their years, for example November 2025 and November 2026.';

export function isBareBusRoute(question: string) {
  return /^(?:BXM|SIM|BM|QM|BX|B|M|Q|S|T|X|J|L)\s*-?\s*\d{1,3}[A-D]?\+?(?:\s+(?:SBS|local|limited|express))?[.?!]?$/i.test(question.trim());
}

function findMonths(question: string) {
  return [...new Set([...question.matchAll(monthExpression)].map(([, name, year, isoYear, isoMonth]) =>
    name ? `${year}-${String(months.findIndex(month => month.startsWith(name.slice(0, 3).toLowerCase())) + 1).padStart(2, '0')}` : `${isoYear}-${isoMonth}`))].sort();
}

export function isBusFollowUp(question: string) {
  return /^(?:(?:what|how) about (?:the )?|(?:show|try|check|compare) (?:me )?(?:the )?)?(?:other direction|opposite direction|reverse direction|downtown[- ]bound|away from downtown|morning(?: rush)?|midday|evening rush|afternoon rush|weekdays?|weekends?|peak|off[- ]peak|all hours)[.?!\s]*$/i.test(question.trim());
}

function corridorPeriod(question: string, fallback: BusPeriod = 'morning'): BusPeriod {
  if (evening.test(question)) return 'evening';
  if (midday.test(question)) return 'midday';
  return morning.test(question) ? 'morning' : fallback;
}

function corridorDirection(question: string, fallback: BusDirection = 0): BusDirection {
  if (away.test(question) || b41Reverse.test(question)) return 1;
  if (towards.test(question) || b41Ends.test(question)) return 0;
  if (reverse.test(question)) return fallback === 0 ? 1 : 0;
  return fallback;
}

function refine(previous: BusQuery, question: string): Parsed {
  if (previous.kind === 'timepoints') {
    const refined = refineTimepoints(previous, question);
    return typeof refined === 'string' ? unavailable(refined) : ready(refined);
  }
  if (previous.kind === 'corridor') {
    if (weekend.test(question) || offPeak.test(question) || /^\s*(?:show (?:me )?)?(?:peak|all hours)\b/i.test(question)) {
      return unavailable('This B41 comparison covers weekdays in three time windows. Try morning, midday, or evening rush.');
    }
    return ready({ ...previous, direction: corridorDirection(question, previous.direction), period: corridorPeriod(question, previous.period) });
  }
  if (reverse.test(question) || towards.test(question) || away.test(question) || morning.test(question) || midday.test(question) || evening.test(question)) {
    return unavailable('The MTA route-speed file combines both directions and only splits the day into peak and off-peak.');
  }
  return ready({ ...previous, day: weekend.test(question) ? '2' : weekdays.test(question) ? '1' : previous.day,
    peak: offPeak.test(question) ? 'Off-Peak' : peak.test(question) ? 'Peak' : /\ball hours\b/i.test(question) ? 'all' : previous.peak });
}

function corridorQuestion(question: string): Parsed {
  if (weekend.test(question) || /\b(?:holiday only|including holidays|peak only|off[- ]peak|overnight)\b/i.test(question)) {
    return unavailable('The B41 trip comparison covers weekdays, excluding holidays, in the three published time windows.');
  }
  const years = [...question.matchAll(/\b20\d{2}\b/g)].map(([year]) => year);
  const requestedMonths = findMonths(question);
  const exactDays = /\b(?:dec(?:ember)?\.?\s+1\s*(?:–|-|to|through)\s*19,?\s+2025)\b/i.test(question)
    && /\b(?:dec(?:ember)?\.?\s+1\s*(?:–|-|to|through)\s*18,?\s+2026)\b/i.test(question);
  if (dateExpression.test(question) && !exactDays || years.some(year => year !== '2025' && year !== '2026')
    || requestedMonths.some(month => month !== '2025-12' && month !== '2026-12')
    || /\b(?:last|this)\s+(?:week|month|year)\b|\b(?:today|yesterday|tomorrow|(?:all|the entire month) of dec(?:ember)?)\b/i.test(question)) {
    return unavailable('The B41 trip comparison uses December 1–19, 2025 and December 1–18, 2026.');
  }
  if (finerTime.test(question) && !morning.test(question) && !midday.test(question) && !evening.test(question)
    || /\b\d{1,2}:\d{2}\b/.test(question)
    || /\b\d{1,2}\s*(?:a\.?m|p\.?m)\b/i.test(question) && !/\b7\s*(?:a\.?m\.?)?\s*(?:to|[-–])\s*10\s*a\.?m\b/i.test(question)) {
    return unavailable('Choose a B41 comparison window: morning (7–10 a.m.), midday (10 a.m.–4 p.m.), or evening rush (4–7 p.m.).');
  }
  const directionConflict = towards.test(question) && (away.test(question) || b41Reverse.test(question))
    || away.test(question) && b41Ends.test(question);
  if (directionConflict) return unavailable('Which direction should I compare? Toward Downtown starts at 8 Av. Away from Downtown starts at Smith St.');
  return ready({ kind: 'corridor', direction: corridorDirection(question), period: corridorPeriod(question) });
}

export function parseBusQuestion(question: string, previous?: BusQuery): Parsed {
  if (previous && isBusFollowUp(question)) return refine(previous, question);
  const ids = routeIds(question);
  if (ids.length > 1) return unavailable('Compare one bus route at a time. Which route should I check first?');
  const id = ids[0] ?? (busProject.test(question) ? 'B41' : undefined);
  if (!id) return { kind: 'clarify', missing: 'bus-route', prompt: busRoutePrompt };
  const explicitTimepoint = /\b(?:timepoints?|stop[- ]to[- ]stop|bus segments?)\b/i.test(question);
  const corridor = id === 'B41' && !explicitTimepoint && (b41Ends.test(question) || b41Reverse.test(question) || busProject.test(question));
  if (corridor) {
    const remainder = question.replace(b41Ends, '').replace(b41Reverse, '');
    if (locationLimit.test(remainder) || !b41Ends.test(question) && !b41Reverse.test(question)
      && (spatialOrigin.test(question) || /\bbetween\b/i.test(question))) {
      return unavailable('The B41 trip comparison covers the measured stretch between 8 Av and Smith St.');
    }
    return corridorQuestion(question);
  }
  if (asksForTimepoints(question, ids.length > 0) && (explicitTimepoint || performance.test(question) || /\b(?:compare|show)\b/i.test(question))) {
    const months = findMonths(question);
    if (dateExpression.test(question) || dateLanguage.test(question.replace(monthExpression, ''))) {
      return unavailable('Timepoint travel times are monthly estimates. Choose November 2025 or November 2026, or compare both.');
    }
    if (/\b(?:median|percentiles?|reliability|on[- ]time|bunching|headways?|live|today)\b/i.test(question)) {
      return unavailable('The MTA timepoint data supports average travel times for these two months.');
    }
    const parsed = parseTimepoints(question, id, months);
    return typeof parsed === 'string' ? unavailable(parsed) : ready(parsed);
  }
  if (dateExpression.test(question) || portion.test(question) || locationLimit.test(question)
    || /\bbetween\b/i.test(question) && findMonths(question).length < 2 || spatialOrigin.test(question) || minutes.test(question) || finerTime.test(question)
    || towards.test(question) || away.test(question) || /\b(?:north|south|east|west)bound\b/i.test(question)) {
    return unavailable('This citywide file shows whole-route monthly speeds. It can’t verify individual trip times, exact days, timepoint pairs, or directions.');
  }
  if (/\b(?:on[- ]time|reliability|bunching|headways?|delays?|frequency|holiday)\b/i.test(question)) {
    return unavailable('The citywide file measures speed in miles per hour. It doesn’t measure reliability, frequency, or schedule adherence.');
  }
  const sbs = /\b(?:SBS|select bus service)\b/i.test(question) || id.endsWith('+');
  const local = /\b(?:local|limited|LTD)\b/i.test(question);
  const express = /\b(?:express|EXP)\b/i.test(question);
  if (Number(sbs) + Number(local) + Number(express) > 1) return unavailable('Choose one service group for this comparison.');
  const route = id.replace(/\+$/, '');
  const monthValues = findMonths(question);
  const remainder = question.replace(monthExpression, '');
  if (dateLanguage.test(remainder) || monthValues.length > 2) return { kind: 'clarify', missing: 'bus-month', prompt: monthPrompt };
  if (monthValues.length === 1 && /\b(?:compare|faster|slower|versus|vs)\b/i.test(question)) {
    return { kind: 'clarify', missing: 'bus-month', prompt: 'Add the second month and year to compare.' };
  }
  if (weekend.test(question) && weekdays.test(question)) return unavailable('Choose weekdays or weekends for each monthly comparison.');
  return ready({ kind: 'monthly', route, months: monthValues.length ? monthValues : [busFirstMonth, busLatestMonth],
    day: weekend.test(question) ? '2' : '1', peak: offPeak.test(question) ? 'Off-Peak' : peak.test(question) ? 'Peak' : 'all',
    service: sbs ? 'SBS' : local ? 'LCL/LTD' : express ? 'EXP' : undefined });
}

export function busRouteSuggestions(draft: string, scoped: boolean) {
  const fragment = /(?:^|\s)((?:BXM|SIM|BM|QM|BX|B|M|Q|S|T|X|J|L)\d{0,3}[A-D]?\+?)$/i.exec(draft.trim())?.[1]?.toUpperCase();
  if (!fragment || !/\d/.test(fragment) && !scoped || !scoped && !busTopic.test(draft) && !performance.test(draft)) return [];
  const timepoints = asksForTimepoints(draft, false);
  const catalog = timepoints ? timepointRouteIds : routes;
  return catalog.filter(route => route.startsWith(fragment)).sort((a, b) =>
    Number(b === fragment) - Number(a === fragment) || a.length - b.length || a.localeCompare(b)).slice(0, 5).map(route =>
    timepoints ? { label: `${route} · Bus timepoints`, question: `Compare bus timepoints on ${route} in November 2025 and November 2026.` }
      : { label: `${route} · Monthly bus speeds`, question: `Compare weekday bus speeds on ${route} in November 2025 and November 2026.` });
}

export function hasPublishedRoute(route: string) {
  return routeCatalog.has(route) || routeCatalog.has(route + '+');
}
