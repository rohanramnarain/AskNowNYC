import type { EvidencePassage, GroundedAnswer, GroundedClaim } from './grounding';
import { reviewedInsufficient } from './reviewed-evidence';

type Clause = { pattern: RegExp; text: string };
type CivicRule = {
  matches: (question: string) => boolean;
  book: 'NYC Administrative Code' | 'NYC Charter';
  citation: string;
  clauses: Clause[];
};

const rules: CivicRule[] = [
  {
    matches: question => /^where\b.*\b(?:smok(?:e|ing)|vap(?:e|ing))\b/i.test(question)
      && /\b(?:banned|prohibited|restricted|illegal)\b/i.test(question)
      && !/\b(?:cannabis|marijuana|weed|(?:in|at) (?:my|a|the|this|an?)\b)/i.test(question),
    book: 'NYC Administrative Code', citation: '§ 17-503',
    clauses: [
      { pattern: /Smoking, and using electronic cigarettes, are prohibited in all enclosed areas within public places[^.]+\.[\s\S]*?Restaurants\./i,
        text: 'Smoking and vaping are generally prohibited in enclosed public places, including restaurants, most retail stores, and public transit.' },
      { pattern: /Smoking, and using electronic cigarettes, are prohibited on any service line, waiting area[\s\S]*?permitted pursuant to section 17-505\./i,
        text: 'The rule also covers indoor and outdoor service lines and waiting areas open to the public, subject to the exceptions in § 17-505.' },
      { pattern: /Smoking, and using electronic cigarettes, are prohibited in the following outdoor areas[\s\S]*?7\. Pedestrian plazas\./i,
        text: 'Outdoor examples include restaurant dining areas, playgrounds, pedestrian plazas, and hospital grounds within 15 feet of the entrances and exits specified in the law.' },
      { pattern: /Smoking, and using electronic cigarettes, are prohibited in all indoor and outdoor areas[\s\S]*?parking lots; and \(d\) theatrical productions\./i,
        text: 'The ban also applies at covered schools, day care centers and Parks Department properties. The law makes exceptions for some areas, including sidewalks immediately adjoining parks and parking lots on park property.' },
    ],
  },
  {
    matches: question => /\b(?:idle|idling)\b/i.test(question) && /\b(?:car|vehicle|engine)\b/i.test(question)
      && !/\b(?:parks?|schools?|bus(?:es)?|minutes?|seconds?|fines?|tickets?|report\w*|penalt\w*|at (?:this|my|the)\b)/i.test(question),
    book: 'NYC Administrative Code', citation: '§ 24-163',
    clauses: [
      { pattern: /No person shall cause or permit the engine of a motor vehicle, other than a legally authorized emergency motor vehicle, to idle for longer than three minutes,[\s\S]*?unless the engine is used to operate a loading, unloading or processing device\./i,
        text: 'NYC generally limits idling to three minutes while parked, standing or stopped. Authorized emergency vehicles and engines powering loading, unloading or processing equipment are exceptions.' },
      { pattern: /No person shall cause or permit the engine of a motor vehicle, other than a legally authorized emergency motor vehicle, to idle for longer than one minute[\s\S]*?within, any park under the jurisdiction of the New York city department of parks and recreation[\s\S]*?operate a loading, unloading or processing device/i,
        text: 'A one-minute limit generally applies next to covered schools and in or next to covered city parks.' },
    ],
  },
  {
    matches: question => /\bsidewalk sheds?\b/i.test(question) && /\b(?:what (?:is|are)|how much|how high)\b/i.test(question)
      && /\b(?:penalt\w*|fines?)\b/i.test(question) && !/\b(?:appeal|waive|dismiss|pay online|private property)\b/i.test(question),
    book: 'NYC Administrative Code', citation: '§ 28-220.1',
    clauses: [
      { pattern: /Beginning with the second renewal, every renewal of a permit for a sidewalk shed installed in the public right-of-way issued after the effective date[\s\S]*?which shall be payable prior to the renewal of such permit\./i,
        text: 'Starting with the second renewal of a covered permit issued after the law took effect, the building owner can be penalized for months when the work to fix the original condition is inactive. This provision applies to sheds in the public right-of-way.' },
      { pattern: /Where a sidewalk shed is in existence for less than 3 years, the penalties shall be assessed at \$10 per linear foot of sidewalk shed per month in which work was not in progress/i,
        text: 'For a shed up less than three years, the rate is $10 per linear foot per month without active work.' },
      { pattern: /Where a sidewalk shed is in existence for 3 years but less than 4 years, the penalties shall be assessed at \$100 per linear foot of sidewalk shed per month in which work was not in progress/i,
        text: 'From three years to under four years, the rate is $100 per linear foot per month without active work.' },
      { pattern: /Where a sidewalk shed is in existence for 4 years or more, the penalties shall be assessed at \$200 per linear foot[\s\S]*?penalties shall not exceed \$6,000 per month\./i,
        text: 'At four years or more, the rate is $200 per linear foot per month without active work, with a $6,000 monthly cap in this tier.' },
      { pattern: /shall not apply to one- or two-family homes or to sidewalk sheds that are installed in connection with new building, enlargement, or demolition work for which a permit has been issued\./i,
        text: 'These penalties exclude one- and two-family homes and sheds for permitted new construction, enlargement or demolition.' },
    ],
  },
  {
    matches: question => /\b(?:uniform land use review procedure|ULURP)\b/i.test(question)
      && /\b(?:what (?:is|does|kinds?|types?)|which (?:projects?|applications?)|explain)\b/i.test(question)
      && !/\b(?:deadline|days|appeal|vote|project at|require[ds]? for my)\b/i.test(question),
    book: 'NYC Charter', citation: '§ 197-c',
    clauses: [
      { pattern: /Except as otherwise provided in this charter, applications[\s\S]*?shall be reviewed pursuant to a uniform review procedure[\s\S]*?\(5\) Site selection for capital projects[^;]+;/i,
        text: 'The Charter requires a uniform review process for certain land-use applications, including zoning changes, changes to the city map, certain special permits, and selecting sites for capital projects.' },
      { pattern: /The department of city planning shall be responsible for certifying that applications pursuant to subdivision a of this section are complete and ready to proceed through the uniform land use review procedure provided for in this section\./i,
        text: 'The Department of City Planning certifies that an application is complete and ready for review.' },
    ],
  },
  {
    matches: question => /\b(?:police commissioner|commissioner of (?:the )?(?:nypd|police department))\b/i.test(question)
      && /\bwho\b.*\bappoints?\b/i.test(question) && !/\b(?:current|named|today|yesterday|in \d{4})\b/i.test(question),
    book: 'NYC Charter', citation: '§ 431',
    clauses: [
      { pattern: /the police commissioner who shall be appointed by the mayor and shall, unless sooner removed, hold office for a term of five years\./i,
        text: 'The mayor appoints the NYC police commissioner. The Charter sets a five-year term, subject to earlier removal.' },
    ],
  },
  {
    matches: question => /\b(?:city council|council members?)\b/i.test(question)
      && /\b(?:how many (?:consecutive |full )?terms|term limits?)\b/i.test(question)
      && !/\b(?:two[- ]year|partial|resign\w*|special election|vacancy)\b/i.test(question),
    book: 'NYC Charter', citation: '§ 1138',
    clauses: [
      { pattern: /council member if that person had previously held such office for two or more consecutive full terms, unless one full term or more has elapsed since that person last held such office\./i,
        text: 'A NYC Council member may serve two consecutive full terms. After that, at least one full term must pass before they can serve in that office again.' },
    ],
  },
];

export function reviewedCivicRule(question: string, passages: readonly EvidencePassage[]): GroundedAnswer | undefined {
  const rule = rules.find(item => item.matches(question));
  if (!rule) return;
  const candidates = passages.filter(p => p.corpus === rule.book && p.citation === rule.citation);
  const claims: GroundedClaim[] = [];
  for (const { pattern, text } of rule.clauses) {
    const match = candidates.find(p => pattern.test(p.text));
    const quote = match && pattern.exec(match.text)?.[0];
    if (!match || !quote) return reviewedInsufficient;
    claims.push({ kind: 'rule', sourceId: match.id, text, quote });
  }
  return { status: 'answered', claims };
}
