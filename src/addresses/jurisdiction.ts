const placesOutsideNYC = String.raw`(?:New Jersey|Jersey City|Hoboken|Newark|Elizabeth|Fort Lee|Union City|Yonkers|New Rochelle|Mount Vernon|White Plains|(?:Westchester|Nassau|Suffolk)(?: County)?|Long Island(?! City\b)|Connecticut|Pennsylvania|Philadelphia|Boston|Massachusetts|Denver|Colorado|Sacramento|Seattle)(?![\p{L}])`;
const statesOutsideNYC = String.raw`(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)(?=[ \t]*(?:\d{5}\b|[,?.!;]|$))`;
const stateNamesOutsideNYC = String.raw`(?:Alabama|Alaska|Arizona|Arkansas|California|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)(?=[ \t]*(?:\d{5}\b|[,?.!;]|$)|\s+(?:today|tonight|tomorrow|this|next|on)\b)`;
const streetType = String.raw`(?!\s+(?:ave(?:nue)?|st(?:reet)?|r(?:oa)?d|place|way)\b)`;
const outsideLocation = `(?:${placesOutsideNYC}${streetType}|${statesOutsideNYC}|${stateNamesOutsideNYC})`;

export const outsideAddressQualifier = new RegExp(String.raw`^\.?(?:[ \t]*,[ \t]*|[ \t]+(?:in[ \t]+)?)${outsideLocation}`, 'iu');
export const outsideLocationMention = new RegExp(String.raw`(?:,\s*|\bin\s+)${outsideLocation}`, 'iu');
export const outsideNamedDestination = new RegExp(String.raw`\b(?:for|near|around)\s+(?:${placesOutsideNYC}${streetType}|${stateNamesOutsideNYC})`, 'iu');
