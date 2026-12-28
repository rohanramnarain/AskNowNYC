import { hasOutsideNYCAddress } from '../addresses/address-span';
import { outsideLocationMention, outsideNamedDestination } from '../addresses/jurisdiction';

const outdoorHeatTopic = /\b(?:(?:urban|outdoor|extreme|summer) heat|heat (?:island|exposure|mapping))\b/i;
const temperature = /\b(?:heat|hot(?:ter|test)?|warm(?:er|est)?|temp(?:s|eratures?)?)\b/i;
const seasonOrComparison = /\b(?:summer|compar(?:e|es|ed|ison)|rest of (?:the city|nyc|new york city)|citywide)\b/i;
const howHot = /\bhow (?:hot|warm)\s+(?:(?:does|did|can|will) it get|will it be|it (?:gets|is)|is|was|in|near|around)\b/i;
const airTemperatureRequest = /\b(?:(?:air|outdoor|summer|historical) temperatures?|summer (?:highs?|heat records?))\b/i;
const fahrenheit = /\bdegrees? fahrenheit\b|°\s*f\b/i;
const outdoors = /\b(?:outside|outdoors?)\b/i;
const readingRequest = /\b(?:what|how|is it|was it|show|check|compare|look up|find)\b/i;
const temperatureQuestion = /\b(?:will|would|could|can|might|did|does)\s+(?:it|the (?:outdoor |air )?temperatures?)\s+(?:be|get|reach|hit|(?:rise|climb|go|fall|drop)\s+(?:to|above|below|past))\b/i;
const weather = /\b(?:forecasts?|weather|heat (?:alerts?|warnings?|advisor(?:y|ies)))\b/i;
const otherWeatherTopic = /\b(?:snow(?:s|ed|ing|fall|storms?)?|blizzards?|freezing rain|precipitation|rainfall|hail|thunderstorms?)\b/i;
const specificTime = /\b(?:now|currently|today|tonight|tomorrow|yesterday|(?:last|this|next) (?:weekend|week|month|year)|(?:last|next) summer|(?:on|last|this|next) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:on|in|during) (?:19|20)\d{2}\b|on (?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2})\b/i;
const indoorOrLegalTopic = /\b(?:landlords?|indoors?|radiators?|hot water|air[- ]?condition(?:er|ing)|hvac|heating system|heat(?:ing)? season|heat (?:complaints?|tickets?|rules?|laws?))\b/i;
const otherHeatTopic = /\b(?:heat vulnerability|cooling cent(?:er|re)s?)\b/i;
const insidePlace = /\b(?:(?:my|the|this|our|a) (?:apartments?|bedrooms?|condos?|rooms?|building|home|house|unit)|(?:in|inside) (?:an? )?(?:apartments?|buildings?|bedrooms?|homes?|houses?))\b/i;
const nearPlace = /\b(?:outside|near|around)\s+(?:my|the|this|our|a)\s+(?:apartments?|condos?|building|home|house|unit)\b/i;
const thermalContext = /\b(?:outdoors?|outside|air temperatures?|forecast)\b/i;
const unfinishedWarmRequest = /\bhow warm (?:is|was|will|does|did|can)(?:\s+(?:a|an|the|it|be|get|heated|my|our|your|this|that))*[?.!]*$/i;

export function isIndoorOrLegalHeatQuestion(question: string) {
  return indoorOrLegalTopic.test(question)
    || (temperature.test(question) || fahrenheit.test(question)) && insidePlace.test(question) && !nearPlace.test(question);
}

function asksAboutOutdoorReading(question: string) {
  return fahrenheit.test(question) && outdoors.test(question)
    && (readingRequest.test(question) || temperatureQuestion.test(question));
}

export function isOutdoorWeatherQuestion(question: string) {
  return weather.test(question) || specificTime.test(question)
    && (temperature.test(question) || asksAboutOutdoorReading(question) || fahrenheit.test(question) && temperatureQuestion.test(question));
}

export function isOutsideHeatCoverage(question: string) {
  return hasOutsideNYCAddress(question) || outsideLocationMention.test(question) || outsideNamedDestination.test(question);
}

export function isNonlocalTemperatureForecast(question: string) {
  return isOutdoorWeatherQuestion(question) && !isIndoorOrLegalHeatQuestion(question)
    && !otherWeatherTopic.test(question) && isOutsideHeatCoverage(question);
}

export function asksForSummerAirTemperature(question: string) {
  return /\b(?:surface temperature|radiant temperature|heat index|feels like)\b/i.test(question) ? false
    : /\b(?:how (?:hot|warm)|temp(?:s|eratures?)?)\b/i.test(question) || airTemperatureRequest.test(question) || fahrenheit.test(question);
}

export function isOutdoorHeatQuestion(question: string) {
  const datedWeather = isOutdoorWeatherQuestion(question);
  return !isIndoorOrLegalHeatQuestion(question) && !otherHeatTopic.test(question) && !otherWeatherTopic.test(question)
    && !(datedWeather && isOutsideHeatCoverage(question))
    && (!unfinishedWarmRequest.test(question) || thermalContext.test(question))
    && (outdoorHeatTopic.test(question) || airTemperatureRequest.test(question) || datedWeather
      || asksAboutOutdoorReading(question)
      || howHot.test(question) && /\b(?:outdoors?\b|outside\b|(?:at|in|near|around|for|by)\s+[\p{L}\d])/iu.test(question)
      || (temperature.test(question) && seasonOrComparison.test(question)));
}

export interface OutdoorHeatPlace { name: string; borough?: string }

export function outdoorHeatPlace(question: string): OutdoorHeatPlace | undefined {
  const input = question.trim().replace(/[.!?]+$/, '')
    .split(/\s+(?:compared? (?:with|to)|versus|vs\.?)\b/i)[0]
    .replace(/\s+(?:in|during) (?:the )?summer\b/gi, '')
    .replace(/(?:,\s*|\s+)n\.?y\.?$/i, '');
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
