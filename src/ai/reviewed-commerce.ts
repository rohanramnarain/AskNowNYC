import type { EvidencePassage } from './grounding';
import type { ReviewedReply } from './reviewed-evidence';
import { findReviewedExcerpt, reviewedAnswer, reviewedClarification, reviewedInsufficient } from './reviewed-evidence';

const groupSalesCondition = 'which, as a group, had annual gross sales in the previous tax year of two hundred fifty thousand dollars ($250,000) or more';
const unitPricing = /All consumer commodities designated by the commissioner in accordance with subdivision \(a\) of section 20-710 hereof exposed for sale or offered for sale shall be plainly marked by a stamp, tag, label or sign at the point of display with the appropriate price per measure; provided however, that the provisions of this section shall not apply to any food store having had annual gross sales in the previous tax year of less than two hundred fifty thousand dollars, \(\$250,000\) unless it is a part of a network of subsidiaries, affiliates, or other member stores, under direct or indirect common control, which, as a group, had annual gross sales in the previous tax year of two hundred fifty thousand dollars \(\$250,000\) or more\./;
const waiverCondition = 'if such provisions are expressly waived in such collective bargaining agreement';
const groceryAgreement = /Notwithstanding subdivision a of this section, the provisions of this chapter shall not apply to any employee in the construction or grocery industry covered by a valid collective bargaining agreement if such provisions are expressly waived in such collective bargaining agreement\./;
const modificationCondition = 'the petitioner does not agree to adopt such modifications';
const caféHearing = /The department shall hold a public hearing on a petition for a sidewalk cafe if \(i\) a community board has submitted a recommendation to deny the petition; \(ii\) a community board has submitted a recommendation to approve such petition with substantial modifications or conditions and the petitioner does not agree to adopt such modifications; or \(iii\) the department has determined that such a hearing would be beneficial to address a concern about the effect of a sidewalk cafe at the proposed location\./;
const registerPrice = /No retail store shall charge a retail price for any stock keeping item, whether or not exempt under subdivision c of this section, which exceeds the lower of any item, shelf, sale or advertised price of such stock keeping item\./;
const tradeNameChange = /Licensees shall notify the commissioner or the commissioner's designee of any change of trade name at least ten days before such change becomes effective, and no such change may take place without the prior written approval of the commissioner or the commissioner's designee\./;
const money = '\\$((?:\\d{1,3}(?:,\\d{3})+|\\d{1,8})(?:\\.\\d{2})?)';

function dollars(raw: string) {
  return Number(raw.replaceAll(',', ''));
}

function afterDetail(question: string) {
  const [original, ...lines] = question.split('\n');
  const text = lines.join('\n').trim().replace(/[’‘]/g, "'").replace(/[.!]$/, '');
  return { original, detail: text };
}

function unitPriceRule(question: string, detail: string, passages: readonly EvidencePassage[]) {
  const source = findReviewedExcerpt(passages, '§ 20-709', unitPricing);
  if (!source) return reviewedInsufficient;
  const storeSales = new RegExp(`\\b(?:sold|had(?: annual gross sales of)?) ${money}[^.!?]{0,55}\\b(?:last|previous) (?:tax )?year\\b`, 'i').exec(question)?.[1];
  if (!storeSales || dollars(storeSales) >= 250_000) return reviewedAnswer(source,
    'For an item covered by this section, the store must display the price per measure. A food store qualifies for the small-store exception if its prior tax year gross sales were below $250,000 and it is outside a commonly controlled group that reached $250,000 in that tax year.');
  if (!detail) return reviewedClarification(source, groupSalesCondition,
    'Did the stores under common control have combined gross sales of $250,000 or more in the previous tax year?');
  const groupSales = new RegExp(`^(?:(?:(?:the|our) group(?:'s|’s) annual gross sales|(?:the|our) stores' combined gross sales) (?:last|in the previous) tax year (?:was|were) (?:exactly )?)?${money}$`, 'i').exec(detail)?.[1];
  if (/^yes$/i.test(detail) || (groupSales !== undefined && dollars(groupSales) >= 250_000)) return reviewedAnswer(source,
    'No. The small-store exception does not apply when the commonly controlled group had $250,000 or more in gross sales in the previous tax year. Show the price per measure at the point of display for the covered item.');
  if (/^no$/i.test(detail) || groupSales !== undefined) return reviewedAnswer(source,
    'Yes, under this section. The food store is below $250,000 in gross sales for the previous tax year, and its commonly controlled group is also below $250,000, so the price-per-measure requirement in this section does not apply.');
  return reviewedInsufficient;
}

function groceryLeaveRule(question: string, detail: string, passages: readonly EvidencePassage[]) {
  const source = findReviewedExcerpt(passages, '§ 20-916', groceryAgreement);
  if (!source) return reviewedInsufficient;
  const noWaiver = /\b(?:agreement|contract) (?:does not|doesn['’]t) expressly waive\b/i;
  if (/^no$/i.test(detail) || /^(?:the|our) (?:agreement|contract) (?:does not|doesn't) expressly waive (?:the city(?:'s)? |nyc(?:'s)? )?(?:(?:paid )?safe and sick time|(?:these |the )?city) (?:rules|requirements|provisions)$/i.test(detail) || (!detail && noWaiver.test(question))) {
    return reviewedAnswer(source, 'No. The grocery-industry exception requires a valid collective bargaining agreement that expressly waives these city provisions. Without that waiver, this exception does not exclude you.');
  }
  if (/^yes$/i.test(detail)) return reviewedAnswer(source,
    'Yes. The city chapter does not apply under this grocery-industry exception if you are covered by a valid collective bargaining agreement that expressly waives the chapter’s provisions.');
  return detail ? reviewedInsufficient : reviewedClarification(source, waiverCondition,
    'Does your collective bargaining agreement expressly waive the city’s safe and sick time provisions?');
}

function caféHearingRule(detail: string, passages: readonly EvidencePassage[]) {
  const source = findReviewedExcerpt(passages, '§ 19-160.2', caféHearing);
  if (!source) return reviewedInsufficient;
  if (!detail) return reviewedClarification(source, modificationCondition,
    'Did you agree to adopt the substantial changes or conditions the community board recommended?');
  if (/^(?:no|i (?:decline to|did not|do not|don't) (?:agree to )?(?:adopt|accept) the (?:substantial )?(?:changes|modifications|conditions)(?: or conditions)? the board recommended)$/i.test(detail)) {
    return reviewedAnswer(source, 'Yes. The department must hold a public hearing because the community board recommended approving your sidewalk café with substantial changes or conditions that you did not agree to adopt.');
  }
  if (/^yes$/i.test(detail)) return reviewedAnswer(source,
    'No, agreeing to adopt the substantial changes removes that reason for a mandatory department hearing. The department must still hold a hearing if the community board recommended denial or if the department determines that a hearing would help address a concern about the site.');
  return reviewedInsufficient;
}

function shelfPriceRule(question: string, passages: readonly EvidencePassage[]) {
  const source = findReviewedExcerpt(passages, '§ 20-708.1', registerPrice);
  if (!source) return reviewedInsufficient;
  const priceLabels = new RegExp(`(?:${money})\\s+(?:(?:marked |printed )?on (?:it|(?:the|its) (?:shelf|item|package|tag))|in (?:(?:the|its) )?(?:current )?(?:ad|advertisement|circular))\\b`, 'gi');
  const prices = [...question.matchAll(priceLabels)].map(([, value]) => dollars(value));
  const requestedPrice = new RegExp(`\\bcharg\\w* (?:me )?(?:the )?${money}(?=\\s+(?:that |at )|[?.!]|$)`, 'i').exec(question)?.[1];
  const summary = 'A covered retail store cannot charge more than the lowest applicable item, shelf, sale, or advertised price for the same product.';
  const totalAmounts = [...question.matchAll(new RegExp(money, 'g'))].length;
  if (!requestedPrice || prices.length < 2 || totalAmounts !== prices.length + 1) return reviewedAnswer(source, summary);
  const ceiling = Math.min(...prices);
  const max = ceiling.toLocaleString('en-US', { style:'currency', currency:'USD', maximumFractionDigits:ceiling % 1 === 0 ? 0 : 2 });
  const no = requestedPrice && dollars(requestedPrice) > ceiling ? 'No. ' : '';
  return reviewedAnswer(source, `${no}${summary} Of the prices you gave, ${max} is the lowest, so the store cannot charge more than ${max} under this rule.`);
}

export function reviewedCommerce(question: string, passages: readonly EvidencePassage[]): ReviewedReply | undefined {
  const { original, detail } = afterDetail(question);
  if (/\b(?:grocery|food store|market|supermarket)\b/i.test(original) && /\b(?:per[- ](?:ounce|pound|measure|unit)|unit[- ]pric\w*)\b/i.test(original)
    && /\b(?:common(?:ly)? control(?:led)?|affiliat\w*|part of a chain)\b/i.test(original) && /\b(?:covered|designated)\b/i.test(original)) return unitPriceRule(original, detail, passages);
  if (/\b(?:grocery store|grocery industry|supermarket)\b/i.test(original) && /\b(?:collective bargaining agreement|union contract)\b/i.test(original)
    && /\b(?:safe (?:and|or|&) sick(?: time| leave)|paid sick(?: time| leave))\b/i.test(original) && /\b(?:i['’]m covered|i am covered|covered by|applies to me)\b/i.test(original)) return groceryLeaveRule(original, detail, passages);
  if (/\bsidewalk caf[eé](?![\p{L}\p{N}])/iu.test(original) && /\bcommunity board\b/i.test(original) && /\bsubstantial (?:changes|modifications|conditions)\b/i.test(original)
    && /\b(?:approve|approval)\b/i.test(original) && /\b(?:public )?hearing\b/i.test(original)
    && /\b(?:department|dot)\b/i.test(original)) return caféHearingRule(detail, passages);
  if (!detail && /\b(?:covered retail store|covered (?:nyc )?(?:supermarket|grocery store)|large (?:nyc )?(?:supermarket|grocery store))\b/i.test(original)
    && /\b(?:check[- ]?out|register|cashier)\b/i.test(original) && /\bcharg\w*\b/i.test(original)
    && /\b(?:shelf|advertised|current ad|sale price)\b/i.test(original) && !/\b(?:refund|fines?|penalt\w*|coupon|gift card|membership|tax)\b/i.test(original)) return shelfPriceRule(original, passages);
  if (!detail && /\b(?:chapter (?:two|2)|consumer affairs|consumer and worker protection)\b/i.test(original) && /\blicen[cs]e\b/i.test(original)
    && /\btrade name\b/i.test(original) && /\bchang\w*\b/i.test(original) && /\b(?:notice|notif\w*|know|approval|permission)\b/i.test(original)) {
    const source = findReviewedExcerpt(passages, '§ 20-113', tradeNameChange);
    return source ? reviewedAnswer(source, 'Notice alone is not enough. Give the commissioner or their designee at least ten days’ notice before the trade name change takes effect and obtain their written approval before making the change.') : reviewedInsufficient;
  }
}
