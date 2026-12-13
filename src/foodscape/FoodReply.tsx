import { ArrowUpRight, Utensils } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useMapPreview } from '../boundaries/useMapPreview';
import { communityDistrictLabel } from '../locations/community-districts';
import { ReplyActions } from '../ReplyActions';
import { foodHelpUrl, foodRadiusMiles, foodServiceNames, foodSources, type FoodMatch, type FoodResult } from './data';
import { foodDays, type FoodRequest } from './query';
import type { FoodRun } from './useFoodLookup';
import './foodscape.css';

const dayFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dayList = new Intl.ListFormat('en-US', { type: 'disjunction' });
const weekList = new Intl.ListFormat('en-US');
const dayLabel = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));
const ordinals = ['', '1st', '2nd', '3rd', '4th', '5th'];

function time(minute: number) {
  const hours = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${hours % 12 || 12}${rest === 0 ? '' : `:${String(rest).padStart(2, '0')}`} ${hours < 12 ? 'AM' : 'PM'}`;
}

function dailyHours(schedule: FoodMatch['matching'][number]['schedule'], day: number, at?: number) {
  const published = schedule.days[day];
  if (published === null) return 'Hours unavailable';
  const windows = at === undefined ? published : published?.filter(([a, b]) => a <= at && at < b);
  if (!windows?.length) return;
  const weeks = schedule.weeks?.[day];
  return windows.map(([a, b]) => `${time(a)}–${time(b)}`).join(', ')
    + (weeks?.length ? ` · ${weekList.format(weeks.map(week => ordinals[week]))} of each month` : '');
}

function Schedule({ match, request }: { match: FoodMatch; request: FoodRequest }) {
  const at = request.minute;
  const days = request.days ?? foodDays.map((_, i) => i);
  return <ul className="food-schedules">
    {match.matching.map(({kind, schedule}) => <li key={kind}>
      <strong>{foodServiceNames[kind]}</strong>
      <ul>
        {days.flatMap(day => {
          const hours = dailyHours(schedule, day, at);
          return hours ? <li key={day}>{foodDays[day]} · {hours}</li> : [];
        })}
      </ul>
      {schedule.confirm && <p>Published schedule has conditions or exceptions. Confirm which dates apply.</p>}
    </li>)}
    {match.unknown.map(({kind}) => <li key={kind}><strong>{foodServiceNames[kind]}</strong><p>Hours unavailable for this request. Check with the site.</p></li>)}
  </ul>;
}

function Phone({ phone }: { phone?: string }) {
  if (!phone) return <span>Phone unavailable</span>;
  return <a href={`tel:+1${phone}`}>{`(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`}</a>;
}

function Results({ result, question, asOf, onNewQuestion }: { result: FoodResult; question: string; asOf: number; onNewQuestion: () => void }) {
  const map = useMapPreview<number>();
  const highlighted = map.preview ?? map.selected;
  const { request, directory, region, matches, unknown, shown } = result;
  const label = request.area.kind === 'address' ? request.area.location.label : communityDistrictLabel(request.area.id) ?? region?.name ?? 'the requested district';
  const scope = request.area.kind === 'address' ? `Within ${foodRadiusMiles} mile of ${label} · straight-line distance` : `Within ${label}`;
  const schedule = request.days ? `Published schedule for ${dayList.format(request.days.map(day => foodDays[day]))}${request.minute === undefined ? '' : ` at ${time(request.minute)}`}` : 'Published weekly schedules';
  const lead = matches[0];
  const matchSummary = matches.length ? `${matches.length} ${matches.length === 1 ? 'site matches' : 'sites match'} the published schedule`
    : 'No matching hours in this snapshot';
  const savedDay = request.days?.map(day => foodDays[day]).join(' and ');
  const sharedServices = request.services.map(kind => kind === 'pantry' ? 'food pantries' : 'community kitchens').join(' and ');
  const fallbackQuestion = `Find ${sharedServices} near [NYC address]${savedDay ? ` on ${savedDay}` : ''}${request.minute === undefined
    ? '' : ` at ${time(request.minute)}`}.`;
  const stale = Date.now() - Date.parse(directory.checkedDate) > 30 * 24 * 60 * 60 * 1000;
  return <>
    <div className="answer-card food-answer">
      <p className="food-eyebrow">{scope}</p>
      <p className="food-result-title" role="status">{matchSummary}</p>
      <p>{schedule}</p>
      {lead && request.area.kind === 'address' && <div className="food-lead">
        <p><strong>Closest match · {lead.site.name}</strong></p>
        <Schedule match={lead} request={request} />
      </div>}
      {unknown.length > 0 && <p>{unknown.length} additional {unknown.length === 1 ? 'site has' : 'sites have'} hours that couldn’t be verified for this request.</p>}
      <p>{stale ? 'This snapshot was checked more than 30 days ago. ' : ''}{request.dateSensitive ? 'Holiday and one-off changes may differ from this weekly schedule. ' : ''}Confirm hours before going. <a href={foodHelpUrl} target="_blank" rel="noreferrer">Check Food Help NYC<ArrowUpRight size={14} aria-hidden="true" /></a></p>
    </div>
    {shown.length > 0 && <>
      <LocalResultsMap boundaries={result.boundaries} region={region}
        center={request.area.kind === 'address' ? request.area.location.point : undefined} radius={foodRadiusMiles}
        label={`Food help map for ${label}`} descriptionText="The numbered sites match the location list below the map."
        markers={shown.map(item => ({
          ...item.site,
          unknown: !item.matching.length,
          summary: <>
            {item.distance !== undefined && <p>{item.distance.toFixed(2)} mi away</p>}
            {request.days || !item.matching.length ? <Schedule match={item} request={request} />
              : <p>See the site’s published weekly hours in the list.</p>}
          </>,
          sources: [foodSources[0], { label: 'NYC HRA directory data', url: foodSources[1].url }],
        }))} interaction={map} />
      <section aria-label="Food help locations" className="food-location-list">
        {shown.length < matches.length + unknown.length && <p>Showing {shown.length} of {matches.length + unknown.length} directory sites.</p>}
        <ol>{shown.map((item, index) => <li key={item.site.id} className="local-map-result"
          data-active={highlighted === item.site.id} {...map.hoverProps(item.site.id)}>
          <div>
            <button type="button" className="food-location-name" {...map.buttonProps(item.site.id)}>
              <span aria-hidden="true">{index + 1}</span><strong>{item.site.name}</strong>
            </button>
            <p>{item.site.address}{new RegExp(`\\b${item.site.zip}\\b`).test(item.site.address) ? '' : `, ${item.site.borough} ${item.site.zip}`}
              {item.distance !== undefined && ` · ${item.distance.toFixed(2)} mi`}</p>
            <p className="food-contact"><Phone phone={item.site.phone} /> <a href={foodSources[1].url} target="_blank" rel="noreferrer">HRA listing source<ArrowUpRight size={13} aria-hidden="true" /></a></p>
            <Schedule match={item} request={request} />
          </div>
        </li>)}</ol>
      </section>
    </>}
    <div className="food-sources">
      <p>Directory checked {dayLabel(directory.checkedDate)} · HRA layer last edited {dayLabel(directory.sourceDate)}.</p>
      <ul aria-label="Food help sources">{foodSources.map(({label, url}) =>
        <li key={url}><a href={url} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={13} aria-hidden="true" /></a></li>)}</ul>
    </div>
    <ReplyActions onNewQuestion={onNewQuestion} share={{
      replay: { area: 'foodscape', question, place: request.area.kind === 'address' ? request.area.location : undefined,
        district: request.area.kind === 'district' ? request.area.id : undefined, asOf: request.dateSensitive ? asOf : undefined },
      withoutAddress: request.area.kind === 'address' ? { area: 'foodscape', edit: true, question: fallbackQuestion } : undefined,
    }} />
  </>;
}

export function FoodReply({ run, question, onEdit, onNewQuestion, onRetry }: {
  run: FoodRun; question: string; onEdit: () => void; onNewQuestion: () => void; onRetry: () => void;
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
        element.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [run.id]);
  return <section className="conversation-reply food-reply" aria-labelledby={headingId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Utensils size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>Food help near you</h2>
    </div>
    {question.trim() !== run.question && <p className="reply-question">Reply to “{run.question}”</p>}
    {run.state === 'loading' && <PendingLine text="Checking the food directory on this device…" />}
    {run.state === 'detail' && <div className="answer-card">
      <p role="status">{run.message}</p><button type="button" className="text-button" onClick={onEdit}>Edit question</button>
      <p><a href={foodHelpUrl} target="_blank" rel="noreferrer">Open Food Help NYC</a></p>
    </div>}
    {run.state === 'error' && <div className="answer-card">
      <p role="alert">The food directory couldn’t load.</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
      <p><a href={foodHelpUrl} target="_blank" rel="noreferrer">Open Food Help NYC</a></p>
    </div>}
    {run.state === 'ready' && <Results result={run.result} question={run.question} asOf={run.asOf} onNewQuestion={onNewQuestion} />}
    {run.state !== 'loading' && run.state !== 'ready' && <ReplyActions onNewQuestion={onNewQuestion} />}
  </section>;
}
