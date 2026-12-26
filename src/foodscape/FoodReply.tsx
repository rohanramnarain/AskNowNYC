import { ArrowUpRight, TrainFront, Utensils } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useMapPreview } from '../boundaries/useMapPreview';
import { communityDistrictLabel } from '../locations/community-districts';
import { ReplyActions } from '../ReplyActions';
import { foodHelpUrl, foodRadiusMiles, foodServiceNames, foodSources, type FoodDirectory, type FoodMatch, type FoodResult } from './data';
import { foodCopy, foodFormats, foodTime, spanishServiceNames } from './copy';
import { FoodSourceDetails } from './FoodSourceDetails';
import { FoodTransit } from './FoodTransit';
import type { FoodRequest } from './query';
import { snapGuides, snapQuestionEnding, type FoodLanguage } from './snap';
import type { FoodSourceRecord } from './source-record';
import type { FoodRun } from './useFoodLookup';
import './foodscape.css';

const alternatePantryDirectory = 'https://www.nyc.gov/assets/hra/downloads/pdf/services/efap/CFC_ACTIVE.pdf';

function dailyHours(schedule: FoodMatch['matching'][number]['schedule'], day: number, language: FoodLanguage, at?: number) {
  const copy = foodCopy(language);
  const published = schedule.days[day];
  if (published === null) return copy.hoursUnknown;
  const windows = at === undefined ? published : published?.filter(([a, b]) => a <= at && at < b);
  if (!windows?.length) return;
  const weeks = schedule.weeks?.[day];
  return windows.map(([a, b]) => `${foodTime(a, language)}–${foodTime(b, language)}`).join(', ')
    + (weeks?.length ? ` · ${foodFormats[language].weeks.format(weeks.map(week => copy.ordinals[week]))} ${copy.eachMonth}` : '');
}

function Schedule({ match, request, language }: { match: FoodMatch; request: FoodRequest; language: FoodLanguage }) {
  const copy = foodCopy(language);
  const services = language === 'es' ? spanishServiceNames : foodServiceNames;
  const days = request.days ?? copy.days.map((_, i) => i);
  return <ul className="food-schedules">
    {match.matching.map(({ kind, schedule }) => <li key={kind}>
      <strong>{services[kind]}</strong>
      <ul>
        {days.flatMap(day => {
          const hours = dailyHours(schedule, day, language, request.minute);
          return hours ? <li key={day}>{copy.days[day]} · {hours}</li> : [];
        })}
      </ul>
      {schedule.confirm && <p>{copy.conditions}</p>}
    </li>)}
    {match.unknown.map(({ kind }) => <li key={kind}><strong>{services[kind]}</strong><p>{copy.hoursUnknownForRequest}</p></li>)}
  </ul>;
}

function Phone({ phone, fallback }: { phone?: string; fallback: string }) {
  if (!phone) return <span>{fallback}</span>;
  return <a href={`tel:+1${phone}`}>{`(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`}</a>;
}

function hasPantryLocationConflict(site: FoodMatch['site']) {
  // The audited HRA directory and Community Food Connection list place this program at different addresses.
  return site.phone === '6468634239' && site.address.startsWith('490 Pacific St');
}

function SnapHandoff({ language }: { language: FoodLanguage }) {
  const heading = useId();
  const copy = foodCopy(language);
  return <section className="answer-card food-snap" aria-labelledby={heading}>
    <h3 id={heading}>{copy.handoff}</h3>
    <ul>
      <li><a href={`${snapGuides[language]}#how-to-apply`} target="_blank" rel="noreferrer">
        {copy.snapApply} · ACCESS NYC<ArrowUpRight size={14} aria-hidden="true" />
      </a></li>
      <li><a href={`${snapGuides[language]}#get-help`} target="_blank" rel="noreferrer">
        {copy.snapHelp} · ACCESS NYC<ArrowUpRight size={14} aria-hidden="true" />
      </a></li>
    </ul>
  </section>;
}

function Results({ result, question, asOf, language, snapLanguage, onNewQuestion }: {
  result: FoodResult<FoodDirectory>; question: string; asOf: number; language: FoodLanguage; snapLanguage?: FoodLanguage; onNewQuestion: () => void;
}) {
  const map = useMapPreview<number>();
  const [transitSite, setTransitSite] = useState<number>();
  const transitId = useId();
  const highlighted = map.preview ?? map.selected;
  const { request, directory, region, matches, unknown, shown } = result;
  const copy = foodCopy(language);
  const formats = foodFormats[language];
  const dayFormat = formats.date;
  const dayLabel = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));
  const label = request.area.kind === 'address' ? request.area.location.label
    : communityDistrictLabel(request.area.id) ?? region?.name ?? copy.requestedDistrict;
  const scope = request.area.kind === 'address' ? copy.scope(foodRadiusMiles, label) : copy.district(label);
  const at = request.minute === undefined ? '' : foodTime(request.minute, language);
  const days = request.days?.map(day => copy.days[day]);
  const schedule = days ? copy.schedule(formats.days.format(days), at) : copy.weekly;
  const lead = matches[0];
  const sharedServices = request.services.map(kind => kind === 'pantry' ? 'food pantries' : 'community kitchens').join(' and ');
  const fallbackQuestion = (language === 'es'
    ? `Busca despensas de alimentos${request.services.includes('kitchen') ? ' y comedores comunitarios' : ''} cerca de [NYC address]${days ? ` los ${days.join(' y ')}` : ''}${at ? ` a las ${at}` : ''}`
    : `Find ${sharedServices} near [NYC address]${days ? ` on ${days.join(' and ')}` : ''}${at ? ` at ${at}` : ''}`)
    + (snapLanguage ? snapQuestionEnding[snapLanguage] : '.');
  const showSnap = Boolean(snapLanguage) || request.services.includes('pantry');
  const sourceRecord: FoodSourceRecord = {
    version: directory.version, checkedDate: directory.checkedDate, sourceDate: directory.sourceDate,
    scope: request.area.kind === 'district' ? 'district' : 'nearby',
    services: request.services, days: request.days, minute: request.minute, language, snap: showSnap ? true : undefined,
  };
  const stale = Date.now() - Date.parse(directory.checkedDate) > 30 * 24 * 60 * 60 * 1000;
  const alternateSource = { label: copy.alternateDirectory, url: alternatePantryDirectory };
  return <>
    <div className="answer-card food-answer">
      <p className="food-eyebrow">{scope}</p>
      <p className="food-result-title" role="status">{copy.count(matches.length)}</p>
      <p>{schedule}</p>
      {lead && request.area.kind === 'address' && <div className="food-lead">
        <p><strong>{copy.closest} · {lead.site.name}</strong></p>
        <Schedule match={lead} request={request} language={language} />
      </div>}
      {unknown.length > 0 && <p>{copy.unknownCount(unknown.length)}</p>}
      <p>{stale && copy.stale + ' '}{request.dateSensitive && copy.exceptions + ' '}{copy.confirm} <a href={foodHelpUrl} target="_blank" rel="noreferrer">{copy.officialDirectory}<ArrowUpRight size={14} aria-hidden="true" /></a></p>
    </div>
    {shown.length > 0 && <>
      <LocalResultsMap boundaries={result.boundaries} region={region}
        center={request.area.kind === 'address' ? request.area.location.point : undefined} radius={foodRadiusMiles}
        label={copy.map(label)} descriptionText={copy.mapDescription}
        markers={shown.map(item => {
          const conflict = hasPantryLocationConflict(item.site);
          const sources = [foodSources[0], { label: copy.mapSource, url: foodSources[1].url }];
          if (conflict) sources.push(alternateSource);
          return {
            ...item.site,
            unknown: !item.matching.length,
            summary: <>
              {item.distance !== undefined && <p>{copy.distance(item.distance)}</p>}
              {request.days || !item.matching.length ? <Schedule match={item} request={request} language={language} />
                : <p>{copy.seeList}</p>}
              {conflict && <p>{copy.conflictingLocation}</p>}
            </>,
            sources,
          };
        })} interaction={map} />
      <section aria-label={copy.list} className="food-location-list">
        {shown.length < matches.length + unknown.length && <p>{copy.showing(shown.length, matches.length + unknown.length)}</p>}
        <ol>{shown.map((item, index) => <li key={item.site.id} className="local-map-result"
          data-active={highlighted === item.site.id} {...map.hoverProps(item.site.id)}>
          <div>
            <button type="button" className="food-location-name" {...map.buttonProps(item.site.id)}>
              <span aria-hidden="true">{index + 1}</span><strong>{item.site.name}</strong>
            </button>
            <p>{item.site.address}{new RegExp(`\\b${item.site.zip}\\b`).test(item.site.address) ? '' : `, ${item.site.borough} ${item.site.zip}`}
              {item.distance !== undefined && ` · ${item.distance.toFixed(2)} mi`}</p>
            <p className="food-contact"><Phone phone={item.site.phone} fallback={copy.phone} /> <a href={foodSources[1].url} target="_blank" rel="noreferrer">{copy.source}<ArrowUpRight size={13} aria-hidden="true" /></a></p>
            <Schedule match={item} request={request} language={language} />
            {hasPantryLocationConflict(item.site) && <p className="food-location-note">{copy.conflictingLocation}{' '}
              <a href={alternateSource.url} target="_blank" rel="noreferrer">{alternateSource.label}<ArrowUpRight size={13} aria-hidden="true" /></a>
            </p>}
            {item.matching.length > 0 && !hasPantryLocationConflict(item.site) && <>
              <button type="button" className="map-result-action" aria-expanded={transitSite === item.site.id}
                aria-label={`${copy.stationButton} · ${item.site.name}`}
                aria-controls={transitSite === item.site.id ? transitId : undefined}
                onClick={() => setTransitSite(transitSite === item.site.id ? undefined : item.site.id)}>
                <TrainFront size={16} aria-hidden="true" />{copy.stationButton}
              </button>
              {transitSite === item.site.id && <FoodTransit key={item.site.id} id={transitId} site={item.site} language={language} />}
            </>}
          </div>
        </li>)}</ol>
      </section>
    </>}
    <div className="food-sources">
      <p>{copy.provenance(dayLabel(directory.checkedDate), dayLabel(directory.sourceDate))}</p>
      <ul aria-label={copy.sources}>{foodSources.map(({label, url}) =>
        <li key={url}><a href={url} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={13} aria-hidden="true" /></a></li>)}</ul>
    </div>
    {showSnap && <SnapHandoff language={language} />}
    <ReplyActions onNewQuestion={onNewQuestion} language={language} shareDetails={<FoodSourceDetails record={sourceRecord} />} share={{
      replay: { area: 'foodscape', question, place: request.area.kind === 'address' ? request.area.location : undefined,
        district: request.area.kind === 'district' ? request.area.id : undefined, asOf: request.dateSensitive ? asOf : undefined, sourceRecord },
      withoutAddress: { area: 'foodscape', edit: true, question: fallbackQuestion, sourceRecord },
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
  const language = run.language ?? run.snapLanguage ?? 'en';
  const copy = foodCopy(language);
  return <section className="conversation-reply food-reply" aria-labelledby={headingId} lang={language}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><Utensils size={19} /></span>
      <h2 id={headingId} ref={heading} tabIndex={-1}>{copy.heading}</h2>
    </div>
    {question.trim() !== run.question && <p className="reply-question">{copy.replyTo} “{run.question}”</p>}
    {run.state === 'loading' && <PendingLine text={copy.loading} />}
    {run.state === 'detail' && <div className="answer-card">
      <p role="status">{run.message}</p><button type="button" className="text-button" onClick={onEdit}>{copy.edit}</button>
      <p><a href={foodHelpUrl} target="_blank" rel="noreferrer">{copy.openDirectory}</a></p>
    </div>}
    {run.state === 'error' && <div className="answer-card">
      <p role="alert">{copy.error}</p>
      <button type="button" className="text-button" onClick={onRetry}>{copy.retry}</button>
      <p><a href={foodHelpUrl} target="_blank" rel="noreferrer">{copy.openDirectory}</a></p>
    </div>}
    {run.state === 'ready' && <Results result={run.result} question={run.question} asOf={run.asOf} language={language} snapLanguage={run.snapLanguage} onNewQuestion={onNewQuestion} />}
    {(run.state === 'detail' || run.state === 'error') && <>
      {run.snapLanguage && <SnapHandoff language={run.snapLanguage} />}
      <ReplyActions onNewQuestion={onNewQuestion} language={language} />
    </>}
  </section>;
}
