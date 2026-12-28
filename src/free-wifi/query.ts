import { hasOutsideNYCAddress } from '../addresses/address-span';
import type { MapLocation } from '../addresses/types';
import { linkKioskTerms } from '../civic-dictionary/service-aliases';

export const wifiDataset = 'https://data.cityofnewyork.us/d/n6c5-95xh';
export const wifiLocator = 'https://link.nyc/find-a-link.html';
export const wifiProvenance = `${import.meta.env?.BASE_URL ?? '/'}free-wifi/PROVENANCE.json`;
export const wifiAddressPrompt = 'Which NYC street address should I look near?';
export const wifiDraft = 'Where can I get free Wi-Fi near [NYC address]?';
export const wifiExample = wifiDraft.replace('[NYC address]', '360 Adams St, Brooklyn');

const topic = /\b(?:wi[\s\p{Pd}]*fi|free internet|public (?:wireless|internet)(?: access)?)\b/iu;
const nearby = /\b(?:near(?:by|est)?|around|closest|close to|by|at|where|find|show|map|locations?|kiosks?|hotspots?|on my block)\b/i;
const otherTopic = /\b(?:landlord|law|legal|broadband plan|home internet|password|troubleshoot|how (?:do|can) i connect)\b/i;

export function isFreeWifiQuestion(question: string, selectedMode = false) {
  return (topic.test(question) || linkKioskTerms.test(question)) && !otherTopic.test(question)
    && (selectedMode || nearby.test(question) || /^(?:free |public )?(?:wi[\s\p{Pd}]*fi|link\s*nyc)\s*[?.!]?$/iu.test(question.trim()));
}

export function parseFreeWifiQuestion(question: string, address?: MapLocation) {
  if (hasOutsideNYCAddress(question)) {
    return { kind: 'unsupported', message: 'This lookup covers LinkNYC kiosks near street addresses in New York City.' } as const;
  }
  if (!address) return { kind: 'clarify', missing: 'address', prompt: wifiAddressPrompt } as const;
  return { kind: 'ready', parameters: address } as const;
}
