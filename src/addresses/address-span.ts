import { outsideAddressQualifier } from './jurisdiction';
import { nycPostalLocalities, zipsForPostalLocality } from './postal-localities';

export interface AddressSpan {
  start: number;
  end: number;
  text: string;
}

const houseNumbers = /(^|[^\p{L}\d§./–-])(\d{1,6}[a-z]?(?:[-–]\d{1,6}[a-z]?)?)[ \t]+/giu;
const citationLead = /(?:§+\s*|\b(?:sections?|chapters?|titles?|paragraphs?|subdivisions?|articles?|citations?)\s*(?:no\.?\s*)?#?\s*)$/iu;
const addressLead = /\b(?:near|nearby|around|at|by|outside|covers?|for|is|in|serves?|overlaps?|contains?|includes?|of|from|to|about|addr(?:ess)?(?:\s+is)?|show(?:\s+me)?|look\s+up|check|find|search(?:\s+for)?|map|try|cerca\s+de|alrededor\s+de)\s*[“"']?\s*$/iu;
const streetWord = /[\p{L}\d]+(?:[’'-][\p{L}\d]+)*/uy;
const streetWordTail = /^[’'-]?[\p{L}\d]+(?:[’'-][\p{L}\d]+)*/u;
const wordBreak = /^(?:and|or|is|are|was|were|can|could|will|would|do|did|does|have|has|had|got|get|may|must|should|why|when|where|what|which|who|near|around|at|in|for|from|since|during|before|after|today|tonight|tomorrow|yesterday|please|right|ever|receives?|receiv(?:ed|ing)|cover(?:s|ed)?|licen[cs](?:e|ed|es|ing)|permits?|apply|application|approved|approval|files?|filed|submits?|submitted|belongs?|own(?:er|ers|s|ed)?|apartments?|apt|unit|suite|floor|fl|zip)$/iu;
const measure = /^(?:a(?:m|pm)?|p(?:m)?|o'clock|btu|rcny|nycrr|am|pm|f|c|celsius|fahrenheit|degrees?|dollars?|cents?|sq|square|feet|foot|inches?|yards?|miles?|meters?|minutes?|hours?|days?|weeks?|months?|years?|percent|kids?|children|apartments?|units?|people|occupants?|tenants?|dogs?|stories|floors?|records?|results?|permits?|licenses?|cases?)$/iu;
const streetEndings = /^(?:st(?:reet)?|av(?:e(?:nue)?)?|rd|road|blvd|boulevard|pl(?:ace)?|dr(?:ive)?|ln|lane|ct|court|ter(?:race)?|broadway|way|sq(?:uare)?|pkwy|parkway|hwy|highway|cir(?:cle)?|conc(?:ourse)?|plaza|walk|point)$/iu;
const suffixDirection = /^\.?[ \t]+(?:NE|NW|SE|SW|N|E|S|W)(?=$|[ \t,.?!])/iu;
const firstStreetPrefix = /^(?:avenue|ave|av|street|st|boulevard|blvd)$/iu;
const ordinal = /^\d{1,4}(?:st|nd|rd|th)?$/iu;
const reportingYear = /^(?:19|20)\d{2}$/;
const statisticalSubject = '(?:poverty|unemployment|census|rates?|percentages?|estimates?|statistics)';
const reportingYearLead = new RegExp(String.raw`\b${statisticalSubject}\b[^.!?;]{0,50}\s+(?:in|for|during|as of)\s*$`, 'i');
const reportingYearContinuation = new RegExp(String.raw`^(?:(?:nyc|citywide|borough)\s+)?(?:${statisticalSubject}|compar(?:e[ds]?|ing|ison)|differ(?:s|ed|ence)?|between|across|versus|vs)\b`, 'i');
const boroughHint = /^(?:[ \t]*,[ \t]*|[ \t]+(?:in[ \t]+)?)(Manhattan|(?:the )?Bronx|Brooklyn|Queens|Staten Island|New York(?: City)?)(?![\p{L}])/iu;
const postalNames = nycPostalLocalities.map(name =>
  name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '[ \\t]+'),
).join('|');
const postalLocalityHint = new RegExp(`^[ \\t]*,[ \\t]*(${postalNames})(?=$|[ \\t,.?!;])`, 'iu');
const barePostalLocalityHint = new RegExp(`^[ \\t]+(${postalNames})(?=[ \\t,]+(?:(?:NY|N\\.Y\\.|New York)[ \\t,]+)?\\d{5}\\b)`, 'iu');
const commaName = /^[ \t]*,[ \t]*([\p{L}]{2,}(?:[ \t]+[\p{L}]+)?)/u;
const boroughNames = ['manhattan', 'brooklyn', 'bronx', 'the bronx', 'queens', 'staten island', 'new york'];
const stateHint = /^(?:[ \t]*,[ \t]*|[ \t]+)(?:NY|N\.Y\.|New York)(?=[ \t]*(?:\d{5}\b|[,?.!;]|$))/iu;
const zipHint = /^(?:[ \t]*,[ \t]*|[ \t]+)(?:(?:NY|N\.Y\.)[ \t]+)?(\d{5})(?:-\d{4})?\b/iu;
const unrecognizedPostalAddress = /^[ \t]*,[ \t]*[\p{L}][\p{L} .'-]*,[ \t]*(?:NY|N\.Y\.|New York)[ \t,]+\d{5}\b/iu;

function locationHint(tail: string) {
  return postalLocalityHint.exec(tail) ?? barePostalLocalityHint.exec(tail) ?? boroughHint.exec(tail);
}

interface Candidate extends AddressSpan {
  streetStart: number;
  streetEnd: number;
  qualifier: string;
  complete: boolean;
  outsideNYC: boolean;
}

function inspect(value: string, match: RegExpMatchArray): Candidate | undefined {
  const index = match.index! + match[1].length;
  const before = value.slice(0, index);
  if (citationLead.test(before)) return;

  const streetStart = match.index! + match[0].length;
  let cursor = streetStart;
  let streetEnd = cursor;
  let terminal = false;
  const words: string[] = [];
  while (words.length < 7) {
    streetWord.lastIndex = cursor;
    const token = streetWord.exec(value);
    if (!token || wordBreak.test(token[0]) || (!words.length && measure.test(token[0]))) break;
    if (/^\d/.test(token[0]) && (!ordinal.test(token[0]) || words.length > 1)) break;
    if (words.length && boroughHint.test(value.slice(streetEnd))) break;
    words.push(token[0]);
    streetEnd = streetWord.lastIndex;
    if (streetEndings.test(token[0]) && (words.length > 1 || !firstStreetPrefix.test(token[0]))) {
      terminal = true;
      break;
    }
    const space = /^(?:\.[ \t]+|[ \t]+)/.exec(value.slice(streetEnd));
    if (!space) break;
    if (space[0][0] === '.' && !/^(?:[nsew]|ne|nw|se|sw|st|mt|ft|dr|ave)$/iu.test(token[0])) break;
    cursor = streetEnd + space[0].length;
  }

  if (!words.some(word => /\p{L}{2}/u.test(word)) || /^\d+(?:st|nd|rd|th)$/iu.test(words.join(' '))) return;
  const namedAvenue = words.length > 1 && /^(?:ave|avenue|av)$/iu.test(words[0]);
  // A borough after a reporting year can qualify a statistic or a comparison.
  // Keep year-like house numbers with a street suffix.
  if (!terminal && !namedAvenue && reportingYear.test(match[2])
    && (reportingYearLead.test(before) || reportingYearContinuation.test(words.join(' ')))) return;
  if (terminal) streetEnd += suffixDirection.exec(value.slice(streetEnd))?.[0].length ?? 0;
  const rest = value.slice(streetEnd);
  const streetPeriod = terminal && rest[0] === '.' && (locationHint(rest.slice(1)) || unrecognizedPostalAddress.test(rest.slice(1))) ? 1 : 0;
  const tail = rest.slice(streetPeriod);
  let end = streetEnd;
  const namedLocation = locationHint(tail);
  const partialBorough = commaName.exec(tail);
  const location = namedLocation ?? (partialBorough && boroughNames.some(name => name.startsWith(partialBorough[1].toLowerCase())) ? partialBorough : undefined);
  if (location) end += streetPeriod + location[0].length;
  if (namedLocation) end += stateHint.exec(value.slice(end))?.[0].length ?? 0;
  const zip = zipHint.exec(value.slice(end));
  if (zip) end += zip[0].length;
  if (!terminal && !namedAvenue && !namedLocation && !zip && before.trim() && !addressLead.test(before)) return;

  const locality = namedLocation && zipsForPostalLocality(namedLocation[1]);
  const qualifier = [location?.[1], zip?.[1]].filter(Boolean).join(' ');
  const text = `${value.slice(index, streetEnd)}${qualifier ? `, ${qualifier}` : ''}`;
  return {
    start: index, end, text, streetStart, streetEnd, qualifier, complete: terminal || namedAvenue || Boolean(namedLocation || zip),
    outsideNYC: outsideAddressQualifier.test(tail) || outsideAddressQualifier.test(value.slice(end))
      || (!namedLocation && unrecognizedPostalAddress.test(tail)) || Boolean(locality && zip && !locality.includes(zip[1])),
  };
}

export function hasOutsideNYCAddress(value: string) {
  return [...value.matchAll(houseNumbers)].some(match => inspect(value, match)?.outsideNYC);
}

// Sharing needs to detect multiple addresses and addresses outside the local index, too.
export function hasAddressText(value: string) {
  const normalized = value.normalize('NFKC').replace(/[‐‑‒—−]/g, '-');
  return [...normalized.matchAll(houseNumbers)].some(match => Boolean(inspect(normalized, match)));
}

export function findAddressSpan(value: string, caret: number, includeCompleted = false): AddressSpan | undefined {
  const candidates = [...value.matchAll(houseNumbers)].flatMap(match => {
    const candidate = inspect(value, match);
    // Civic report names can start like house numbers. Preserve completed
    // street names and keep the conservative sharing check unchanged.
    if (candidate && (match[2] === '311' || match[2] === '911')) {
      const topic = value.slice(candidate.streetStart, candidate.streetEnd).toLowerCase();
      const subjects = match[2] === '311'
        ? ['service requests', 'requests', 'complaints', 'report', 'reporting', 'annual report']
        : ['report', 'reporting', 'response times', 'response-time', 'waiver', 'operational time analysis'];
      if (subjects.some(phrase => phrase === topic || !candidate.complete &&
        (phrase.startsWith(topic) || topic.startsWith(`${phrase} `)))) return [];
    }
    return candidate && !candidate.outsideNYC ? [candidate] : [];
  });
  const distinct = candidates.filter((candidate, index) => !candidates.slice(0, index).some(previous => previous.end >= candidate.end));
  if (includeCompleted) {
    const completed = distinct.filter(candidate => candidate.complete);
    if (completed.length !== 1) return;
    const { start, end, text } = completed[0];
    return { start, end, text };
  }
  const candidate = distinct.reverse().find(item => caret >= item.streetStart && (caret <= item.end || /^[ \t,?.!]*$/.test(value.slice(item.end, caret))));
  if (!candidate) return;
  const { start, end, streetStart, streetEnd, qualifier, complete } = candidate;
  const streetPrefix = value.slice(streetStart, Math.min(streetEnd, caret)).trim();
  if (!/\p{L}{2}/u.test(streetPrefix)) return;
  const fragment = value.slice(start, Math.min(streetEnd, caret)).trim();
  const fragmentEnd = start + fragment.length;
  // Keep trailing words when the street has no explicit end.
  const replacementEnd = !complete && !qualifier && fragmentEnd < streetEnd
    ? fragmentEnd + (streetWordTail.exec(value.slice(fragmentEnd, streetEnd))?.[0].length ?? 0)
    : end;
  return { start, end: replacementEnd, text: `${fragment}${qualifier ? `, ${qualifier}` : ''}` };
}

export function replaceAddressSpan(value: string, span: AddressSpan, address: string) {
  return { value: value.slice(0, span.start) + address + value.slice(span.end), caret: span.start + address.length };
}
