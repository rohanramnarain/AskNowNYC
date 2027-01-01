import { ArrowUpRight, ToyBrick } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { loadLocalMapBoundaries } from '../boundaries/local-map-data';
import type { BoundarySnapshot } from '../boundaries/types';
import { useMapPreview } from '../boundaries/useMapPreview';
import { neighborhoodGeographyProvenance } from '../locations/neighborhoods';
import { ReplyActions } from '../ReplyActions';
import type { SharedQuestion } from '../shared-question';
import { filterPlaygrounds, parksOpenDataDirectory, parksPlaygroundDirectory, playgroundRadii, playgroundSiteSources, playgroundSources,
  type PlaygroundResult, type PlaygroundSite } from './data';
import { playgroundFilterIds, playgroundFilters, type PlaygroundFilter } from './query';
import './playgrounds.css';

type Outcome = PlaygroundResult | { kind: 'loading' } | { kind: 'clarify'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const playLabels: Record<PlaygroundSite['play'], string> = {
  accessible: 'Wheelchair accessible', limited: 'Limited wheelchair access', inaccessible: 'Not wheelchair accessible',
  unknown: 'Wheelchair access unknown',
};
const restroomLabels: Record<PlaygroundSite['restroom'], string> = {
  accessible: 'Wheelchair accessible', limited: 'Listed without wheelchair access', none: 'No public restroom listed',
  unknown: 'Availability or access unknown',
};
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const distanceLabel = (distance: number) => distance < .01 ? 'Less than 0.01 mi' : `${distance.toFixed(2)} mi`;
const initialLimit = 10;

function PlaygroundAccess({ site }: { site: PlaygroundSite }) {
  return <dl className="playground-access">
    <div><dt>Play</dt><dd>{playLabels[site.play]}</dd></div>
    <div><dt>Restroom</dt><dd>{restroomLabels[site.restroom]}</dd></div>
    <div><dt>Inclusive features</dt><dd>{site.inclusive === null ? 'Unknown' : site.inclusive ? 'Listed' : 'Not listed'}</dd></div>
  </dl>;
}

type PlaygroundView = Extract<SharedQuestion, { area: 'playgrounds' }>;

function Results({ result, question, initialView, onNewQuestion }: {
  result: PlaygroundResult; question: string; initialView?: PlaygroundView; onNewQuestion: () => void;
}) {
  const [filters, setFilters] = useState(initialView?.filters ?? result.filters);
  const [radius, setRadius] = useState<number>(initialView?.radius ?? playgroundRadii[0]);
  const [limit, setLimit] = useState(initialLimit);
  const map = useMapPreview<string>();
  const highlighted = map.preview ?? map.selected;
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
  const { area, location } = result;
  const inside = area?.inside;
  const matches = filterPlaygrounds(result.nearby, filters, inside ? Infinity : radius);
  const shown = matches.slice(0, limit);
  const closest = matches[0];
  const siteCount = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
  const radiusLabel = `${radius} ${radius === 1 ? 'mile' : 'miles'}`;
  const checked = date.format(new Date(`${result.checkedDate}T00:00:00Z`));
  const view = { area: 'playgrounds', filters, radius } as const;

  function toggle(filter: PlaygroundFilter) {
    setFilters(current => current.includes(filter) ? current.filter(item => item !== filter) : [...current, filter]);
    setLimit(initialLimit);
    map.close();
  }

  return <>
    <div className="answer-card playground-answer">
      <p>{inside ? `Inside the mapped area of ${location.label}`
        : `Within ${radiusLabel} of ${area ? 'the approximate center of ' : ''}${location.label}`} · Straight-line distance</p>
      {inside && <p>Distances are from the approximate neighborhood center.</p>}
      {/\bfree\b/i.test(question) && <p>These are NYC Parks listings. Fee information is unavailable in this snapshot.</p>}
      <p className="playground-count" role="status">{siteCount}{closest && <> · Closest is {closest.site.name} ({distanceLabel(closest.distance)})</>}</p>
      <fieldset className="playground-filters">
        <legend>Accessibility filters</legend>
        <div>{playgroundFilterIds.map(filter => <label key={filter}>
          <input type="checkbox" checked={filters.includes(filter)} onChange={() => toggle(filter)} />
          {playgroundFilters[filter]}
        </label>)}</div>
      </fieldset>
      {matches.length === 0 && <p>{filters.length
        ? 'No nearby records confirm every selected feature. Records with unknown features are excluded from matching filters.'
        : inside ? 'The NYC Parks snapshot has no playground records in this mapped area.'
          : 'The NYC Parks snapshot has no playground records within this radius.'}</p>}
      {!inside && matches.length === 0 && radius < playgroundRadii[1] && <button className="text-button" type="button"
        onClick={() => setRadius(playgroundRadii[1])}>Search within {playgroundRadii[1]} miles</button>}
      {!inside && radius > playgroundRadii[0] && <button className="text-button" type="button" onClick={() => {
        setRadius(playgroundRadii[0]); setLimit(initialLimit); map.close();
      }}>Back to {playgroundRadii[0]} mile</button>}
    </div>
    {boundaries ? <LocalResultsMap boundaries={boundaries} region={area?.region} center={inside ? undefined : location.point}
      radius={radius} showRadius={!inside}
      label={`Playgrounds map ${inside ? 'in' : 'near'} ${location.label}`}
      descriptionText={inside ? 'The shaded area is the mapped neighborhood. The numbered markers match the playground list.'
        : area ? 'The dashed circle is the search radius from the approximate neighborhood center. The numbered markers match the playground list.'
          : 'The numbered markers match the playground list below. The dashed circle is the search radius.'}
      markers={shown.map(({ site, distance }) => ({
        ...site,
        summary: <><p>{distanceLabel(distance)} away</p><PlaygroundAccess site={site} /></>,
        sources: playgroundSiteSources(site),
      }))} interaction={map} />
      : boundaries === null ? <p>Map data couldn’t load. <button className="text-button" type="button" onClick={() => {
        setBoundaries(undefined); setMapAttempt(attempt => attempt + 1);
      }}>Retry map</button></p> : <PendingLine text="Loading the local map…" />}
    {shown.length > 0 && <section className="playground-list" aria-label="Matching playgrounds">
      <h3>Matching playgrounds</h3>
      <ol>{shown.map(({ site, distance }, index) => <li key={site.id} className="local-map-result"
        data-active={highlighted === site.id} {...map.hoverProps(site.id)}>
        <button type="button" className="playground-name" {...map.buttonProps(site.id)}>
          <span aria-hidden="true">{index + 1}</span>{site.name}
        </button>
        <p>{[site.location, site.borough, distanceLabel(distance)].filter(Boolean).join(' · ')}</p>
        <PlaygroundAccess site={site} />
        <div className="playground-links">{playgroundSiteSources(site).map(source =>
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
            {source.label}<ArrowUpRight size={13} aria-hidden="true" />
          </a>)}</div>
      </li>)}</ol>
      {shown.length < matches.length && <button className="text-button" type="button"
        onClick={() => setLimit(count => count + initialLimit)}>Show more playgrounds</button>}
    </section>}
    <div className="playground-sources">
      <p>NYC Parks snapshot <time dateTime={result.checkedDate}>{checked}</time>. NYC Open Data provides a second source for site records. Check NYC Parks for current conditions and accessibility details.</p>
      <div className="playground-links">{playgroundSources.map(source =>
        <a href={source.url} key={source.url} target="_blank" rel="noreferrer">{source.label}<ArrowUpRight size={13} aria-hidden="true" /></a>)}
        {area && <a href={neighborhoodGeographyProvenance} target="_blank" rel="noreferrer">City neighborhood boundaries<ArrowUpRight size={13} aria-hidden="true" /></a>}
      </div>
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { ...view, question, place: area ? undefined : location },
      withoutAddress: { ...view, edit: true, question: `Find playgrounds near [NYC address]${filters.length
        ? ` with ${filters.map(filter => playgroundFilters[filter].toLowerCase()).join(' and ')}` : ''}.` },
    }} />
  </>;
}

export function PlaygroundReply({ question, editedQuestion, outcome, initialView, onEdit, onNewQuestion, onRetry }: {
  question: string; editedQuestion: string; outcome: Outcome; initialView?: PlaygroundView;
  onEdit: () => void; onNewQuestion: () => void; onRetry: () => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const element = heading.current;
    element?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!element) return;
      const rect = element.getBoundingClientRect();
      if (rect.top < 8 || rect.bottom + 94 > (window.visualViewport?.height ?? window.innerHeight)) {
        element.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section className="conversation-reply playground-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ToyBrick size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Playgrounds near you</h2>
    </div>
    {editedQuestion.trim() !== question && <p className="reply-question">Reply to “{question}”</p>}
    {outcome.kind === 'loading' && <PendingLine text="Checking the NYC Parks snapshot on this device…" />}
    {outcome.kind === 'playgrounds' && <Results result={outcome} question={question} initialView={initialView} onNewQuestion={onNewQuestion} />}
    {outcome.kind !== 'playgrounds' && outcome.kind !== 'loading' && <div className="answer-card">
      <p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
      {outcome.kind === 'error' ? <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
        : <button type="button" className="text-button" onClick={onEdit}>Edit question</button>}
      <p><a href={parksPlaygroundDirectory} target="_blank" rel="noreferrer">Open the NYC Parks playground directory</a>
        {' · '}<a href={parksOpenDataDirectory} target="_blank" rel="noreferrer">NYC Open Data · Parks sites</a></p>
    </div>}
    {outcome.kind !== 'loading' && outcome.kind !== 'playgrounds' && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
