const outdoorHeatTopic = /\b(?:(?:urban|outdoor|extreme|summer) heat|heat (?:island|exposure|mapping))\b/i;
const temperature = /\b(?:heat|hot(?:ter|test)?|warm(?:er|est)?|temperatures?)\b/i;
const seasonOrComparison = /\b(?:summer|compar(?:e|es|ed|ison)|rest of (?:the city|nyc|new york city)|citywide)\b/i;
const heatLimit = /\b(?:landlord|indoors?|hot water|air[- ]?condition(?:er|ing)|hvac|heating system|heat(?:ing)? season|heat (?:complaints?|tickets?|rule|law)|forecast|weather report|heat (?:alerts?|warnings?|advisor(?:y|ies)|vulnerability)|cooling cent(?:er|re)s?|today|tonight|tomorrow|right now|(?:last|this|next) (?:week|weekend|summer)|last year)\b/i;
const insidePlace = /\b(?:(?:my|the|this|our|a) (?:apartments?|bedrooms?|condos?|rooms?|building|home|house|unit)|(?:in|inside) (?:an? )?(?:apartments?|buildings?|bedrooms?|homes?|houses?))\b/i;
const nearPlace = /\b(?:outside|near|around)\s+(?:my|the|this|our|a)\s+(?:apartments?|condos?|building|home|house|unit)\b/i;

export function isOutdoorHeatQuestion(question: string) {
  return !heatLimit.test(question)
    && (!insidePlace.test(question) || nearPlace.test(question))
    && (outdoorHeatTopic.test(question) || temperature.test(question) && seasonOrComparison.test(question));
}
