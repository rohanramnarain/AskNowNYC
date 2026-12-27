import manifest from './timepoints-manifest.json';

export const timepointSource = 'https://data.ny.gov/Transportation/MTA-Bus-Route-Segment-Speeds-Beginning-2025/kufs-yh3x';
export const timepointProvenance = '/bus-performance/TIMEPOINT-PROVENANCE.json';
export const timepointExample = 'Compare B41 Limited northbound weekdays in the morning from Flatbush Av/Church Av to Flatbush Av/Empire Blvd.';
export const timepointMonths = ['2025-11', '2026-11'] as const;
export const timepointRouteIds = manifest.routeIds;
type Month = typeof timepointMonths[number];
export type TimepointService = 'Local' | 'Limited' | 'SBS' | 'Express' | 'School' | 'School Limited';
export type TimepointDirection = 'N' | 'S' | 'E' | 'W';
export const timepointDirections: Record<TimepointDirection, string> = { N: 'Northbound', S: 'Southbound', E: 'Eastbound', W: 'Westbound' };
export type TimepointWindow = 'all' | 'morning' | 'midday' | 'evening' | number;
export const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type TimepointDay = 'all' | 'weekdays' | 'weekends' | typeof dayNames[number];
export type TimepointQuery = {
  kind: 'timepoints'; route: string; months: Month[]; day: TimepointDay; window: TimepointWindow;
  direction?: TimepointDirection; service?: TimepointService; order?: string; from?: string; to?: string;
  eitherDirection?: true;
};

export type TimepointSelection = {
  route: string; direction: TimepointDirection; service: TimepointService; order: string;
  from: { id: string; label: string }; to: { id: string; label: string };
};

const explicitTimepoints = /\b(?:timepoints?|stop[- ]to[- ]stop|bus segments?)\b/i;
const spatialPair = /\bfrom\s+(.+?)\s+(?:to|→)\s+(.+)|\bbetween\s+(.+?)\s+and\s+(.+)/i;
const monthOnly = /^(?:20\d{2}-\d\d|(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\s+20\d{2})$/i;
const destinationSuffix = /\s*,\s*|\s+(?:\(?order\s+\d|weekdays?\b|weekends?\b|(?:during|on|for|in)\s+(?:weekdays?\b|weekends?\b|(?:the\s+)?(?:morning|midday|evening)\b|(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|nov(?:ember)?\b|20\d{2}-\d\d\b)|(?:at|around)\s+\d)/i;
const servicePatterns = [
  ['School Limited', /\bschool limited\b/i],
  ['School', /\bschool\b/i],
  ['Limited', /\b(?:limited|ltd)\b/i],
  ['Local', /\blocal\b/i],
  ['SBS', /\b(?:SBS|select bus service)\b/i],
  ['Express', /\b(?:express|exp)\b/i],
] as const;

export function asksForTimepoints(question: string, routeMention: boolean) {
  if (explicitTimepoints.test(question)) return true;
  if (!routeMention) return false;
  const pair = spatialPair.exec(question);
  if (!pair) return false;
  const first = (pair[1] ?? pair[3]).trim();
  return !monthOnly.test(first) && !/^(?:\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?|20\d{2})$/i.test(first);
}

export function timepointDayLabel(day: TimepointDay) {
  return day === 'all' ? 'All days' : day.slice(0, 1).toUpperCase() + day.slice(1);
}

function hourLabel(hour: number) {
  return `${hour % 12 || 12} ${hour >= 12 && hour < 24 ? 'p.m.' : 'a.m.'}`;
}

export function timepointWindowLabel(window: TimepointWindow) {
  if (typeof window === 'number') return `${hourLabel(window)}–${hourLabel(window + 1)}`;
  return { all: 'All hours', morning: '7–10 a.m.', midday: '10 a.m.–4 p.m.', evening: '4–7 p.m.' }[window];
}

function dayFilter(question: string): TimepointDay | undefined {
  if (/\ball days\b/i.test(question)) return 'all';
  if (/\bweekends?\b/i.test(question)) return 'weekends';
  if (/\bweekdays?\b/i.test(question)) return 'weekdays';
  return dayNames.find(day => new RegExp(`\\b${day}s?\\b`, 'i').test(question));
}

function hourFilter(question: string): TimepointWindow | undefined {
  if (/\ball hours\b/i.test(question)) return 'all';
  const hour = /\bhour\s+(\d{1,2})\b/i.exec(question);
  if (hour && Number(hour[1]) < 24) return Number(hour[1]);
  const clock = /\b(?:at|around)\s+(\d{1,2})(?::00)?\s*([ap])\.?m\.?(?=\W|$)/i.exec(question);
  if (clock && Number(clock[1]) >= 1 && Number(clock[1]) <= 12) return Number(clock[1]) % 12 + (clock[2].toLowerCase() === 'p' ? 12 : 0);
  if (/\b(?:mornings?(?: rush)?|7\s*(?:a\.?m\.?)?\s*(?:to|[-–])\s*10\s*a\.?m\.?)\b/i.test(question)) return 'morning';
  if (/\bmidday\b/i.test(question)) return 'midday';
  if (/\b(?:evening|afternoon) rush\b/i.test(question)) return 'evening';
}

export function parseTimepoints(question: string, route: string, requestedMonths: string[]): TimepointQuery | string {
  if (requestedMonths.some(month => !timepointMonths.some(published => published === month))) {
    return 'The timepoint snapshot covers November 2025 and November 2026. Pick one or both of those months.';
  }
  const window = hourFilter(question);
  const ambiguousClock = /\b(?:hours?\s+\d|\d{1,2}:\d{2}|\d{1,2}\s*[ap]\.?m\b|early morning|late morning|overnight|off[- ]peak|rush hour)\b/i;
  if (ambiguousClock.test(question) && window === undefined) {
    return 'Choose all hours, morning, midday, evening rush, or a whole starting hour such as 2 p.m.';
  }
  if (/\bweekends?\b/i.test(question) && /\bweekdays?\b/i.test(question)) {
    return 'Choose weekdays, weekends, or all days for the timepoint comparison.';
  }
  const direction = (Object.keys(timepointDirections) as TimepointDirection[])
    .find(value => new RegExp(`\\b${timepointDirections[value].slice(0, -5)}[- ]?bound\\b`, 'i').test(question));
  const service = servicePatterns.find(([, pattern]) => pattern.test(question))?.[0] ?? (route.endsWith('+') ? 'SBS' : undefined);
  const pair = spatialPair.exec(question);
  const ordered = !!pair?.[1];
  const from = (pair?.[1] ?? pair?.[3])?.trim().replace(/^["“]|["”]$/g, '');
  const to = (pair?.[2] ?? pair?.[4])?.split(destinationSuffix)[0]?.trim().replace(/^["“]|["”?.!]$/g, '');
  const recognizable = from && to && !monthOnly.test(from);
  return {
    kind: 'timepoints', route, months: requestedMonths.length ? requestedMonths as Month[] : [...timepointMonths],
    day: dayFilter(question) ?? 'weekdays', window: window ?? 'all',
    ...(direction ? { direction } : {}), ...(service ? { service } : {}),
    ...(recognizable ? { from, to, ...(!ordered && !direction ? { eitherDirection: true } : {}) } : {}),
    ...(ordered && /\border\s+(\d+)\b/i.test(question) ? { order: /\border\s+(\d+)\b/i.exec(question)?.[1] } : {}),
  };
}

export function refineTimepoints(previous: TimepointQuery, question: string): TimepointQuery | string {
  if (/\b(?:other|opposite|reverse) direction\b/i.test(question)) {
    const { direction, order, ...rest } = previous;
    return { ...rest, from: previous.to, to: previous.from,
      ...(direction ? { direction: ({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[direction] } : {}) };
  }
  const day = dayFilter(question);
  const window = hourFilter(question);
  if (day === undefined && window === undefined) return 'Choose a calendar day group or reporting hour for this timepoint pair.';
  return { ...previous, day: day ?? previous.day, window: window ?? previous.window };
}

export function selectedTimepointQuestion(query: TimepointQuery, pair: TimepointSelection) {
  const window = typeof query.window === 'number' ? `hour ${query.window}`
    : ({ all: 'all hours', morning: 'morning', midday: 'midday', evening: 'evening rush' } as const)[query.window];
  return `Compare ${timepointDayLabel(query.day).toLowerCase()} ${window} timepoints on ${pair.route} ${pair.service} ${timepointDirections[pair.direction].toLowerCase()} from stop ${pair.from.id} to stop ${pair.to.id}, order ${pair.order}, in ${query.months.join(' and ')}.`;
}
