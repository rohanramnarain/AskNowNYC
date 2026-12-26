import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';

export const restaurantDataset = 'https://data.cityofnewyork.us/d/43nn-pn8j';
export const abcEats = 'https://a816-health.nyc.gov/ABCEatsRestaurants/';
export const restaurantProvenance = `${import.meta.env?.BASE_URL ?? '/'}restaurants/PROVENANCE.json`;
export const restaurantPrompt = 'Which NYC street address or restaurant name should I check?';
export const restaurantDraft = 'Which restaurants near [NYC address] have a posted A grade?';
export const restaurantExample = restaurantDraft.replace('[NYC address]', '360 Adams St, Brooklyn,');
export const restaurantNameExample = 'What is the restaurant inspection grade for Norm’s Pizza?';

export type GradeFilter = 'A' | 'B' | 'C' | 'pending' | 'closed' | 'all';
export type RestaurantQuery = { location?: MapLocation; name?: string; borough?: string; grade: GradeFilter };

const place = /\b(?:near(?:by|est)?|around|close to|within|on my block)\b/i;
const venue = /\b(?:restaurants?|food establishments?|cafes?|cafés?)\b/i;
const gradeDescriptor = String.raw`(?:inspection(?:[-\s]+letter)?|letter(?:[-\s]+inspection)?)`;
const inspectionGrade = String.raw`${gradeDescriptor}[-\s]+grades?`;
const gradeLabel = String.raw`(?:${gradeDescriptor}[-\s]+)?grades?`;
const grades = new RegExp(String.raw`\b(?:([abc])[-\s]+${gradeLabel}|${gradeLabel}(?:\s+of)?[- :]+([abc]))\b`, 'i');
const pending = /\b(?:grades? pending|pending (?:inspection |letter )?grades?)\b/i;
const closures = /\b(?:closed|closures?|shut down)\b/i;
const intent = /\b(?:restaurant\s+(?:health\s+)?(?:inspection(?:s| grades?)?|grades?)|health\s+(?:inspection(?:s| grades?)?|grades?)|abceats)\b/i;
const gradesForVenues = new RegExp(String.raw`\b(?:health |food safety )?(?:${inspectionGrade}|health grades?)\s+(?:for|of|at)\s+(?:the\s+)?${venue.source}`, 'i');
const venuesWithGrades = new RegExp(String.raw`${venue.source}\s+(?:with|that (?:has|have))\s+(?:(?:an?|the|posted|health)\s+)*${inspectionGrade}\b`, 'i');
const restaurantNameLead = new RegExp(String.raw`^\s*(?:please\s+)?(?:(?:what(?:'s|\s+(?:is|was))|show(?: me)?|find|check|look up)\s+)?(?:the\s+)?(?:(?:restaurant|health|food safety)\s+)*(?:${gradeDescriptor}\s*)?(?:grades?|inspections?|results?)?\s*(?:(?:for|of|at)\s+)?(?:(?:the\s+)?restaurant(?:\s+named)?\s+)?`, 'i');
const legal = /\b(?:laws?|legally|legal|regulations?|required|rules?|how (?:does|do|are)|how often|what does .{1,26} mean|complain|report (?:a|an|this)|file a complaint)\b/i;
const otherData = /\b(?:licen[cs]es?|liquor perm|outdoor dining permits?)\b/i;

export const restaurantRecordUrl = (id: string) => `${abcEats}#!/Search/${id}`;

export function isRestaurantQuestion(question: string) {
  return !legal.test(question) && !otherData.test(question) && (intent.test(question)
    || gradesForVenues.test(question) || venuesWithGrades.test(question)
    || venue.test(question) && (grades.test(question) || pending.test(question) || closures.test(question) && place.test(question)));
}

export function parseRestaurantQuestion(question: string, location?: MapLocation) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'This snapshot covers NYC restaurant inspections in the five boroughs.' } as const;
  }
  const address = findAddressSpan(question, question.length, true);
  const raw = address ? `${question.slice(0, address.start)} ${question.slice(address.end)}` : question;
  const terms = raw.replace(/[“”‘’]/g, char => char === '‘' || char === '’' ? "'" : '"');
  const match = grades.exec(terms);
  const filter = pending.test(terms) ? 'pending' : closures.test(terms) && !/^\s*(?:is|was|did)\b/i.test(terms) ? 'closed'
    : match ? (match[1] ?? match[2]).toUpperCase() as 'A' | 'B' | 'C' : 'all';
  const boroughMatch = /(?:,\s*|\s+in\s+)((?:the )?Bronx|Brooklyn|Manhattan|Queens|Staten Island)\s*[?!.]*$/i.exec(terms);
  const borough = boroughMatch?.[1].replace(/^the\s+/i, '');
  const text = boroughMatch ? terms.slice(0, boroughMatch.index) : terms;
  const name = text
    .replace(restaurantNameLead, '')
    .replace(/^\s*(?:is|was)\s+(.+?)\s+closed\s*[?!.]*$/i, '$1')
    .replace(/\bnear\s*[,?.!]*\s*$/i, '')
    .replace(/^[\s"“]+|[\s"”?,!.]+$/g, '').trim();
  const generic = /^\s*(?:which|where|how many|list)\b/i.test(text) || gradesForVenues.test(text) || venuesWithGrades.test(text)
    || venue.test(text) && (place.test(text) || Boolean(match))
    || intent.test(text) && !/\b(?:for|of|at)\s+\p{L}/iu.test(text) && !/^\s*what.*\b(?:for|of|at)\b/i.test(text);
  const unresolved = !location && (address || place.test(text) || /\[NYC address\]/i.test(text));
  const restaurantName = !generic && name.length >= 2 ? name : undefined;
  if (unresolved || (!location && !restaurantName)) return { kind: 'clarify', missing: 'place', prompt: restaurantPrompt } as const;
  return { kind: 'ready', parameters: { location, name: restaurantName, borough, grade: filter } satisfies RestaurantQuery } as const;
}
