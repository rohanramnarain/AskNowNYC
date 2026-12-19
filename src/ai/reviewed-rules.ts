import type { EvidencePassage } from './grounding';
import { reviewedBroadbandPlan } from './reviewed-broadband-plan';
import { reviewedCivicRule } from './reviewed-civic-rules';
import { reviewedCommerce } from './reviewed-commerce';
import { reviewedEverydayRule } from './reviewed-everyday';
import { reviewedHousing } from './reviewed-housing';
import { reviewedNeighborhood } from './reviewed-neighborhood';
import { reviewedParking } from './reviewed-parking';
import { reviewedPublicSpace } from './reviewed-public-space';
import { reviewedSanitation } from './reviewed-sanitation';
import { reviewedTenantRights } from './reviewed-tenant-rights';
import { reviewedWorkerRights } from './reviewed-worker-rights';

export function reviewedCityRule(question: string, passages: readonly EvidencePassage[]) {
  return reviewedParking(question, passages) ?? reviewedSanitation(question, passages) ?? reviewedWorkerRights(question, passages);
}

export function reviewedRule(question: string, passages: readonly EvidencePassage[]) {
  return reviewedBroadbandPlan(question, passages) ?? reviewedCityRule(question, passages) ?? reviewedHousing(question, passages) ?? reviewedPublicSpace(question, passages)
    ?? reviewedNeighborhood(question, passages) ?? reviewedCommerce(question, passages) ?? reviewedCivicRule(question, passages)
    ?? reviewedTenantRights(question, passages) ?? reviewedEverydayRule(question, passages);
}
