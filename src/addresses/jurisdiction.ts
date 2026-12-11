const placesOutsideNYC = String.raw`(?:New Jersey|Jersey City|Hoboken|Newark|Elizabeth|Fort Lee|Union City|Yonkers|New Rochelle|Mount Vernon|White Plains|(?:Westchester|Nassau|Suffolk)(?: County)?|Long Island(?! City\b)|Connecticut|Pennsylvania|Philadelphia|Boston|Massachusetts)(?![\p{L}])`;
const statesOutsideNYC = String.raw`(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)(?=[ \t]*(?:\d{5}\b|[,?.!;]|$))`;
const outsideLocation = `(?:${placesOutsideNYC}|${statesOutsideNYC})`;

export const outsideAddressQualifier = new RegExp(String.raw`^\.?(?:[ \t]*,[ \t]*|[ \t]+(?:in[ \t]+)?)${outsideLocation}`, 'iu');
export const outsideLocationMention = new RegExp(String.raw`(?:,\s*|\bin\s+)${outsideLocation}`, 'iu');
