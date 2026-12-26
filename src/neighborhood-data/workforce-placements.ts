import { hasAddressText } from '../addresses/address-span';

export const placementSource = 'https://workforcedata.nyc.gov/en/data-stories/industry-placements';
export const placementDefinitions = 'https://workforcedata.nyc.gov/en/common-metrics-for-workforce-development';
export const placementExample = 'What share of retail job placements through participating workforce programs were full time?';
export const placementComparison = 'Compare full-time and part-time workforce program placements across the six industries.';

const industries = {
  '56': /\b(?:admin(?:istrative)? (?:and|&) waste(?: services)?|waste services|naics\s+56)\b/i,
  '48-49': /\b(?:transportation(?: (?:and|&) warehousing)?|warehousing|naics\s+48(?:\s*-\s*49)?|naics\s+49)\b/i,
  '72': /\b(?:accommodation(?: (?:and|&) food services?)?|food services?|naics\s+72)\b/i,
  '62': /\b(?:health\s*care(?: (?:and|&) social assistance)?|social assistance|naics\s+62)\b/i,
  '44-45': /\b(?:retail(?: trade)?|naics\s+44(?:\s*-\s*45)?|naics\s+45)\b/i,
  '54': /\b(?:professional(?:,? scientific)? (?:and|&) technical services|technical services|naics\s+54)\b/i,
};

const placements = /\b(?:placements?|placed (?:in|into))\b/i;
const workforceContext = /\b(?:workforce|participating programs?|full[ -]?time|part[ -]?time|by industry|across (?:the )?(?:six )?industries)\b/i;
const jobHelp = /^(?:where|how (?:can|do|should) (?:i|we))\b.*\b(?:apply|enroll|join|find|sign up|get help)\b/i;
const otherMeasure = /\b(?:how many|counts?|number of|wages?|salary|earnings?|median|retention|job openings?|vacanc(?:y|ies)|probability|chances?)\b/i;
const otherDenominator = /\b(?:share|fraction|percent(?:age)?|proportion) of (?:the )?(?:(?:all )?(?:full[ -]?time|part[ -]?time)|all)(?:\s+(?:nyc|job|program|workforce))*\s+placements?\b/i;
const otherCohort = /\b(?:under|over|above|below|younger than|older than)\s*\d+\b|\b(?:age(?:d|s)?\s+\d+|\d+\s*(?:and up\b|and over\b|and older\b|or older\b|years? old\b|\+)|\d+\s*(?:-|to)\s*\d+\s*(?:years? old|year olds?))|\b(?:all ages|youth|teens?|young adults?|seniors?|women|men|by age|by sex|by gender|by race|by ethnicity)\b/i;
const studyCohort = /\b(?:age(?:d|s)?\s+)?25\s*(?:\+|(?:and|or)\s+(?:older|over)\b|and up\b)/gi;
const studyCohortAtEnd = new RegExp(`${studyCohort.source}\\s*[.!?]*$`, 'i');
const studyPeriod = /\b(?:q1\s+2017|2017\s+q1)\s*(?:through|to|until|-|and)\s*(?:q2\s+2025|2025\s+q2)\b/i;
const otherPeriod = /\b(?:19|20)\d{2}\b|\b(?:q[1-4]|recent|currently|today|latest|last year|this year|this quarter|last quarter|since the pandemic|each year|by year|annual|quarterly)\b/i;
const otherScope = /\b(?:manhattan|brooklyn|bronx|queens|staten island|boroughs?|zip codes?|neighbou?rhoods?|states?|nationwide|nationally|new york state|workforce\s*1|nycha|hra|sbs|wioa|specific programs?|individual programs?|by program|by agenc(?:y|ies)|labor market|all (?:nyc|new york city) workers)\b/i;
const comparisonRequest = /\b(?:by industr(?:y|ies)|across (?:the )?(?:(?:all|six|6) )?industries|(?:all|six|6|which) industries|industry (?:breakdown|comparison|splits?))\b/i;

function matchIndustries(text: string) {
  return Object.entries(industries).flatMap(([code, pattern]) => pattern.test(text) ? [code] : []);
}

export function isWorkforcePlacementQuestion(text: string) {
  return !jobHelp.test(text) && placements.test(text) && (workforceContext.test(text) || matchIndustries(text).length > 0);
}

export function endsWithWorkforcePlacementCohort(text: string) {
  return studyCohortAtEnd.test(text) && isWorkforcePlacementQuestion(text);
}

type PlacementRequest = { scope: 'industries'; codes: string[] } | { scope: 'unavailable'; message: string };

export function parseWorkforcePlacementQuestion(question: string): PlacementRequest {
  const text = question.replace(/[‐‑‒–—]/g, '-').replace(/\s+/g, ' ');
  if (otherMeasure.test(text)) {
    return { scope: 'unavailable', message: 'The industry study publishes percentage shares. View the Workforce Data Portal for its published placement counts and other measures.' };
  }
  if (otherDenominator.test(text)) {
    return { scope: 'unavailable', message: 'This snapshot reports the full-time and part-time shares within an industry. View the industry story for other placement comparisons.' };
  }
  if (otherScope.test(text) || hasAddressText(text.replace(studyPeriod, '')) || otherCohort.test(text.replace(studyCohort, ''))) {
    return { scope: 'unavailable', message: 'The study covers participating programs together and clients age 25 and older. The local industry split has no borough, address, individual program, or subgroup figures.' };
  }
  if (otherPeriod.test(text.replace(studyPeriod, ''))) {
    return { scope: 'unavailable', message: 'The local industry split covers the full study period, Q1 2017 through Q2 2025. View the Workforce Data Portal for other published measures and dates.' };
  }
  const codes = matchIndustries(text);
  if (codes.length || comparisonRequest.test(text)) return { scope: 'industries', codes };
  return { scope: 'unavailable', message: 'Name an industry such as Retail Trade, or ask for a comparison across the six published industries.' };
}

type Industry = { industry: string; naics: string; fullTime: number; partTime: number };
type PlacementResult =
  | { kind: 'placements'; from: string; through: string; minimumAge: number; fullTimeMinimumHours: number; rows: Industry[]; replay: string }
  | { kind: 'placements-unavailable'; message: string };

export async function lookupWorkforcePlacement(request: PlacementRequest): Promise<PlacementResult> {
  if (request.scope === 'unavailable') return { kind: 'placements-unavailable', message: request.message };
  const { default: snapshot } = await import('./workforce-placements-snapshot.json');
  const { from, through, minimumAge, fullTimeMinimumHours } = snapshot;
  const rows = request.codes.length ? snapshot.rows.filter(row => request.codes.includes(row.naics)) : snapshot.rows;
  const replay = request.codes.length
    ? `What share of workforce program placements in ${rows.map(row => row.industry).join('; ')} were full time for clients ${minimumAge}+ from ${from} through ${through}?`
    : placementComparison;
  return { kind: 'placements', from, through, minimumAge, fullTimeMinimumHours, rows, replay };
}
