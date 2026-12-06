import type { EvidencePassage } from './grounding';
import { reviewedCommerce } from './reviewed-commerce';
import { reviewedHousing } from './reviewed-housing';
import { reviewedNeighborhood } from './reviewed-neighborhood';
import { reviewedPublicSpace } from './reviewed-public-space';

export function reviewedRule(question: string, passages: readonly EvidencePassage[]) {
  return reviewedHousing(question, passages) ?? reviewedPublicSpace(question, passages)
    ?? reviewedNeighborhood(question, passages) ?? reviewedCommerce(question, passages);
}
