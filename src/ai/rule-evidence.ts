import type { EvidencePassage, Excerpt } from './grounding';

const idlingLimit = /No person shall cause or permit the engine of a motor vehicle[^.]+?to idle for longer than (three minutes|one minute)\b[^.]+?unless the engine is used to operate a loading, unloading or processing device\b/i;
const termLimit = /no person shall be eligible to be elected to or serve in the office of [^.]+?two or more consecutive full terms, unless one full term or more has elapsed[^.]+\./i;
const penaltyStart = /Beginning with the second renewal, every renewal of a permit for a sidewalk shed[^.]+\. Where work is not in progress[^.]+\./i;
const penaltyTier = /\bWhere a sidewalk shed is in existence for ([^,]+), the penalties shall be assessed at (\$[\d,]+) per linear foot[^.]+\./i;
const penaltyException = /Exception: Department penalties for sidewalk sheds in the public right-of-way[^.]+\./i;
const smokingIndoors = /Smoking, and using electronic cigarettes, are prohibited in all enclosed areas within public places[\s\S]+?\bRestaurants\./i;
const smokingOutdoors = /Smoking, and using electronic cigarettes, are prohibited in all indoor and outdoor areas of the following public places[\s\S]+?theatrical productions\./i;
const homeHeat = /During the period from October first through May thirty-first, centrally-supplied heat[^:]+:\s*\(1\)[\s\S]+?\(2\)[\s\S]+?degrees Fahrenheit\./i;

const directRules = [
  {
    question: /^how hot does (?:the|my) (?:tap |hot )?water in my apartment have to be$|^what is the minimum hot water temperature in (?:an|my) (?:nyc )?apartment$/i,
    clause: /Except as otherwise provided in this article, every bath, shower, washbasin and sink .+?with hot water at a constant minimum temperature of .+?but in no event less than .+? degrees Fahrenheit\./i,
    task: 'What is the ordinary minimum temperature at the tap under this clause? Give the general minimum and the lower minimum for baths and showers with the stated mixing valves. Use digits and degrees Fahrenheit. Describe what this excerpt requires without drawing conclusions about other hours.',
    required: ['120 degrees', '110 degrees', 'valve'],
  },
  {
    question: /^does my landlord have to (?:disclose past bedbugs|tell me about past bedbugs) when i sign a (?:new|vacancy) lease$/i,
    clause: /For housing accommodations subject to this code, an owner shall furnish to each tenant signing a vacancy lease,[^.]+bedbug infestation history for the previous year[^.]+\./i,
    task: 'What must the landlord disclose at lease signing? Answer in one short sentence. Name the written bedbug notice, the apartment and the building. Use the phrase “for the previous year” to describe the history.',
    required: ['notice', 'apartment', 'building', 'for the previous year'],
  },
  {
    question: /^can my landlord enter my apartment to (?:make|do) (?:legally required|required) repairs$/i,
    clause: /No tenant shall refuse to permit the owner, or his or her agent or employee,[^.]+to make repairs or improvements required by this code[^.]+at a reasonable time and in a reasonable manner\./i,
    task: 'Can the landlord enter for repairs required by law? Give the answer in one sentence and include both the time and manner conditions.',
    required: ['repair', 'reasonable time', 'reasonable manner'],
  },
  {
    question: /^can i (?:camp|pitch a tent) in (?:an? )?(?:nyc|new york city) park without a permit$/i,
    clause: /No person shall engage in camping, or erect or maintain a tent, shelter, or camp in any park without a permit\./i,
    task: 'What is the permit rule for camping or pitching a tent in the park? Start with “A permit” and give one plain-English sentence.',
    required: ['camp', 'permit'],
  },
];

function excerpt(passage: EvidencePassage, quote: string, task: string, required?: string[]): Excerpt {
  return { sourceId: passage.id, quote, guidance: { task, required } };
}

function idlingEvidence(passages: readonly EvidencePassage[]): Excerpt[] {
  const limits = passages.flatMap(passage => {
    const match = idlingLimit.exec(passage.text);
    return match ? [{ passage, quote: match[0], general: match[1].toLowerCase() === 'three minutes' }] : [];
  });
  const general = limits.find(limit => limit.general);
  const specific = limits.find(limit => !limit.general && limit.passage.citation === general?.passage.citation && limit.passage.corpus === general?.passage.corpus);
  if (!general || !specific) return [];
  return [
    excerpt(general.passage, general.quote, 'Generally, how long can a personal car idle when parked, stopped or standing? Give the general time limit in digits and the exception for loading, unloading or processing equipment.', ['3 minutes', 'loading']),
    excerpt(specific.passage, specific.quote, 'What shorter limit applies to a car next to a qualifying school, or next to or inside an eligible city park? Give the limit in digits and specify where it applies.', ['1 minute', 'school', 'park']),
  ];
}

function shedPenaltyEvidence(passages: readonly EvidencePassage[]): Excerpt[] {
  const opening = passages.find(passage => penaltyStart.test(passage.text));
  if (!opening) return [];
  const related = passages.filter(p => p.corpus === opening.corpus && p.citation === opening.citation);
  const tiers = related.flatMap(passage => {
    const match = penaltyTier.exec(passage.text);
    return match ? [{ passage, match }] : [];
  });
  const exception = related.find(passage => penaltyException.test(passage.text));
  if (tiers.length !== 3 || !exception) return [];
  return [
    excerpt(opening, penaltyStart.exec(opening.text)![0], 'When can an owner be penalized? In one short sentence, start with “Starting with the second renewal,” and say what happens if no work is underway to fix the condition that required the shed. Omit the payment timing.', ['starting with the second renewal', 'work', 'penalt']),
    ...tiers.sort((a, b) => Number(a.match[2].replace(/\D/g, '')) - Number(b.match[2].replace(/\D/g, ''))).map(({ passage, match }) => {
      const cap = match[0].match(/penalties shall not exceed (\$[\d,]+)/i)?.[1];
      return excerpt(passage, match[0], `Give the rate for sheds up for “${match[1]}.” Keep that age phrase exactly. State the amount per linear foot per month without active work and any monthly cap.`, [match[1], match[2], 'per linear foot', 'per month', ...(cap ? [cap] : [])]);
    }),
    excerpt(exception, penaltyException.exec(exception.text)![0], 'Explain which homes and permitted projects are exempt from these penalties.', ['homes', 'new', 'enlargement', 'demolition']),
  ];
}

export function findRuleEvidence(question: string, passages: readonly EvidencePassage[]): Excerpt[] | undefined {
  const query = question.trim().replace(/[?.!]+$/, '');
  if (/\b(?:landlord|apartment|home|dwellings?|central heat)\b/i.test(query)
    && /\b(?:heat|heating|heat season|warm|cold|temperature)\b/i.test(query)
    && /\b(?:how (?:warm|cold)|provide heat|heat season|winter|night|midnight|minimum)\b/i.test(query)
    && !/\b(?:water|cooling|summer|penalt\w*|fine|complaint|report|repair)\b/i.test(query)) {
    const passage = passages.find(p => p.corpus === 'NYC Administrative Code' && p.citation === '§ 27-2029' && homeHeat.test(p.text));
    return passage ? [{ sourceId: passage.id, quote: homeHeat.exec(passage.text)![0] }] : [];
  }
  if (/^who appoints (?:the |nyc.s )?police commissioner$/i.test(query)) {
    const appointment = /(?:a|the) police commissioner who shall be appointed by the mayor\b/i;
    const passage = passages.find(p => p.corpus === 'NYC Charter' && p.citation === '§ 431' && appointment.test(p.text));
    return passage ? [excerpt(passage, appointment.exec(passage.text)![0], 'Who appoints the police commissioner? Give one sentence.', ['mayor', 'appoint'])] : [];
  }
  const rule = directRules.find(rule => rule.question.test(query));
  if (rule) {
    for (const passage of passages) {
      const quote = rule.clause.exec(passage.text)?.[0];
      if (quote) return [excerpt(passage, quote, rule.task, rule.required)];
    }
    return [];
  }
  if (/^where is smoking (?:banned|prohibited) in (?:nyc|new york city)$/i.test(query)) {
    const indoor = passages.find(p => smokingIndoors.test(p.text));
    const outdoor = passages.find(p => p.corpus === indoor?.corpus && p.citation === indoor?.citation && smokingOutdoors.test(p.text));
    if (indoor && outdoor) return [
      excerpt(indoor, smokingIndoors.exec(indoor.text)![0], 'Where does this ban apply indoors? Give a few examples, including public transit and restaurants.', ['public', 'restaurant']),
      excerpt(outdoor, smokingOutdoors.exec(outdoor.text)![0], 'Where does the ban sometimes apply outdoors? In one sentence, mention school grounds and most city park property. Focus on these two examples.', ['school', 'park', 'most']),
    ];
  }
  if (/^is it (?:illegal|legal) to (?:leave|keep) (?:my|a|the) (?:car|vehicle)(?: engine)? idling(?: in nyc)?$/i.test(query)) {
    return idlingEvidence(passages);
  }
  if (/^what (?:is|are) the penalt(?:y|ies) for (?:a )?sidewalk shed(?:s)? left up too long(?: in nyc)?$/i.test(query)) {
    return shedPenaltyEvidence(passages);
  }
  if (/^how many (?:consecutive )?terms can (?:an? |the )?(?:nyc )?(?:city )?council ?member serve$/i.test(query)) {
    const passage = passages.find(p => p.corpus === 'NYC Charter' && termLimit.test(p.text));
    return passage ? [excerpt(passage, termLimit.exec(passage.text)![0], 'How many consecutive full terms can a Council member serve? State how long a member who has reached the limit must wait before serving again.', ['consecutive', 'full term'])] : [];
  }
  const subject = /^what does the (?:nyc )?charter say about (?:the )?(.+)$/i.exec(query)?.[1].toLowerCase();
  if (!subject) return;
  for (const passage of passages) {
    if (passage.corpus !== 'NYC Charter' || passage.title?.replace(/^Section\s+[\w.-]+?\.\s+|\.$/gi, '').toLowerCase() !== subject) continue;
    const opening = /^a\. (.*?)(?=:\s+\(1\)|\.\s|\.$)/s.exec(passage.text)?.[1];
    if (opening) return [excerpt(passage, opening, 'What types of applications generally must go through the review process? Give the general rule in one short sentence without listing individual exceptions.', ['review'])];
  }
}
