import { isPermitDate } from '../after-hours/query';
import type { FoodService } from './query';
import type { FoodLanguage } from './snap';

export type FoodSourceRecord = {
  version: string;
  sourceDate: string;
  checkedDate: string;
  scope: 'nearby' | 'district';
  services: FoodService[];
  days?: number[];
  minute?: number;
  language: FoodLanguage;
  snap?: true;
};

const fields = ['version', 'sourceDate', 'checkedDate', 'scope', 'services', 'days', 'minute', 'language', 'snap'];
const isDate = (value: unknown) => typeof value === 'string' && isPermitDate(value);
const isIntegerIn = (value: unknown, end: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < end;
const uniqueList = (value: unknown, max: number, item: (part: unknown) => boolean) =>
  Array.isArray(value) && value.length > 0 && value.length <= max && new Set(value).size === value.length && value.every(item);

export function validFoodSourceRecord(value: unknown): value is FoodSourceRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) return false;
  const { version, sourceDate, checkedDate, scope, services, days, minute, language, snap } = value as Record<string, unknown>;
  return typeof version === 'string' && /^[a-f0-9]{16}$/.test(version)
    && isDate(sourceDate) && isDate(checkedDate)
    && (scope === 'nearby' || scope === 'district')
    && uniqueList(services, 2, service => service === 'pantry' || service === 'kitchen')
    && (days === undefined || uniqueList(days, 7, day => isIntegerIn(day, 7)))
    && (minute === undefined || days !== undefined && isIntegerIn(minute, 1440))
    && (language === 'en' || language === 'es') && (snap === undefined || snap === true);
}
