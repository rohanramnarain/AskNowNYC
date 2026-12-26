import { findAddressSpan, hasAddressText, hasOutsideNYCAddress } from '../addresses/address-span';
import { isPermitDate } from '../after-hours/query';
import { retryableSnapshot } from '../search/snapshot-assets';
import type auditedEvidence from '../../evaluation/b32/375-pearl-evidence.json';
import evidenceUrl from '../../evaluation/b32/375-pearl-evidence.json?url';

export const contractEvidenceUrl = evidenceUrl;
export const contractTimelineQuestion = 'How much did the City pay for the HRA office lease at 375 Pearl St, Manhattan?';
export const dcasRecordsRequestUrl = 'https://www.nyc.gov/site/dcas/about/foil-requests.page';
export const pearlContractId = 'CT185620185401561';
export const transferRequest = 'Please provide the executed Human Resources Administration office lease and registration or Advice of Award for CT1-856-20185401561 (PIN 85621I0115001) at 375 Pearl Street, Manhattan. Please include the executed assignment, amendment, consent or other instrument underlying version 12 and the recorded January 1, 2020 end date. Please include the effective date, outgoing and incoming landlords, successor FMS contract IDs, related registrations and payment ledger for each ID.';

const fmsIds = /\b(?:CT[1-9]|CTA[1-9]|MA[1-9]|RCT[1-9])(?:[-\p{Pd}\s]*\d{3})(?:[-\p{Pd}\s]*\d{11})(?![\p{L}\d-])/giu;
const financeTopic = /\b(?:contracts?|fms|checkbook|public spending|pay(?:ments?)?|paid|spen[dt]|fund(?:ed|ing)|financed|lease(?:s|hold)?|registrations?|registered|amend(?:ment|ed)|transfer)\b/i;
const officeTopic = /\b(?:office|city|municipal|government|procurement|hra|dss|dcas|department|nyc|vendor|sabey)\b/i;
const knownParty = /\b(?:hra|dss|dcas|human resources administration|(?:department of )?social services|(?:department of )?citywide administrative services|sabey(?: data cent(?:er|re) properties(?:[, ]+llc)?)?)\b/i;
const auditedVendor = /\bsabey data cent(?:er|re) properties(?:[, ]+l\.?l\.?c\.?)?\b(?!\s+(?:[ivx]+|\d+)\b)/gi;
const differentContract = /\b(?:nypd|dsny|dof|fdny|doe|hpd|police department|fire department|department of (?:finance|sanitation|education)|intergate|my (?:apartment|lease)|residential lease|furniture|(?:successor|next|replacement) (?:lease|contract))\b/i;
const otherVendor = /\b(?:llc|l\.l\.c\.?|inc|corp|corporation|llp)\b/i;
const separateWork = /\b(?:data[-\s]?cent(?:er|re)s?|sprinklers?|scaffold(?:s|ing)?|[BMQSX]\d{8}-[A-Z]\d(?:-[A-Z]{2})?)\b/i;
const paymentTopic = /\b(?:paid|pay(?:ments?)?|spend(?:ing)?|spent|fund(?:ed|ing)|financed|cost)\b/i;
const reviewedStreet = /\b375\s+pearl\s+(?:st(?:reet)?)\b/i;
const reviewedPremises = /^375 pearl st(?:reet)?(?: (?:manhattan|new york(?: city)?)(?: ny)?)?(?: 10038)?$/i;
const otherBorough = /\b(?:bronx|brooklyn|queens|staten island)\b/i;
const addressLookup = /^(?:(?:please )?(?:show(?: me)?|find|check|look up|list|open) )?(?:the )?(?:office )?(?:leases?|contracts?(?: timeline| history)?)(?: (?:at|for)(?: this address)?)?[.?!]*$/i;

const idsIn = (question: string) => [...question.matchAll(fmsIds)]
  .map(match => match[0].toUpperCase().replace(/[\p{Pd}\s]+/gu, ''));

export function isContractTimelineQuestion(question: string) {
  if (idsIn(question).length || /\b(?:checkbook(?: nyc)?|contract (?:timeline|history)|public contracts)\b/i.test(question)) return true;
  if (!financeTopic.test(question)) return false;
  // Payment wording alone can introduce any City expense. Wait for the object.
  if (/\b(?:how much did|who)\b/i.test(question) && !/\b(?:contracts?|leases?|payments?|registrations?|vendors?)\b/i.test(question)
    && !knownParty.test(question) && !separateWork.test(question) && !differentContract.test(question)) return false;
  return reviewedStreet.test(question) || knownParty.test(question) || differentContract.test(question)
    || officeTopic.test(question) && /\b(?:contracts?|office lease|who (?:paid|funded)|how much did)\b/i.test(question);
}

export type ContractRequest = { lookup: 'contract-timeline'; fiscalYear?: string };
type ContractSelection = { kind: 'ready'; parameters: ContractRequest } | { kind: 'unsupported'; message: string };
const coverageMessage = 'This pilot covers the verified HRA office lease at 375 Pearl St, Manhattan. Try that address, its FMS contract ID, HRA, DCAS or Sabey Data Center Properties.';

export function parseContractTimelineQuestion(question: string, location?: string): ContractSelection {
  const normalized = question.normalize('NFKC');
  const unsupported = (message: string): ContractSelection => ({ kind: 'unsupported', message });
  const ids = idsIn(normalized);
  const address = findAddressSpan(normalized, normalized.length, true);
  // An explicit street overrides a previously selected or shared place.
  const addressLabel = address?.text ?? location;
  const otherAddress = hasAddressText(normalized) && !address;
  const cleanAddress = addressLabel?.toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  const subject = normalized.replace(auditedVendor, 'Sabey');
  const version = /\b(?:version\s+|v)(\d+)\b/gi;
  if (separateWork.test(subject)) {
    return unsupported('The Checkbook evidence covers the HRA office lease. I couldn’t verify a contract or funding for that separate work from these records. Ask for permit history to see the DOB records.');
  }
  if (hasOutsideNYCAddress(normalized) || otherAddress || ids.some(id => id !== pearlContractId)
    || otherBorough.test(subject) || differentContract.test(subject) || otherVendor.test(subject)
    || cleanAddress && !reviewedPremises.test(cleanAddress)) {
    return unsupported(coverageMessage);
  }
  // Brooklyn also has a 375 Pearl St. An unqualified street is enough only
  // alongside the known lessee, agency, vendor, ZIP or FMS identifier.
  if (!ids.length && !knownParty.test(normalized)) {
    if (!/\b(?:manhattan|10038)\b/i.test(cleanAddress ?? '')) {
      return unsupported(cleanAddress ? 'Which borough? The verified HRA office lease is at 375 Pearl St in Manhattan.' : coverageMessage);
    }
    const terms = address ? normalized.slice(0, address.start) + normalized.slice(address.end) : normalized;
    if (terms.trim() && !addressLookup.test(terms.replace(/\s+([.?!])/g, '$1').trim())) {
      return unsupported('Which lease? This address has separate leases. Ask for the HRA office lease or provide its FMS contract ID.');
    }
  }
  if ([...normalized.matchAll(version)].some(match => match[1] !== '1' && match[1] !== '12')) {
    return unsupported('This capture contains version 1 and version 12. I couldn’t verify the version you requested.');
  }
  const period = /\b(?:fy\s*|fiscal year\s+)(20\d{2})\b/gi;
  const years = [...new Set([...normalized.matchAll(period)].map(match => match[1]))];
  const remaining = normalized.replace(fmsIds, '').replace(period, '');
  const unsupportedPeriod = /\b(?:20\d{2}|last (?:year|month)|this (?:year|month)|year to date|(?:per|each) month|monthly|calendar year)\b/i;
  if (paymentTopic.test(normalized) && (years.length > 1 || unsupportedPeriod.test(remaining))) {
    return unsupported('Payments in this capture are grouped by NYC fiscal year. Ask for a single fiscal year, for example FY2020, or for the total under this contract ID.');
  }
  const fiscalYear = paymentTopic.test(normalized) ? years[0] : undefined;
  return { kind: 'ready', parameters: { lookup: 'contract-timeline', fiscalYear } };
}

export type ContractEvidence = typeof auditedEvidence;
export type ContractTimeline = { kind: 'contract-timeline'; evidence: ContractEvidence; fiscalYear?: string };

export function paymentCents(value: string) {
  if (!/^-?\d+\.\d{2}$/.test(value)) throw new Error('Invalid published amount');
  const cents = Number(value.replace('.', ''));
  if (!Number.isSafeInteger(cents)) throw new Error('Published amount exceeds safe precision');
  return cents;
}

export function validateContractEvidence(evidence: ContractEvidence) {
  const { subject, registeredViews, payments, capturedDateInNewYork } = evidence;
  if (evidence.schema !== 1 || subject.fmsId !== pearlContractId || subject.address !== '375 Pearl St, Manhattan'
    || registeredViews.length !== 2 || !isPermitDate(capturedDateInNewYork)) throw new Error('Invalid lease evidence');
  const [first, latest] = registeredViews;
  const original = first.record.prime_contract_original_amount;
  if (first.record.prime_contract_version !== '1' || latest.record.prime_contract_version !== '12'
    || first.sourceQuery.criteria.fiscal_year !== '2018' || first.record.prime_contract_current_amount !== original
    || registeredViews.some(({ record, sourceQuery }) => record.prime_contract_id !== subject.fmsId
      || sourceQuery.criteria.contract_id !== subject.fmsId || sourceQuery.rowsReturned !== 1
      || record.prime_vendor !== payments.payee || record.prime_contracting_agency !== subject.contractingAgency
      || record.prime_contract_original_amount !== original || record.prime_vendor_spent_to_date !== payments.postedAmount
      || !isPermitDate(record.prime_contract_start_date) || !isPermitDate(record.prime_contract_end_date)
      || paymentCents(record.prime_contract_current_amount) < 0)) throw new Error('Inconsistent contract versions');
  if (payments.sourceQuery.domain !== 'Spending' || payments.contractId !== subject.fmsId
    || payments.sourceQuery.criteria.contract_id !== subject.fmsId || payments.sourceQuery.rowsReturned !== payments.sourceQuery.apiRecordCount
    || !isPermitDate(payments.firstIssueDate) || !isPermitDate(payments.lastIssueDate)
    || payments.firstIssueDate > payments.lastIssueDate) throw new Error('Incomplete payment evidence');
  for (const breakdown of [payments.byFiscalYear, payments.byExpenseCategory]) {
    const buckets = Object.values(breakdown);
    if (buckets.reduce((sum, bucket) => sum + paymentCents(bucket.amount), 0) !== paymentCents(payments.postedAmount)
      || buckets.reduce((sum, bucket) => sum + bucket.rows, 0) !== payments.sourceQuery.rowsReturned) {
      throw new Error('Payment totals do not reconcile');
    }
  }
  return evidence;
}

const loadEvidence = retryableSnapshot(async () => {
  const response = await fetch(contractEvidenceUrl, { redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!response.ok) throw new Error('The contract snapshot could not load');
  return validateContractEvidence(await response.json());
});

export async function searchContractTimeline({ fiscalYear }: ContractRequest): Promise<ContractTimeline> {
  return { kind: 'contract-timeline', evidence: await loadEvidence(), fiscalYear };
}
