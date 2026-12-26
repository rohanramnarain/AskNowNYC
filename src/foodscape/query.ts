import type { MapLocation } from '../addresses/types';
import { findAddressSpan, hasOutsideNYCAddress } from '../addresses/address-span';
import { snapProgramTerms } from '../civic-dictionary/service-aliases';
import { parseCommunityDistricts } from '../locations/community-districts';
import { englishPantry, foodSnapHandoff, spanishPantry, type FoodLanguage } from './snap';

export const foodDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type FoodService = 'pantry' | 'kitchen';
export type FoodQuery = { kind: 'address'; location: MapLocation } | { kind: 'district'; id: string };

const kitchen = /\b(?:(?:soup|community) kitchens?|free (?:hot )?meals?|comedor(?:es)? comunitarios?)\b/i;
const foodHelp = /\b(?:foodscape|food help|food assistance|free food|help (?:getting|with) food)\b/i;
const legalOrServiceEligibility = /\b(?:laws?|illegal|regulations?|rules?|permits?|licenses?|snap|wic|apply|eligib\w*|qualif\w*)\b/i;
const savedPlace = /\b(?:near me|where I live|(?:same|this|that|my) (?:address|block|place))\b/i;
const weekday = /\b(mon(?:days?)?|tue(?:sdays?|s)?|wed(?:nesdays?)?|thu(?:rsdays?|rs?|r)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?)\b/gi;
const spanishTerms: Record<string, string> = {
  lunes: 'Monday', martes: 'Tuesday', miércoles: 'Wednesday', miercoles: 'Wednesday', jueves: 'Thursday', viernes: 'Friday',
  sábado: 'Saturday', sabado: 'Saturday', sábados: 'Saturday', sabados: 'Saturday', domingo: 'Sunday', domingos: 'Sunday',
  hoy: 'today', mañana: 'tomorrow', ahora: 'now', este: 'this', próximo: 'next', proximo: 'next', pasado: 'last',
  'fin de semana': 'weekend', 'fines de semana': 'weekends', 'a las': 'at', 'antes de': 'before', 'después de': 'after',
  'por la mañana': 'morning', 'de la mañana': 'AM', 'de la tarde': 'PM', 'de la noche': 'PM',
  tarde: 'afternoon', noche: 'evening', mediodía: 'noon', medianoche: 'midnight',
};
const spanishSchedule = /\b(?:por la mañana|de la (?:mañana|tarde|noche)|fines? de semana|a las|antes de|después de|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?|hoy|mañana|ahora|este|pr[oó]ximo|pasado|tarde|noche|mediodía|medianoche)\b/giu;
const timeOfDay = /\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?\s*m\b\.?|\b(\d|[01]\d|2[0-3]):([0-5]\d)\b|\b(noon|midnight)\b/gi;
const relativeDay = /\b(today|tomorrow|(?:right )?now)\b/gi;
const weekdayGroup = /\b(?:weekdays?|weekends?)\b/i;
const nycTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

export const foodPlacePrompt = 'Which NYC street address or community district should I check?';
export type FoodRequest = {
  area: FoodQuery;
  services: FoodService[];
  days?: number[];
  minute?: number;
  dateSensitive: boolean;
};
type FoodLookupQuestion = { kind: 'ready'; request: FoodRequest } | { kind: 'detail'; message: string };
export type FoodQuestion = FoodLookupQuestion & { language?: FoodLanguage; snapLanguage?: FoodLanguage };

export const isFoodQuestion = (text: string, selected = false) =>
  Boolean(foodSnapHandoff(text)) || !legalOrServiceEligibility.test(text) && !snapProgramTerms.test(text)
    && (selected || englishPantry.test(text) || spanishPantry.test(text) || kitchen.test(text) || foodHelp.test(text));
export const wantsFoodSavedPlace = (text: string, selected = false) => isFoodQuestion(text, selected) && savedPlace.test(text);

function translateFoodSchedule(text: string) {
  return text.replace(spanishSchedule, term => spanishTerms[term.toLowerCase()]).replace(/([ap])\.\s*m\./gi, '$1m');
}

export function hasFoodSchedule(text: string) {
  const translated = translateFoodSchedule(text);
  return Boolean(translated.match(weekday) || translated.match(relativeDay) || weekdayGroup.test(translated));
}

export function isFoodDistrictShorthand(text: string) {
  const { values, incomplete, rest } = parseCommunityDistricts(text, undefined, true);
  return (values.size > 0 || incomplete) && /^[\s.,?!]*$/.test(rest);
}

export function parseFoodQuestion(question: string, address?: MapLocation, districtId?: string, now = new Date()): FoodQuestion {
  const snap = foodSnapHandoff(question);
  const pantry = snap?.pantry ?? question;
  const spanish = snap ? snap.language === 'es' : spanishPantry.test(pantry) || /\bcomedores? comunitarios?\b/i.test(pantry);
  const lookup = parseFoodLookup(pantry, address, districtId, now, spanish);
  return { ...lookup, ...(spanish ? { language: 'es' } as const : {}), ...(snap ? { snapLanguage: snap.language } : {}) };
}

function parseFoodLookup(question: string, address: MapLocation | undefined, districtId: string | undefined, now: Date, spanish: boolean): FoodLookupQuestion {
  const span = findAddressSpan(question, question.length, true) ?? findAddressSpan(question, question.length);
  const text = span ? `${question.slice(0, span.start)} ${question.slice(span.end)}` : question;
  const district = parseCommunityDistricts(text, districtId, true);
  if (district.values.size > 1 || district.incomplete && !address) {
    return { kind: 'detail', message: spanish ? 'Indica el distrito comunitario y el condado, por ejemplo, Brooklyn CD 2.'
      : 'Which NYC community district? Include the borough and district number, such as Brooklyn CD 2.' };
  }
  if (hasOutsideNYCAddress(question)) return { kind: 'detail', message: spanish ? 'Escribe una dirección o un distrito comunitario de la ciudad de Nueva York.'
    : 'This directory covers NYC. Enter a New York City address or community district.' };
  const districtMatch = district.values.values().next().value;
  if (districtMatch && (span || address)) {
    return { kind: 'detail', message: spanish ? 'Elige una dirección o un distrito comunitario para la búsqueda.'
      : 'Choose one search area. You can look near a street address or within a community district.' };
  }
  const area = districtMatch ? { kind: 'district', id: districtMatch } as const
    : address ? { kind: 'address', location: address } as const : undefined;
  if (!area) return { kind: 'detail', message: span
    ? spanish ? 'No pude confirmar esa dirección. Elige una sugerencia o escribe un distrito comunitario.'
      : 'I couldn’t confirm that address. Pick a suggestion or enter a community district.'
    : spanish ? '¿Qué dirección o distrito comunitario de Nueva York quieres consultar?' : foodPlacePrompt };

  const remainder = spanish ? translateFoodSchedule(district.rest) : district.rest;
  if (/\b(?:next|last|previous|this)\s+(?:mon|tue|wed|thu|fri|sat|sun|week)|\b(?:radius|miles?|kilometers?|blocks|millas?|kil[oó]metros?|cuadras?)\b|\b\d{4}-\d\d-\d\d\b|\b\d{1,2}\/\d{1,2}\b/i.test(remainder)) {
    return { kind: 'detail', message: spanish ? 'Prueba con un día de la semana y, si quieres, una hora. La búsqueda por dirección cubre aproximadamente una milla.'
      : 'Try a weekday and optional time. Address searches cover about one mile, and district searches cover the named district.' };
  }
  if (/\b(?:before|after|until|between)\s+(?:\d|noon|midnight)|\b(?:morning|afternoon|evening|tonight)\b/i.test(remainder)) {
    return { kind: 'detail', message: spanish ? 'Prueba con un día y una hora exacta, por ejemplo, sábado a las 11 a. m.'
      : 'What time should I check? Try a weekday and a specific time, such as Saturday at 11 AM.' };
  }

  const days = new Set([...remainder.matchAll(weekday)].map(match => foodDays.findIndex(day => day.toLowerCase().startsWith(match[1].slice(0, 3).toLowerCase()))));
  if (/\bweekends?\b/i.test(remainder)) { days.add(5); days.add(6); }
  if (/\bweekdays?\b/i.test(remainder)) for (let day = 0; day < 5; day++) days.add(day);

  const relative = [...remainder.matchAll(relativeDay)].map(match => match[1].toLowerCase());
  const parts = relative.length ? nycTime.formatToParts(now) : [];
  const value = (key: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === key)?.value;
  if (relative.length) {
    const today = foodDays.findIndex(day => day === value('weekday'));
    for (const day of relative) days.add((today + Number(day === 'tomorrow')) % 7);
  }

  const times = [...remainder.matchAll(timeOfDay)];
  const clock = times[0];
  const isNow = relative.some(day => day.endsWith('now'));
  if (times.length > 1 || clock && isNow || clock && !days.size) {
    return { kind: 'detail', message: spanish ? '¿Qué día y hora quieres consultar? Por ejemplo, sábado a las 11 a. m.'
      : 'Which weekday and time should I check? For example, Saturday at 11 AM.' };
  }
  if (!clock && /\bat\s+\d{1,2}\b/i.test(remainder)) {
    return { kind: 'detail', message: spanish ? 'Incluye a. m. o p. m., por ejemplo, sábado a las 11 a. m.'
      : 'Include AM or PM for the time, such as Saturday at 11 AM.' };
  }
  const minute = clock
    ? clock[6] ? (clock[6].toLowerCase() === 'noon' ? 720 : 0)
      : clock[4] ? Number(clock[4]) * 60 + Number(clock[5])
      : (Number(clock[1]) % 12 + (clock[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(clock[2] ?? 0)
    : isNow ? Number(value('hour')) * 60 + Number(value('minute')) : undefined;
  const services: FoodService[] = [];
  if (englishPantry.test(text) || spanish && spanishPantry.test(text)) services.push('pantry');
  if (kitchen.test(text)) services.push('kitchen');
  return { kind: 'ready', request: { area, services: services.length ? services : ['pantry', 'kitchen'],
    days: days.size ? [...days].sort() : undefined, minute, dateSensitive: relative.length > 0 } };
}
