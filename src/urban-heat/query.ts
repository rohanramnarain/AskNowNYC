import { hasOutsideNYCAddress } from '../addresses/address-span';
import { outsideLocationMention } from '../addresses/jurisdiction';

const outdoorHeatTopic = /\b(?:(?:urban|outdoor|extreme|summer) heat|heat (?:island|exposure|mapping))\b/i;
const temperature = /\b(?:heat|hot(?:ter|test)?|warm(?:er|est)?|temperatures?)\b/i;
const seasonOrComparison = /\b(?:summer|compar(?:e|es|ed|ison)|rest of (?:the city|nyc|new york city)|citywide)\b/i;
const howHot = /\bhow (?:hot|warm)\s+(?:(?:does|did|can|will) it get|will it be|it (?:gets|is)|is|was|in|near|around)\b/i;
const airTemperatureRequest = /\b(?:(?:air|outdoor|summer|historical) temperatures?|summer (?:highs?|heat records?)|degrees? fahrenheit)\b|°\s*f\b/i;
const weather = /\b(?:forecasts?|weather|heat (?:alerts?|warnings?|advisor(?:y|ies)))\b/i;
const specificTime = /\b(?:now|currently|today|tonight|tomorrow|yesterday|(?:last|this|next) (?:weekend|week|month|year)|(?:last|next) summer|(?:on|in|during) (?:19|20)\d{2}\b|on (?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2})\b/i;
const indoorOrLegalTopic = /\b(?:landlords?|indoors?|hot water|air[- ]?condition(?:er|ing)|hvac|heating system|heat(?:ing)? season|heat (?:complaints?|tickets?|rules?|laws?))\b/i;
const otherHeatTopic = /\b(?:heat vulnerability|cooling cent(?:er|re)s?)\b/i;
const insidePlace = /\b(?:(?:my|the|this|our|a) (?:apartments?|bedrooms?|condos?|rooms?|building|home|house|unit)|(?:in|inside) (?:an? )?(?:apartments?|buildings?|bedrooms?|homes?|houses?))\b/i;
const nearPlace = /\b(?:outside|near|around)\s+(?:my|the|this|our|a)\s+(?:apartments?|condos?|building|home|house|unit)\b/i;

export function isIndoorOrLegalHeatQuestion(question: string) {
  return indoorOrLegalTopic.test(question) || (temperature.test(question) && insidePlace.test(question) && !nearPlace.test(question));
}

export function isOutdoorWeatherQuestion(question: string) {
  return weather.test(question) || (temperature.test(question) && specificTime.test(question));
}

export function isOutsideHeatCoverage(question: string) {
  return hasOutsideNYCAddress(question) || outsideLocationMention.test(question);
}

export function asksForSummerAirTemperature(question: string) {
  return /\b(?:surface temperature|radiant temperature|heat index|feels like)\b/i.test(question) ? false
    : /\b(?:how (?:hot|warm)|temperatures?)\b/i.test(question) || airTemperatureRequest.test(question);
}

export function isOutdoorHeatQuestion(question: string) {
  return !isIndoorOrLegalHeatQuestion(question) && !otherHeatTopic.test(question)
    && (outdoorHeatTopic.test(question) || howHot.test(question) || airTemperatureRequest.test(question) || isOutdoorWeatherQuestion(question)
      || (temperature.test(question) && seasonOrComparison.test(question)));
}

export interface OutdoorHeatPlace { name: string; borough?: string }

export function outdoorHeatPlace(question: string): OutdoorHeatPlace | undefined {
  const input = question.trim().replace(/[.!?]+$/, '')
    .split(/\s+(?:compared? (?:with|to)|versus|vs\.?|(?:in|during) (?:the )?summer)\b/i)[0];
  const tail = /\b(?:outside(?:\s+(?:near|in|at|around))?|around|near|in|at|for)\s+(.+)$/iu.exec(input)?.[1]
    ?? /\bhow (?:hot|warm) (?:is|was) (.+)$/iu.exec(input)?.[1];
  const bare = !/^(?:how|what|where|which|when|why|who|is|are|can|could|does|do|show|compare|check|find|tell)\b/i.test(input);
  const place = tail ?? (bare && !isOutdoorHeatQuestion(input) ? input : '');
  const [name = '', ...qualifiers] = place.split(',').map(part => part.trim());
  if (!/^[\p{L}][\p{L}\p{M} .'’\-–]+$/u.test(name)
    || /^(?:it|my|our|your|this|that|the same|same|me|here|there|nyc|new york(?: city)?)\b/i.test(name)) return;
  const borough = qualifiers.filter(qualifier => !/^(?:ny|n\.y\.?|new york(?: city)?)$/i.test(qualifier));
  if (borough.length > 1 || borough.some(qualifier => !/^(?:manhattan|brooklyn|queens|(?:the )?bronx|staten island)$/i.test(qualifier))) return;
  return { name, borough: borough[0]?.replace(/^the /i, '') };
}
