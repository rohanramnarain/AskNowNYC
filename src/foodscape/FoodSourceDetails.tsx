import { ArrowUpRight } from 'lucide-react';
import { foodCopy, foodFormats, foodTime, spanishServiceNames } from './copy';
import { foodHelpUrl, foodRadiusMiles, foodSources, foodServiceNames } from './data';
import { snapGuides } from './snap';
import type { FoodSourceRecord } from './source-record';

export function FoodSourceDetails({ record, recipient = false, currentVersion }: {
  record: FoodSourceRecord; recipient?: boolean; currentVersion?: string;
}) {
  const { language, services, days, minute, version, sourceDate, checkedDate, scope } = record;
  const spanish = language === 'es';
  const copy = foodCopy(language);
  const formats = foodFormats[language];
  const names = spanish ? spanishServiceNames : foodServiceNames;
  const date = (value: string) => formats.date.format(new Date(`${value}T00:00:00Z`));
  const schedule = days ? copy.schedule(formats.days.format(days.map(day => copy.days[day])),
    minute === undefined ? '' : foodTime(minute, language)) : copy.weekly;
  const heading = recipient
    ? (spanish ? 'Fuentes y filtros del enlace original' : 'Original sources and filters')
    : (spanish ? 'Fuentes y filtros incluidos en el enlace' : 'Sources and filters included in the link');
  return <details className="food-source-record" data-recipient={recipient} lang={language} open={!recipient || undefined}>
    <summary>{heading}</summary>
    <p>{services.map(service => names[service]).join(' / ')} · {schedule} · {scope === 'nearby'
      ? (spanish ? `Radio de ${foodRadiusMiles} milla` : `${foodRadiusMiles}-mile radius`)
      : (spanish ? 'Distrito comunitario' : 'Community district')}</p>
    <p>{copy.provenance(date(checkedDate), date(sourceDate))}{' '}
      {spanish ? 'Versión' : 'Snapshot'} <code>{version}</code>.
    </p>
    {recipient && <p>{spanish ? 'La búsqueda usa la versión disponible en el sitio.' : 'The lookup uses the snapshot currently on the site.'}
      {currentVersion && currentVersion !== version && <> {spanish ? 'Versión actual' : 'Current snapshot'} <code>{currentVersion}</code>.</>}
    </p>}
    <ul>
      <li><a href={foodHelpUrl} target="_blank" rel="noreferrer">Food Help NYC<ArrowUpRight size={13} aria-hidden="true" /></a></li>
      <li><a href={foodSources[1].url} target="_blank" rel="noreferrer">{copy.mapSource}<ArrowUpRight size={13} aria-hidden="true" /></a></li>
      {record.snap && <li><a href={`${snapGuides[language]}#how-to-apply`} target="_blank" rel="noreferrer">
        {copy.snapApply} · ACCESS NYC<ArrowUpRight size={13} aria-hidden="true" />
      </a></li>}
    </ul>
  </details>;
}
