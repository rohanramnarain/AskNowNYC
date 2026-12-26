// Everyday terms maintained by AskNowNYC alongside the attributed BetaNYC names.
// Keep matches on the original text so feature modifiers can use their positions.
export const civicPlaceTerms = {
  playground: /\bplay\s?grounds?\b/i,
  restroom: /\b(?:rest\s?rooms?|bath\s?rooms?|toilets?|comfort stations?)\b/i,
  wheelchairAccess: /\b(?:wheel\s?chair(?:[- ]accessible| access)?|accessible|accessibility|ada(?:[- ]compliant)?)\b/i,
  publicSeating: /\b(?:public (?:seats?|seating|bench(?:es)?)|(?:sidewalk|street) (?:seating|bench(?:es)?)|places? to sit|leaning bars?)\b/i,
  seatingWithBack: /\b(?:backed(?: bench(?:es)?| seats?)?|(?:with|has|have) (?:a )?back(?:[ -]?rests?|s)?|back[ -]?rests?)\b/i,
};

const restrooms = new RegExp(civicPlaceTerms.restroom.source, 'gi');
const access = new RegExp(civicPlaceTerms.wheelchairAccess.source, 'gi');

export function canonicalizeAccessibilityTerms(text: string) {
  return text.replace(restrooms, 'restroom').replace(access, 'wheelchair');
}
