import { ArrowUpRight, CalendarDays, Cannabis, GlassWater, MapPin, MapPinned, Store, Utensils } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MapLocation } from '../addresses/types';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import type { SharedQuestion } from '../shared-question';
import { NeighborhoodStreetMap } from './NeighborhoodStreetMap';
import type { ActivityCategory, CityLicenseSource, FoundActivity, NeighborhoodFilters, NeighborhoodResult, NeighborhoodRun } from './types';
import './neighborhood.css';

const categories = {
  business: { label: 'Business license', icon: Store },
  liquor: { label: 'Liquor', icon: GlassWater },
  cannabis: { label: 'Cannabis', icon: Cannabis },
  dining: { label: 'Outdoor dining', icon: Utensils },
  events: { label: 'Street events', icon: CalendarDays },
} satisfies Record<ActivityCategory, { label: string; icon: typeof MapPin }>;

const activityDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const localNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const coverageUrl = 'https://slam.beta.nyc/about/';

const recordElementId = (id: string) => `neighborhood-record-${encodeURIComponent(id)}`;

function formatDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const day = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(day) ? activityDate.format(day) : value;
}

function formatDistance(meters: number) {
  const feet = meters * 3.28084;
  return feet < 1320 ? `${localNumber.format(Math.max(10, Math.round(feet / 10) * 10))} ft` : `${localNumber.format(feet / 5280)} mi`;
}

function safeSourceUrl(url: string) {
  try { return new URL(url).protocol === 'https:' ? url : undefined; }
  catch { return undefined; }
}

type MappedActivity = FoundActivity & { point: NonNullable<FoundActivity['point']>; distanceMeters: number };

function isMappedActivity(record: FoundActivity): record is MappedActivity {
  return record.category !== 'events' && !!record.point && record.distanceMeters !== undefined;
}

function CityLicenseMap({ center: [latitude, longitude], radius, records, address }: {
  center: MappedActivity['point']; radius: number; records: MappedActivity[]; address: string;
}) {
  const interaction = useMapPreview<string>();
  const [boundaries, setBoundaries] = useState<BoundarySnapshot | null>();
  const [mapAttempt, setMapAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void loadLocalMapBoundaries().then(data => {
      if (active) setBoundaries(data);
    }, () => {
      if (active) setBoundaries(null);
    });
    return () => { active = false; };
  }, [mapAttempt]);

  if (boundaries === null) return <p>Map data couldn’t load. <button className="text-button" type="button" onClick={() => {
    setBoundaries(undefined);
    setMapAttempt(attempt => attempt + 1);
  }}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading the local map…" />;

  // Neighborhood records use latitude first. The shared map uses longitude first.
  return <LocalResultsMap boundaries={boundaries} center={[longitude, latitude]} radius={radius / 1609.344} showRadius
    label={`City license map near ${address}`}
    descriptionText="Select a pin for the license details and public record. The dashed circle is the search radius."
    markerCountLabel={`${records.length} mapped ${records.length === 1 ? 'record' : 'records'}`}
    markers={records.map(record => {
      const [lat, lon] = record.point;
      const source = safeSourceUrl(record.sourceUrl);
      return { id: record.id, name: record.name, point: [lon, lat],
        summary: <p>{[categories[record.category].label, record.status, record.address].filter(Boolean).join(' · ')}</p>,
        sources: source ? [{ label: record.sourceLabel, url: source }] : [] };
    })} interaction={interaction} />;
}

function ActivityCard({ record }: { record: FoundActivity }) {
  const { label, icon: Icon } = categories[record.category];
  const source = safeSourceUrl(record.sourceUrl);
  const date = record.date ? formatDate(record.date) : undefined;
  const endDate = record.endDate ? formatDate(record.endDate) : undefined;
  const distance = record.distanceMeters && record.distanceMeters > 0 ? formatDistance(record.distanceMeters) : undefined;
  return <li className="neighborhood-record" id={recordElementId(record.id)} tabIndex={-1} data-category={record.category}>
    <div className="neighborhood-record-top">
      <span className="neighborhood-category"><Icon size={15} aria-hidden="true" />{label}</span>
      {record.status && <span className="neighborhood-status">{record.status}</span>}
    </div>
    <h3>{record.name}</h3>
    {(record.address || distance) && <p className="neighborhood-address">
      {record.address}{record.address && distance && ' · '}{distance && `About ${distance} away`}
    </p>}
    {date && <p className="neighborhood-date">{record.dateLabel && `${record.dateLabel} `}
      <time dateTime={record.date}>{date}</time>
      {endDate && endDate !== date && <> to <time dateTime={record.endDate}>{endDate}</time></>}
    </p>}
    {record.detail && <p className="neighborhood-detail">{record.detail}</p>}
    {source && <a className="neighborhood-link" href={source} target="_blank" rel="noreferrer"
      aria-label={`Open ${record.sourceLabel} for ${record.name}`}>{record.sourceLabel}<ArrowUpRight size={14} aria-hidden="true" /></a>}
  </li>;
}

type NeighborhoodView = Extract<SharedQuestion, { area: 'neighborhood' }>;

function ActivityResults({ result, question, initialView, onSelect, onDistrictMap, onFilter, onRetry, onNewQuestion }: {
  result: NeighborhoodResult;
  question: string;
  initialView?: NeighborhoodView;
  onSelect: (query: string) => void;
  onDistrictMap: (location: MapLocation) => void;
  onFilter?: (category: ActivityCategory | 'all', applied?: NeighborhoodFilters) => void;
  onRetry: () => void;
  onNewQuestion: () => void;
}) {
  const [filter, setFilter] = useState<ActivityCategory | 'all'>(initialView?.filter ?? 'all');
  function chooseFilter(category: ActivityCategory | 'all') {
    setFilter(category);
    onFilter?.(category, result.filters);
  }
  const location = result.location;
  const typeList = result.categories.filter(category => result.records.some(record => record.category === category));
  const records = filter === 'all' ? result.records : result.records.filter(record => record.category === filter);
  const total = filter === 'all' ? result.total : result.counts?.[filter] ?? records.length;
  const city = result.cityLicenses?.state === 'ready' ? result.cityLicenses : undefined;
  const cityUnavailable = result.cityLicenses?.state === 'unavailable';
  const slamUnavailable = result.coverage === 'unavailable';
  const usesSlam = !!result.district && result.categories.some(category => !city?.sources.some(source => source.category === category));
  const cityScope = city?.sources.map(source => source.category === 'business' ? 'DCWP business licenses' : 'DOT outdoor dining').join(' and ');
  const showsDistrictEvents = result.kind === 'address' && records.some(record => record.category === 'events');
  const mappedRecords = result.kind === 'address' ? records.filter(isMappedActivity) : [];
  const radius = result.radiusMeters !== undefined && filter !== 'events' && result.categories.some(category => category !== 'events')
    ? formatDistance(result.radiusMeters) : undefined;
  const districtUrl = result.district && safeSourceUrl(result.district.url);
  const year = result.filters?.period?.year;
  const recordLabel = `${city && !usesSlam ? 'city license' : 'public'} ${total === 1 ? 'record' : 'records'}`;
  if (result.kind === 'ambiguous' || result.kind === 'unmatched') return <>
    <p className="neighborhood-notice" role="status">{result.detail ?? (result.kind === 'ambiguous'
      ? 'Which location did you mean?' : 'I couldn’t match that location in this snapshot. Try a full street address with its borough or a covered community district.')}</p>
    {!!result.choices?.length && <ul className="neighborhood-choices" role="list">
      {result.choices.map(choice => <li key={choice.query}>
        <button type="button" onClick={() => onSelect(choice.query)}><MapPin size={15} aria-hidden="true" />{choice.label}</button>
      </li>)}
    </ul>}
    <SnapshotNotes date={result.snapshotDate} />
    <ReplyActions onNewQuestion={onNewQuestion} />
  </>;

  return <>
    <div className="neighborhood-location">
      <div>
        <p className="neighborhood-place">{result.title}</p>
        {result.kind === 'address' && (result.district?.name || result.otherDistrict) && <p>{result.district?.name ?? result.otherDistrict}</p>}
      </div>
      {radius && <span className="neighborhood-radius">Mapped licenses and dining within about {radius} by straight-line distance</span>}
    </div>
    {cityScope && <p className="neighborhood-scope">
      {result.coverage === 'outside' && 'This address is outside SLAM’s six-district coverage. '}
      {result.coverage === 'uncertain' && 'SLAM coverage is uncertain near this district boundary. '}
      Showing {cityScope}{usesSlam ? ' alongside SLAM records.' : ' from NYC Open Data.'}
    </p>}
    {location && <button type="button" className="map-result-action" onClick={() => onDistrictMap(location)}>
      <MapPinned size={16} aria-hidden="true" /> See district map
    </button>}
    {(cityUnavailable || slamUnavailable) && <div className="neighborhood-error">
      {cityUnavailable && <p role="alert">The NYC Open Data license snapshot couldn’t load.</p>}
      {slamUnavailable && <p role="alert">SLAM coverage couldn’t be checked for this address.</p>}
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
    </div>}
    {year && !result.coverage && result.history === 'dated-records' && <p className="neighborhood-scope">
      Showing {year} start, receipt, and issue dates available in this snapshot. Historical coverage is incomplete.
    </p>}
    {typeList.length > 1 && <div className="neighborhood-filters" role="group" aria-label="Filter public records">
      <button type="button" aria-pressed={filter === 'all'} onClick={() => chooseFilter('all')}>All records</button>
      {typeList.map(category => <button key={category} type="button" aria-pressed={filter === category}
        onClick={() => chooseFilter(category)}>{categories[category].label}</button>)}
    </div>}
    {showsDistrictEvents && <p className="neighborhood-scope">Street events are listed for the whole district. SLAM does not publish coordinates for those events.</p>}
    {records.length ? <>
      <p className="neighborhood-count" role="status">
        {records.length === total ? total : `${records.length} of ${total}`} {recordLabel}
      </p>
      {mappedRecords.length > 0 && result.center && result.radiusMeters !== undefined && (result.district
        ? <NeighborhoodStreetMap key={filter} center={result.center} radius={result.radiusMeters} records={mappedRecords} address={result.title}
          onOpenRecord={id => {
            const record = document.getElementById(recordElementId(id));
            record?.focus({ preventScroll: true });
            record?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }} />
        : <CityLicenseMap key={filter} center={result.center} radius={result.radiusMeters} records={mappedRecords} address={result.title} />)}
      <ul className="neighborhood-records" role="list">{records.map(record => <ActivityCard key={record.id} record={record} />)}</ul>
      {city && filter === 'all' && city.sources.some(source => source.category === 'dining') && result.counts?.dining === 0
        && <p className="neighborhood-scope">No DOT outdoor dining licenses appear in this radius.</p>}
    </> : !cityUnavailable && (!slamUnavailable || city) && <p className="neighborhood-notice" role="status">{city
      ? 'No matching records appear in this radius in the available snapshots.' : result.coverage === 'outside'
      ? 'Address found. The SLAM records snapshot covers six community districts and doesn’t include this location.'
      : result.coverage === 'uncertain'
        ? 'Address found. The district boundary is too close to verify SLAM coverage here.'
        : result.history === 'unavailable'
          ? `Historical coverage is unavailable for ${year} and these record types.`
          : year ? `No matching dated records for ${year} in this area of the snapshot.`
            : 'No matching records in this snapshot. New or unlisted activity may be missing.'}</p>}
    {city && <CityLicenseNotes sources={city.sources} />}
    {(!city || usesSlam) && <SnapshotNotes date={result.snapshotDate} districtUrl={districtUrl} />}
    <ReplyActions onNewQuestion={onNewQuestion} share={{ replay: {
      area: 'neighborhood', question, filter, year, place: location, district: location ? undefined : result.district?.id,
      categories: result.filters?.categories.origin === 'default' ? undefined : result.filters?.categories.value,
      liquor: result.filters?.liquor.origin === 'default' ? undefined : result.filters?.liquor.value,
    } }} />
  </>;
}

function CityLicenseNotes({ sources }: { sources: CityLicenseSource[] }) {
  return <section className="neighborhood-notes" aria-label="City license snapshot sources">
    <ul role="list">{sources.map(source => <li key={source.url}>
      <a className="neighborhood-link" href={source.url} target="_blank" rel="noreferrer">
        {source.publisher}<ArrowUpRight size={14} aria-hidden="true" />
      </a>{' · '}<time dateTime={source.date}>{formatDate(source.date)}</time>
    </li>)}</ul>
    <a className="neighborhood-link" href={`${import.meta.env.BASE_URL}neighborhood/CITY-LICENSES-PROVENANCE.json`}
      target="_blank" rel="noreferrer">City snapshot provenance<ArrowUpRight size={14} aria-hidden="true" /></a>
  </section>;
}

function SnapshotNotes({ date, districtUrl }: { date?: string; districtUrl?: string }) {
  return <footer className="neighborhood-notes">
    {date && <p><strong>SLAM snapshot</strong> <time dateTime={date}>{formatDate(date)}</time> · Check the source for updates.</p>}
    <div className="neighborhood-links">
      {districtUrl && <a className="neighborhood-link" href={districtUrl} target="_blank" rel="noreferrer">District in SLAM<ArrowUpRight size={14} aria-hidden="true" /></a>}
      <a className="neighborhood-link" href={coverageUrl} target="_blank" rel="noreferrer">Data and coverage at BetaNYC’s SLAM<ArrowUpRight size={14} aria-hidden="true" /></a>
      <a className="neighborhood-link" href={`${import.meta.env.BASE_URL}neighborhood/SLAM-PROVENANCE.json`} target="_blank" rel="noreferrer">Snapshot provenance<ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
  </footer>;
}

interface NeighborhoodResultsProps {
  run: NeighborhoodRun;
  initialView?: NeighborhoodView;
  onNewQuestion: () => void;
  onRetry: () => void;
  onSelect: (query: string) => void;
  onDistrictMap: (location: MapLocation) => void;
  onFilter?: (category: ActivityCategory | 'all', applied?: NeighborhoodFilters) => void;
}

export function NeighborhoodResults({ run, initialView, onNewQuestion, onRetry, onSelect, onDistrictMap, onFilter }: NeighborhoodResultsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      const height = window.visualViewport?.height ?? window.innerHeight;
      if (rect.top < 8 || rect.bottom + 96 > height) title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [run.id]);

  return <section className="conversation-reply neighborhood-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><MapPinned size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Neighborhood activity</h2>
    </div>
    {run.state === 'loading' && <PendingLine text="Looking up the public-record snapshot on this device…" />}
    {run.state === 'error' && <div className="neighborhood-error">
      <p role="alert">{run.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
    </div>}
    {run.state === 'ready' && <ActivityResults key={run.id} result={run.result} question={run.question} initialView={initialView} onSelect={onSelect} onDistrictMap={onDistrictMap}
      onFilter={onFilter} onRetry={onRetry} onNewQuestion={onNewQuestion} />}
    {run.state !== 'ready' && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
