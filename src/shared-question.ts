import { hasAddressText } from './addresses/address-span';
import type { MapLocation } from './addresses/types';
import { isPermitDate, isPermitTime } from './after-hours/query';
import { bikeVehicles, type BikeFilter } from './bikestat/query';
import { boundaryLayerIds, type BoundaryLayerId } from './boundaries/types';
import { buildingQuestionDraft, housingDraft, isHousingOverviewQuestion, isRentStabilizationQuestion, isTenantTopic, rentQuestionDraft, validHpdBuildingId } from './building-records/query';
import { getSnapshotMapTool, isSnapshotMapArea, snapshotMapTools, type SnapshotMapArea } from './capabilities/snapshot-map-tools';
import { validFoodSourceRecord, type FoodSourceRecord } from './foodscape/source-record';
import { communityDistrictLabel } from './locations/community-districts';
import { activityCategories, type ActivityCategory } from './neighborhood/types';
import { stationsDraft } from './step-free/query';
import { stormwaterDraft } from './stormwater/query';
import { playgroundFilterIds, type PlaygroundFilter } from './playgrounds/query';
import { isNoticeId, nearbyHearingQuestion } from './public-hearings/query';
import { usesBundledSnapshots } from './platform';

const prefix = '#question-v1=';
const maxFragment = 8000;
const categories = [...activityCategories, 'business'] as const;

export type SharedQuestion = { question: string; place?: MapLocation; edit?: true } & (
  | { area: 'laws'; detail?: string }
  | { area: 'boardstat'; district: string; month: string }
  | { area: 'community-budget'; district: string; year: number }
  | { area: 'bikestat'; district: string; period: string; vehicle: BikeFilter }
  | { area: 'neighborhood'; district?: string; year?: number; categories?: ActivityCategory[];
      liquor?: 'all' | 'pending' | 'active'; filter: ActivityCategory | 'all' }
  | { area: 'boundaries'; layer: BoundaryLayerId; region?: string; citywide: boolean }
  | { area: 'playgrounds'; filters: readonly PlaygroundFilter[]; radius: number }
  | { area: 'foodscape'; district?: string; asOf?: number; sourceRecord?: FoodSourceRecord }
  | { area: 'stormwater' }
  | { area: 'step-free' | Exclude<SnapshotMapArea, 'open-streets' | 'public-hearings' | 'accountability' | 'council-bills' | 'city-contracts' | 'city-awards' | 'capital-funding' | 'capital-timeline' | 'capital-spending'> }
  | { area: 'open-streets'; date: string }
  | { area: 'public-hearings'; date: string; noticeId?: string }
  | { area: 'building-records'; buildingId?: number }
  | { area: 'after-hours'; date: string; time?: string }
  | { area: 'street-trees' | 'urban-heat' }
  | { area: 'neighborhood-data'; place?: never }
);

export type ShareResult = { replay: SharedQuestion; withoutAddress?: SharedQuestion };

const text = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max;
const oneOf = (value: unknown, values: readonly string[]) => typeof value === 'string' && values.includes(value);
const year = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1900 && value <= 2100;
const district = (value: unknown) => typeof value === 'string' && Boolean(communityDistrictLabel(value));
const month = (value: unknown) => typeof value === 'string' && /^(?:19|20)\d{2}-(?:0[1-9]|1[012])$/.test(value);
const finiteWithin = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const allIn = (value: unknown, values: readonly string[]) => Array.isArray(value) && value.length <= values.length && value.every(item => oneOf(item, values));

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function location(value: unknown) {
  return record(value) && text(value.label, 200) && Array.isArray(value.point) && value.point.length === 2
    && finiteWithin(value.point[0], -75, -72) && finiteWithin(value.point[1], 39, 42);
}

function valid(value: unknown): value is SharedQuestion {
  if (!record(value) || !text(value.question, 500) || (value.place !== undefined && !location(value.place))
    || (value.edit !== undefined && value.edit !== true)) return false;
  if (value.sourceRecord !== undefined && (value.area !== 'foodscape' || !validFoodSourceRecord(value.sourceRecord))) return false;
  if (value.area === 'accountability' || value.area === 'council-bills' || value.area === 'city-contracts' || value.area === 'city-awards' ||
    value.area === 'capital-funding' || value.area === 'capital-timeline' || value.area === 'capital-spending') return false; // Record-only fragments have a separate parser.
  if (value.area === 'open-streets' && (typeof value.date !== 'string' || !isPermitDate(value.date))) return false;
  if (value.area === 'public-hearings') return typeof value.date === 'string' && isPermitDate(value.date)
    && (value.noticeId === undefined || isNoticeId(value.noticeId))
    && (value.edit === undefined || value.place === undefined && value.noticeId === undefined);
  const tool = getSnapshotMapTool(value.area);
  if (tool) return value.edit === true ? value.place === undefined : !tool.shareNeedsAddress || location(value.place);
  switch (value.area) {
    case 'laws': return value.place === undefined ? value.detail === undefined || text(value.detail, 500)
      : !value.edit && value.detail === undefined && isTenantTopic(value.question);
    case 'boardstat': return district(value.district) && month(value.month);
    case 'community-budget': return district(value.district) && year(value.year);
    case 'bikestat': return district(value.district) && oneOf(value.vehicle, ['all', ...bikeVehicles])
      && (month(value.period) || typeof value.period === 'string' && /^(?:19|20)\d{2}$/.test(value.period));
    case 'neighborhood': return (value.district === undefined || district(value.district)) && (value.year === undefined || year(value.year))
      && (value.categories === undefined || allIn(value.categories, categories))
      && (value.liquor === undefined || oneOf(value.liquor, ['all', 'pending', 'active'])) && oneOf(value.filter, ['all', ...categories]);
    case 'boundaries': return oneOf(value.layer, boundaryLayerIds) && typeof value.citywide === 'boolean'
      && (value.region === undefined || typeof value.region === 'string' && /^\d{1,3}$/.test(value.region));
    case 'playgrounds': return allIn(value.filters, playgroundFilterIds) && (value.radius === 1 || value.radius === 2);
    case 'foodscape': return (value.district === undefined || district(value.district))
      && (value.edit === undefined || value.place === undefined)
      && (value.asOf === undefined || finiteWithin(value.asOf, 0, 4_102_444_800_000));
    case 'after-hours': return typeof value.date === 'string' && isPermitDate(value.date)
      && (value.time === undefined || typeof value.time === 'string' && isPermitTime(value.time));
    case 'stormwater': case 'step-free': return value.edit === true ? value.place === undefined : location(value.place);
    case 'building-records':
      if (value.edit) return value.place === undefined && value.buildingId === undefined;
      if (!location(value.place)) return false;
      if (isHousingOverviewQuestion(value.question)) return value.buildingId === undefined || validHpdBuildingId(value.buildingId);
      return isRentStabilizationQuestion(value.question) ? value.buildingId === undefined : validHpdBuildingId(value.buildingId);
    case 'street-trees': case 'urban-heat': return true;
    case 'neighborhood-data': return value.place === undefined;
    default: return false;
  }
}

export function isSharedQuestionHash(hash: string) {
  return hash.startsWith('#question-');
}

export function readSharedQuestion(hash: string): SharedQuestion | undefined {
  if (!hash.startsWith(prefix) || hash.length > maxFragment) return;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
    return valid(parsed) ? parsed : undefined;
  } catch {
    return;
  }
}

export function sharedFragmentUrl(hash: string) {
  const base = usesBundledSnapshots() ? 'https://asknownyc.web.app/' : window.location.href;
  const url = new URL(import.meta.env.BASE_URL, base);
  url.hash = hash;
  return url.href;
}

export function sharedQuestionUrl(replay: SharedQuestion) {
  // Only copy the public shape of a resolved point. Address records can carry additional fields.
  const place = replay.place && { label: replay.place.label, point: replay.place.point };
  return sharedFragmentUrl(prefix + encodeURIComponent(JSON.stringify({ ...replay, place })));
}

function hasPrivateText(value: string) {
  const normalized = value.normalize('NFKC');
  return hasAddressText(normalized) || /[+-]?\d{1,3}\.\d+\s*[,;/\s]\s*[+−-]?\d{1,3}\.\d+/.test(normalized)
    || /\b(?:address|apt\.?|apartment|unit|suite)\s*(?::|#)\s*[\p{L}\d]/iu.test(normalized);
}

export function hasShareLocation(replay: SharedQuestion) {
  return Boolean(replay.place || hasPrivateText(replay.question) || replay.area === 'laws' && replay.detail && hasPrivateText(replay.detail));
}

export function publicShareReplay({ replay, withoutAddress }: ShareResult): SharedQuestion {
  if (!hasShareLocation(replay)) return replay;
  if (withoutAddress) return withoutAddress;
  if (replay.area === 'laws' && isTenantTopic(replay.question) && replay.detail === undefined) {
    return { area: 'laws', question: replay.question };
  }
  if (replay.area === 'open-streets') return { ...replay, place: undefined,
    question: `Which Open Streets are near [NYC address] on ${replay.date}?`, edit: true };
  if (replay.area === 'public-hearings') return { area: replay.area, date: replay.date,
    question: nearbyHearingQuestion('[NYC address]', replay.date), edit: true };
  if (isSnapshotMapArea(replay.area)) {
    const tool = snapshotMapTools[replay.area];
    return { area: replay.area, question: tool.shareDraft, ...(tool.shareNeedsAddress ? {} : { place: undefined }), edit: true };
  }
  // Exact-radius results can expose a home through their distances even if the street string is removed.
  const question = {
    laws: 'Ask about an NYC law', 'street-trees': 'What street trees are near [NYC address]?',
    playgrounds: 'Find playgrounds near [NYC address]', foodscape: 'Find food near [NYC address]',
    neighborhood: 'What is licensed near [NYC address]?', boundaries: 'Which districts cover [NYC address]?',
    stormwater: stormwaterDraft,
    'step-free': stationsDraft,
    'building-records': isHousingOverviewQuestion(replay.question) ? housingDraft
      : isRentStabilizationQuestion(replay.question) ? rentQuestionDraft : buildingQuestionDraft,
    'after-hours': 'Were there after-hours construction permits near [NYC address]?',
    'urban-heat': 'How hot does it get near [NYC address]?', bikestat: 'Find reported bike summonses',
    boardstat: 'Find the monthly 311 count', 'community-budget': 'Find the adopted community board budget',
    'neighborhood-data': 'What was the NYC citywide poverty rate?',
  }[replay.area];
  if (replay.area === 'laws') return { area: 'laws', question, edit: true };
  if (replay.area === 'building-records' || replay.area === 'stormwater' || replay.area === 'step-free') return { area: replay.area, question, edit: true };
  if (replay.area === 'neighborhood') return { ...replay, question, place: undefined, district: undefined, edit: true };
  return { ...replay, question, place: undefined, edit: true };
}
