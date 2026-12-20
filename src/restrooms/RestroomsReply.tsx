import { Accessibility, ArrowUpRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { MobilityLinks, type ExploreMobility } from '../locations/MobilityLinks';
import { ReplyActions } from '../ReplyActions';
import { changingTable, matchingRestrooms, restroomHours, restroomMapPoints, restroomSiteSources, type RestroomResult, type RestroomSite } from './data';
import { restroomDataset, restroomLocator, restroomProvenance, restroomQuestion, restroomRadius, type RestroomFilters } from './query';
import './restrooms.css';

type Outcome = RestroomResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };

const dates = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const distanceLabel = (miles: number) => miles * 1609.344 < 10 ? 'Less than 10 m' : `${Math.round(miles * 1609.344)} m`;
const filterLabels = { wheelchair: 'Wheelchair-accessible', changing: 'Changing table' } as const;

function SourceLink({ label, url }: { label: string; url: string }) {
  return <a href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function EntryNotes({ site }: { site: RestroomSite }) {
  return <>
    {site.additional_notes && <p>{site.additional_notes}</p>}
    {site.operator === 'Throne Labs' && <p>Unlock with the QR code, text message, the Throne app, or a partner tap card. See the operator link for instructions.</p>}
    {site.ids.includes('row-rh6v~p5kp_3wwt') && <p>Brooklyn Public Library lists an accessible restroom on the lower level, reachable by elevator.</p>}
  </>;
}

function RestroomResults({ result, onExplore, onNewQuestion }: { result: RestroomResult; onExplore: ExploreMobility; onNewQuestion: () => void }) {
  const { request, nearby, sourceDate } = result;
  const { location, time } = request;
  const [filters, setFilters] = useState(request.filters);
  const matching = matchingRestrooms(nearby, filters, time);
  const points = restroomMapPoints(matching);
  const first = matching[0];
  const firstSource = first && restroomSiteSources(first.site)[0];
  const { boundaries, retry } = useLocalMapSnapshot(points.length > 0);
  const map = useMapPreview<string>();
  const highlighted = map.preview ?? map.selected;
  const nearbyOperational = nearby.filter(({ site }) => site.status === 'Operational').length;

  function toggle(filter: keyof RestroomFilters) {
    map.close();
    setFilters(current => ({ ...current, [filter]: !current[filter] }));
  }

  return <>
    <div className="answer-card restroom-answer">
      <p className="restroom-headline" role="status">{first ? `Closest ${time ? 'scheduled match' : 'listed restroom'} is ${first.site.facility_name}` : 'No matching public restrooms in this snapshot'}</p>
      <p>{location.label} · Within half a mile, straight-line distance</p>
      {first && <>
        <p><strong>{restroomHours(first.site)}</strong> · {distanceLabel(first.distance)} away</p>
        <p>{[first.site.accessibility ?? 'Accessibility unknown', first.site.restroom_type].filter(Boolean).join(' · ')}</p>
        {firstSource && <SourceLink label={first.site.operator === 'Throne Labs' ? 'NYC311 entry instructions' : firstSource.label} url={firstSource.url} />}
      </>}
      {!first && <p>{nearbyOperational > 0 ? time ? 'No nearby listing confirms the selected features and hours for this time.'
        : 'No nearby operational listing confirms every selected feature.' : nearby.length > 0 ? 'The City lists nearby facilities as closed or out of service.'
        : 'The City snapshot has no restroom records within half a mile of this address.'}</p>}
      <p>City inventory updated <time dateTime={sourceDate}>{dates.format(new Date(sourceDate + 'T00:00:00Z'))}</time>. {time
        ? 'Scheduled hours are based on New York local time. Check the operator for current availability.'
        : 'Check published hours and current availability before visiting.'}</p>
    </div>
    <MobilityLinks current="restrooms" location={location} onExplore={onExplore} />
    <fieldset className="restroom-filters">
      <legend>Accessibility filters</legend>
      <div>{(Object.keys(filterLabels) as (keyof RestroomFilters)[]).map(filter => <label key={filter}>
        <input type="checkbox" checked={filters[filter]} onChange={() => toggle(filter)} />{filterLabels[filter]}
      </label>)}</div>
    </fieldset>
    {points.length > 0 && (boundaries ? <LocalResultsMap boundaries={boundaries} center={location.point} radius={restroomRadius}
      label="Public restrooms map" descriptionText="Numbered map points match the locations in the list. Restrooms at the same coordinates share a point."
      interaction={map} showRadius minStageWidth={points.length > 16 ? 850 : undefined}
      markers={points.map(point => ({ id: point.id, point: point.coordinates, name: point.matches.map(({ site }) => site.facility_name).join(' · '),
        summary: <>{point.matches.map(({ site, distance }) => <p key={site.ids[0]}>
          {point.matches.length > 1 && <><strong>{site.facility_name}</strong><br /></>}
          {restroomHours(site)} · {site.accessibility ?? 'Accessibility unknown'} · {distanceLabel(distance)} away
        </p>)}</>,
        sources: [...new Map(point.matches.flatMap(({ site }) => restroomSiteSources(site).map(source => [source.url, source] as const))).values()],
      }))} /> : boundaries === null
      ? <p>Map data couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>
      : <PendingLine text="Loading the local map…" />)}
    {first && <section className="restroom-list" aria-label="Nearby public restrooms">
      <h3>{matching.length} {matching.length === 1 ? 'public restroom' : 'public restrooms'}{time && ' scheduled to be open'}</h3>
      <ol role="list">{points.map((point, index) => <li key={point.id} className="local-map-result"
        data-active={highlighted === point.id} {...map.hoverProps(point.id)}>
        {point.matches.map(({ site, distance }) => <div className="restroom-list-entry" key={site.ids[0]}>
          <button type="button" className="restroom-name" {...map.buttonProps(point.id)}>
            <span aria-hidden="true">{index + 1}</span>{site.facility_name}
          </button>
          <p>{[site.location_type, site.operator, site.borough, `${distanceLabel(distance)} away`].filter(Boolean).join(' · ')}</p>
          <dl>
            <div><dt>Published hours</dt><dd>{restroomHours(site)}{site.open === 'Seasonal' && ' · Seasonal'}</dd></div>
            <div><dt>Accessibility</dt><dd>{site.accessibility ?? 'Unknown'}</dd></div>
            <div><dt>Changing table</dt><dd>{changingTable(site) ?? 'Unknown'}</dd></div>
          </dl>
          <EntryNotes site={site} />
          <div className="restroom-links">{restroomSiteSources(site).map(source => <SourceLink key={source.url} {...source} />)}</div>
        </div>)}
      </li>)}</ol>
    </section>}
    <div className="restroom-links" aria-label="Public restroom data sources">
      <SourceLink label="NYC311 restroom directory" url={restroomLocator} />
      <SourceLink label="NYC Open Data" url={restroomDataset} />
      <SourceLink label="Snapshot provenance" url={restroomProvenance} />
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'restrooms', question: restroomQuestion(location.label, filters, Boolean(time)), place: location },
      withoutAddress: { area: 'restrooms', question: restroomQuestion('[NYC address]', filters, Boolean(time)), edit: true },
    }} />
  </>;
}

export function RestroomsReply({ outcome, onExplore, onNewQuestion, onEdit, onRetry }: {
  outcome: Outcome; onExplore: ExploreMobility; onNewQuestion: () => void; onEdit: () => void; onRetry: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      const box = title?.getBoundingClientRect();
      if (box && (box.top < 8 || box.bottom + 94 > (window.visualViewport?.height ?? innerHeight))) {
        title?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply" aria-labelledby={headingId}>
    <div className="reply-head"><span className="reply-avatar" aria-hidden="true"><Accessibility size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Find public restrooms</h2></div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the City’s restroom snapshot…" />}
    {outcome.kind === 'restrooms' && <RestroomResults onExplore={onExplore} result={outcome} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'restrooms' && outcome.kind !== 'loading' && <>
      <div className="answer-card">
        <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={outcome.kind === 'error' ? onRetry : onEdit}>
          {outcome.kind === 'error' ? 'Retry restroom lookup' : 'Edit question'}
        </button>
      </div>
      <ReplyActions onNewQuestion={onNewQuestion} />
    </>}
  </section>;
}
