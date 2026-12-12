import type { EvidencePassage } from './grounding';
import { findReviewedExcerpt, reviewMatchingClauses, reviewedAnswer, reviewedClarification, reviewedInsufficient, uncertainDetail,
  type ReviewedRule } from './reviewed-evidence';

const sickTime = /\b(?:safe(?:\s+and|[\s/]?\s*&|\s+or|\/)[\s-]*sick|sick)[- ](?:time|leave|days?)\b/i;
const sickDocumentation = /For an absence of more than 3 consecutive work days for sick time, an employer may require reasonable documentation[\s\S]*?shall not require that such documentation specify the nature of the employee's or the employee's family member's injury, illness or condition, except as required by law\. Where a health care provider charges an employee a fee for the provision of documentation requested by their employer, such employer shall reimburse the employee for such fee\./i;
const paidSickRule = /All employers that employ 5 or more employees, all employers of 1 or more domestic workers, and any employer of 4 or fewer employees that had a net income of 1 million dollars or more during the previous tax year, shall provide paid safe\/sick time[\s\S]*?All employees not entitled to paid safe\/sick time pursuant to paragraph 1 of this subdivision shall be entitled to unpaid safe\/sick time in accordance with subdivision b of this section\./i;

const rules: readonly ReviewedRule[] = [
  { topic: [sickTime, /\b(?:make up (?:for )?(?:my |the |missed |those )?(?:hours?|time|shift)|cover (?:my |the |their )?shift|find (?:someone|a (?:substitute|replacement))|replacement (?:worker|employee))\b/i,
      /\b(?:make|require|have to|insist|must|has to)\b/i],
    exclude: /\b(?:voluntar\w*|mutual consent|agree(?:d|ment)? to)\b/i,
    clauses: [{ citation: '§ 20-915', excerpt: /An employer shall not require an employee to work additional hours to make up for the hours for which such employee uses safe\/sick time or to search for or find a replacement employee to cover the hours during which the employee uses safe\/sick time\./i,
      summary: 'Your employer cannot require you to make up hours taken as protected safe or sick time or find a replacement to cover them.' }] },
  { topic: [sickTime, /\b(?:notice|advance|notify|tell (?:my|the) (?:boss|employer))\b/i, /\b(?:foreseeable|sudden\w*|unexpected\w*|how (?:early|much|far ahead)|in advance|week|days?)\b/i],
    exclude: /\b(?:doctor['’]s note|records?|poster|written notice of rights)\b/i,
    clauses: [{ citation: '§ 20-914', excerpt: /An employer may require reasonable notice of the need to use safe\/sick time\. Where such need is foreseeable,[\s\S]*?not to exceed 7 days prior to the date such safe\/sick time is to begin\. Where such need is not foreseeable,[\s\S]*?as soon as practicable\./i,
      summary: 'For a sudden illness, the employer can ask you to give notice as soon as practicable. Up to 7 days of reasonable advance notice can be required for foreseeable leave.' }] },
  { topic: [sickTime, /\b(?:cut|reduc\w+|dock\w*|punish\w*|fir(?:e|ed|ing)|threaten\w*|retaliat\w*|disciplin\w*|demot\w*)\b/i,
      /\b(?:because|for (?:asking|using|taking|requesting)|retaliat\w*)\b/i],
    exclude: /\b(?:abuse|misuse|faked|forg\w+|damages|limitations|how (?:to|do i) file)\b/i,
    clauses: [{ citation: '§ 20-918', excerpt: /No person shall take any adverse action against an employee that penalizes an employee for,[\s\S]*?exercising or attempting to exercise rights under this chapter[\s\S]*?under this chapter and implementing rules\./i,
      summary: 'Your employer cannot penalize you for exercising or trying to exercise protected safe or sick time rights.' },
    { citation: '§ 20-918', excerpt: /Adverse actions include, but are not limited to,[\s\S]*?reduction in hours or pay,/i,
      summary: 'A cut in your work hours or pay because you tried to exercise those rights can be prohibited retaliation.' }] },
];

function workdays(fact: string, isDetail: boolean) {
  if (uncertainDetail.test(fact) || /\b(?:more than|less than|at least|at most|not|never|or)\b/i.test(fact)) return;
  if (isDetail && /^\d{1,3}[.!]?$/.test(fact)) return Number.parseInt(fact, 10);
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const counts = new Set([...fact.matchAll(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+consecutive\s+(?:work[- ]?days?|scheduled shifts?)\b/gi)]
    .map(([, count]) => /^\d+$/.test(count) ? Number(count) : words.indexOf(count.toLowerCase())));
  if (counts.size === 1) return [...counts][0];
}

function doctorNote(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!sickTime.test(question) || !/\b(?:doctor['’]s note|medical (?:certificate|note|documentation)|medical proof|health care provider['’]s note)\b/i.test(question)
    || /\b(?:domestic violence|stalking|human trafficking|workers['’]? compensation|disability leave)\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 20-914', sickDocumentation);
  if (!source) return reviewedInsufficient;
  const days = workdays(detail ?? question, detail !== undefined);
  if (days && days <= 3) return reviewedAnswer(source, 'No. Under this sick-time provision, an employer can require reasonable medical documentation only after an absence of more than three consecutive work days.');
  if (days && days > 3) return reviewedAnswer(source, 'After more than three consecutive work days, an employer can require reasonable documentation. They cannot demand the diagnosis unless required by law. If your provider charges for the requested documentation, the employer must reimburse the fee.');
  return detail ? reviewedInsufficient : reviewedClarification(source, 'more than 3 consecutive work days',
    'How many consecutive scheduled work days did you miss while using sick time?');
}

function smallEmployerPay(question: string, detail: string | undefined, passages: readonly EvidencePassage[]) {
  if (!sickTime.test(question) || !/\b(?:unpaid|paid|pay)\b/i.test(question) || !/\b(?:employer|shop|business|company)\b/i.test(question)
    || !/\b(?:[1-4]|one|two|three|four) (?:employees|workers|people)\b/i.test(question)
    || !/\b(?:no|without any) domestic workers?\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 20-913', paidSickRule);
  if (!source) return reviewedInsufficient;
  const fact = detail ?? question;
  const amount = /\$(\d+(?:,\d{3})*(?:\.\d+)?)\s*(million)?\b/i.exec(fact);
  const netIncome = /\bnet income\b/i.test(fact) && /\b(?:last|prior|previous) tax year\b/i.test(fact);
  if (amount && netIncome && !uncertainDetail.test(fact) && !/\b(?:not|never|or|(?:more|less) than)\b/i.test(fact)) {
    const dollars = Number(amount[1].replaceAll(',', '')) * (amount[2] ? 1_000_000 : 1);
    const threshold = 'The cutoff is $1 million in net income for the previous tax year.';
    return reviewedAnswer(source, dollars >= 1_000_000
      ? `Accrued safe and sick time must be paid for a covered employee at that income level. ${threshold} That threshold includes exactly $1 million.`
      : `Under this NYC provision, accrued safe and sick time may be unpaid for a covered employee of an employer that small with no domestic workers and that income. ${threshold}`);
  }
  return detail ? reviewedInsufficient : reviewedClarification(source, 'a net income of 1 million dollars or more during the previous tax year',
    'What was the employer’s net income for the previous tax year?');
}

function freelanceComplaint(question: string, passages: readonly EvidencePassage[]) {
  if (!/\bfreelanc\w*\b/i.test(question) || !/\b(?:city|dcwp|commissioner)\b/i.test(question)
    || !/\bcomplaint\b/i.test(question) || !/\b(?:lawsuit|civil action|court filing)\b/i.test(question)
    || !/\bsame contract\b/i.test(question)) return;
  const source = findReviewedExcerpt(passages, '§ 20-931', /The commissioner does not have jurisdiction over a complaint if: \(a\) Either party to the contract has initiated a civil action[\s\S]*?a breach of contract arising out of the contract that is the subject of the complaint filed under subdivision a of this section, unless such civil action has been dismissed without prejudice to future claims;/i);
  if (!source) return reviewedInsufficient;
  if (/\b(?:was|has been) dismissed without prejudice\b/i.test(question) && !uncertainDetail.test(question)) {
    return reviewedAnswer(source, 'The prior court filing alone does not bar the city complaint if that action was dismissed without prejudice. Other requirements for the complaint still apply.');
  }
  return reviewedAnswer(source, 'The commissioner has no jurisdiction while a qualifying civil lawsuit over the same contract is pending. A lawsuit dismissed without prejudice does not create that bar by itself.');
}

export function reviewedWorkerRights(question: string, passages: readonly EvidencePassage[]) {
  const [query, detail, extra] = question.trim().split(/\r?\n/);
  if (extra !== undefined) return;
  return doctorNote(query, detail, passages) ?? smallEmployerPay(query, detail, passages)
    ?? (detail ? undefined : freelanceComplaint(query, passages) ?? reviewMatchingClauses(query, passages, rules));
}
