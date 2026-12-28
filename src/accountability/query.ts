export const trackerSource = 'https://www.nyc.gov/site/operations/programs/rabrc.page';
export const trackerIndex = 'https://transcripts.beta.nyc/rabrc/reports-reviewed.csv';
export const trackerProvenance = '/accountability/PROVENANCE.json';
export const decemberExample = 'What reports did NYC propose dropping or publishing less often in December 2026?';
export const reversalExample = 'Did the City Council reject the 911 report waiver?';
export const annualExample = 'What happened to the annual 311 report?';

const commission = /\b(?:rabrc|(?:government )?accountability tracker|report and advisory board review commission)\b/i;
const changes = /\b(?:waiv\w*|dropp?\w*|eliminat\w*|discontinu\w*|abolish\w*|less (?:often|frequent\w*)|propos\w*|challeng\w*|stop(?:ped|ping)?|reinstat\w*|revers\w*|overturn\w*|reject\w*|what happened to)\b/i;
const body = /\badvisory (?:boards?|bodies|body|committees?|councils?)\b/i;

export function isAccountabilityQuestion(text: string) {
  if (commission.test(text)) return true;
  if (/\b(?:public hearings?|city record|boardstat|report (?:a|an|my|this)|call(?:ed|ing)? (?:311|911))\b/i.test(text)) return false;
  if (/\b911\b/i.test(text) && (/\b(?:waivers?|operational time analysis)\b/i.test(text)
    || /\b(?:reports?|reporting)\b/i.test(text) && /\b(?:response[- ]times?|waiv\w*|requirement|council|quarterly|stop\w*|what happened)\b/i.test(text))) return true;
  if (/\b(?:annual 311 report|311 annual report|311 report waiver|311 reporting requirement)\b/i.test(text)) return true;
  if (/\bcouncil\b/i.test(text) && /\bwaivers?\b/i.test(text)
    && /\b(?:approv\w*|disapprov\w*|reject\w*|overturn\w*|revers\w*)\b/i.test(text)) return true;
  if (/\b(?:reporting(?: requirements?)?|reports?)\b/i.test(text) && changes.test(text)
    && /\b(?:waiv\w*|reporting requirements?|(?:nyc|city|commission|council|agency|nypd) (?:propos\w*|vot\w*|want\w*)|advisory|less often|311|911)\b/i.test(text)) return true;
  return body.test(text) && changes.test(text)
    || /\b(?:commission|rabrc)\b.*\b(?:propos\w*|vot\w*)\b.*\bdec(?:ember)?\.? (?:18,? )?2026\b/i.test(text);
}

export function isAccountabilityDraft(text: string) {
  return /\b(?:rab(?:r|rc)?|(?:government )?accountab\w*|911 (?:rep\w*|waiv\w*|operat\w*)|annual 311(?: rep\w*)?|what reports did (?:nyc|the city)|advisory board rev\w*)$/i.test(text.trim());
}
