import type { EvidencePassage, GroundedClaim } from './grounding';

interface LocationPassage extends EvidencePassage {
  titleNumber?: string;
  chapter?: { citation: string; title: string };
}

export type LawLocation = GroundedClaim & { kind: 'location' };

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function namedLaw(question: string) {
  const request = /^where (?:is|can i (?:find|read)|do i find)\s+(?:the\s+)?([a-z0-9][a-z0-9 '’-]*?)\s+(law|act|ordinance|rule)(?:\s+(?:located|in (?:nyc|new york city|the administrative code)))?[?.!]*$/i.exec(question.trim());
  if (!request) return null;
  const topic = normalize(request[1]).replace(/^(?:nyc|new york city)(?: s)?\s+/, '');
  if (topic.split(' ').length < 2) return null;
  return { topic, name: topic + ' ' + request[2].toLowerCase() };
}

function headingOf(passage: LocationPassage) {
  const heading = passage.title?.trim() ?? '';
  return heading.startsWith(passage.citation)
    ? heading.slice(passage.citation.length).replace(/^[.\s]+|[.\s]+$/g, '')
    : heading.replace(/^Section\s+[\w.-]+?\.\s+/i, '').replace(/\.+$/, '');
}

function includesWords(value: string, phrase: string) {
  return (' ' + normalize(value) + ' ').includes(' ' + phrase + ' ');
}

function locateCharterSection(question: string, passages: readonly LocationPassage[]): LawLocation | null {
  const namedSection = /^which (?:nyc )?charter section (?:sets up|establishes|creates|covers|governs|addresses) (.+?)[?.!]*$/i.exec(question.trim())?.[1];
  const namedChapter = /^where (?:is|can i find) (?:the )?(.+?)['’]s (.+?) section in (?:the )?(?:nyc )?charter[?.!]*$/i.exec(question.trim());
  const subject = normalize(namedSection ?? namedChapter?.[2] ?? '').replace(/^the /, '');
  if (!subject) return null;

  const charter = passages.filter(p => p.corpus === 'NYC Charter' && p.title && p.text.trim()
    && (!namedChapter || includesWords(p.chapter?.title ?? '', normalize(namedChapter[1]))));
  const importantWords = (value: string) => normalize(value).split(' ')
    .filter(word => word.length > 3 && !['against', 'with', 'from', 'about'].includes(word))
    .map(word => word.replace(/s$/, ''));
  const words = importantWords(subject);
  const direct = charter.find(p => normalize(headingOf(p)) === subject)
    ?? charter.find(p => includesWords(p.text, 'there shall be an ' + subject) || includesWords(p.text, 'there shall be a ' + subject));
  // Common-language requests may say "police officers" where a heading says "members of the police department".
  const related = words.length > 2 && charter.find(p => {
    const titleWords = importantWords(headingOf(p));
    const matches = words.filter(word => titleWords.includes(word));
    const bodyWords = importantWords(p.text);
    return matches.length >= 2 && words.filter(word => bodyWords.includes(word) || matches.includes(word)).length > words.length / 2;
  });
  const section = direct || related;
  if (!section) return null;
  const heading = headingOf(section);
  const title = /^office$/i.test(heading) && namedSection && includesWords(section.text, subject)
    ? namedSection.trim().replace(/^the /i, '') : heading;
  const opening = charter.find(p => p.citation === section.citation && /^(?:a\.|\(a\))\s/.test(p.text.trim()));
  const evidence = opening ?? section;
  return { kind: 'location', sourceId: evidence.id, quote: evidence.text.trim(), text: `See “${title}” in the NYC Charter.` };
}

export function findLawLocation(question: string, passages: readonly LocationPassage[]): LawLocation | null {
  const charter = locateCharterSection(question, passages);
  if (charter) return charter;
  const requested = namedLaw(question);
  if (!requested) return null;
  const administrative = /\bin the administrative code[?.!]*$/i.test(question.trim());
  const available = passages.filter(p => p.corpus && p.title && p.citation && p.text.trim()
    && (!administrative || p.corpus === 'NYC Administrative Code'));
  // A statutory short title is stronger evidence than a matching subject heading.
  const section = available.find(p => /\bshort title\b/i.test(headingOf(p)) && includesWords(p.text, requested.name))
    ?? available.find(p => includesWords(headingOf(p), requested.topic));
  if (!section) return null;

  const title = section.titleNumber && /^\d+(?:-\w+)?$/.test(section.titleNumber) ? 'Title ' + section.titleNumber : '';
  const chapter = /^(?:(Title\s+\d+(?:-\w+)?),\s*)?(Chapter\s+\d+(?:[.-]\w+)*)$/i.exec(section.chapter?.citation.trim() ?? '');
  const division = [chapter?.[1] || title, chapter?.[2]].filter(Boolean).join(', ');
  const place = division ? division + ' of the ' + section.corpus : 'the ' + section.corpus;
  const chapterTitle = section.chapter?.title.split(/:\s+/).slice(1).join(': ');
  const text = chapter && chapterTitle
    ? 'See ' + place + ', “' + chapterTitle + '.”'
    : 'Start with “' + headingOf(section) + '” in ' + place + '.';

  return { kind: 'location', sourceId: section.id, quote: section.text.trim(), text };
}

export function lawLocationMatchesSources(claim: GroundedClaim, question: string, passages: readonly LocationPassage[]) {
  const location = findLawLocation(question, passages);
  return Boolean(location && location.sourceId === claim.sourceId && location.quote === claim.quote && location.text === claim.text);
}
