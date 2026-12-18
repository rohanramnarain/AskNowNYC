import { ChartNoAxesCombined, ExternalLink } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { boundaryLabelPoint } from '../boundaries/boundary-map-layout';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { censusBroadband, equityBroadband, pumaBoundaries } from './broadband-query';
import { rateLabel, type NeighborhoodDataResult } from './data';
import { atlasDataTool, atlasFindings, atlasMethodology, workforceUrl } from './query';
import { placementDefinitions, placementSource } from './workforce-placements';
import './neighborhood-data.css';

type Rates = Extract<NeighborhoodDataResult, { kind: 'rates' }>;
type Outcome = NeighborhoodDataResult | { kind: 'loading' }
  | { kind: 'clarify'; missing: 'family'; prompt: string }
  | { kind: 'error' | 'unsupported'; message: string };
const findings = { label: 'NYC Poverty Atlas findings', url: atlasFindings };
const broadbandSources = [{ label: 'EquityNYC broadband', url: equityBroadband },
  { label: 'U.S. Census Bureau · 2024 ACS data', url: censusBroadband }];
const placementSources = [{ label: 'Workforce Data Portal · Industry placements', url: placementSource },
  { label: 'Common Metrics definitions', url: placementDefinitions }];
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function citywideDifference(difference: number) {
  return difference === 0 ? 'Same as NYC overall' : `${Math.abs(difference).toFixed(1)} percentage points ${difference > 0 ? 'above' : 'below'} NYC overall`;
}

function RatesMap({ result }: { result: Rates }) {
  const { boundaries, retry } = useLocalMapSnapshot();
  const interaction = useMapPreview<string>();
  if (boundaries === null) return <p className="inline-note">The borough map couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading borough map…" />;
  const regions = boundaries.layers.find(layer => layer.id === 'borough')?.regions ?? [];
  const markers = result.rows.flatMap(row => {
    const region = regions.find(region => region.name.replace(/^the /i, '') === row.area);
    const point = region && boundaryLabelPoint(region);
    return region && point ? [{ id: region.id, name: row.area, point,
      summary: <p>{rateLabel(row.rate)} in {result.year}</p>, sources: [{ label: 'Poverty Atlas data', url: result.url }],
    }] : [];
  });
  return <LocalResultsMap boundaries={boundaries} radius={0} markers={markers} interaction={interaction}
    viewPoints={regions.flatMap(region => region.polygons.flatMap(polygon => polygon[0]))}
    label={`NYC borough poverty rates in ${result.year}`} descriptionText="Select a borough marker to see its published poverty rate."
    markerCountLabel={`${markers.length} borough ${markers.length === 1 ? 'estimate' : 'estimates'}`} streetBackdrop={false} />;
}

function RatesAnswer({ result }: { result: Rates }) {
  const [city, ...selected] = result.rows;
  const first = selected[0];
  const area = first?.area === 'Bronx' ? 'the Bronx' : first?.area;
  return <>
    <div className="answer-card neighborhood-data-answer">
      <p role="status">{first && selected.length === 1
        ? <><strong>{rateLabel(first.rate)} in {area}</strong> and <strong>{rateLabel(city.rate)} citywide</strong> in {result.year}. {citywideDifference(first.difference!)}.</>
        : <>The <strong>NYC poverty rate was {rateLabel(city.rate)}</strong> in {result.year}.</>}</p>
      <p>NYC Government Poverty Measure for people of all ages living in NYC households.</p>
    </div>
    <SourceLinks sources={selected.length > 0 ? [
      { label: 'Poverty Atlas data', url: result.url }, { label: 'Citywide data', url: result.cityUrl },
    ] : [{ label: 'Poverty Atlas data', url: result.url }]} />
    {selected.length > 0 && <>
      <table className="neighborhood-data-table">
        <caption>{result.year} poverty rates</caption>
        <thead><tr><th scope="col">Area</th><th scope="col">Poverty rate</th></tr></thead>
        <tbody>{result.rows.map(row => <tr key={row.area}><th scope="row">{row.area}</th><td>{rateLabel(row.rate)}</td></tr>)}</tbody>
      </table>
      <RatesMap result={result} />
    </>}
  </>;
}

type Broadband = Extract<NeighborhoodDataResult, { kind: 'broadband' }>;

function BroadbandMap({ area, year }: { area: NonNullable<Broadband['area']>; year: number }) {
  const { boundaries, retry } = useLocalMapSnapshot();
  const interaction = useMapPreview<string>();
  if (boundaries === null) return <p className="inline-note">The survey map couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading broadband map…" />;
  const { region, rate } = area;
  const point = boundaryLabelPoint(region);
  return <LocalResultsMap boundaries={boundaries} radius={0} region={region} interaction={interaction}
    markers={point ? [{ id: region.id, name: region.name, point,
      summary: <p>{rateLabel(rate)} of households in {year}</p>, sources: broadbandSources,
    }] : []} label={`Broadband access in ${region.name}`}
    descriptionText="The shaded area is the Census survey area for this estimate." markerCountLabel="Census survey area"
    streetBackdrop={false} />;
}

function BroadbandAnswer({ result }: { result: Broadband }) {
  const { area, citywide, year } = result;
  return <>
    <div className="answer-card neighborhood-data-answer">
      <p role="status">{area
        ? <><strong>{rateLabel(area.rate)} in {area.region.name}</strong> vs. <strong>{rateLabel(citywide)} citywide</strong> in {year}. {citywideDifference(area.difference)}.</>
        : <><strong>{rateLabel(citywide)} of NYC households</strong> had broadband access in {year}.</>}</p>
      <p>Estimated share of households with wired broadband or a cellular data plan.{area && ' The local figure covers the full Census survey area.'}</p>
    </div>
    <SourceLinks sources={area ? [...broadbandSources, { label: 'NYC Planning · Survey boundaries', url: pumaBoundaries }] : broadbandSources} />
    {area && <BroadbandMap area={area} year={year} />}
  </>;
}

function PlacementsAnswer({ result }: { result: Extract<NeighborhoodDataResult, { kind: 'placements' }> }) {
  const [first] = result.rows;
  const singleIndustry = result.rows.length === 1;
  return <>
    <div className="answer-card neighborhood-data-answer">
      <p role="status">{singleIndustry
        ? <>Of {first.industry} job placements, <strong>{rateLabel(first.fullTime)} were full time</strong> and <strong>{rateLabel(first.partTime)} were part time</strong>.</>
        : <>Full-time and part-time shares for <strong>{result.rows.length} industries</strong>.</>}</p>
      <p>Placements through participating programs for clients age {result.minimumAge} and older, {result.from} through {result.through}.</p>
      <p>The study defines full time as {result.fullTimeMinimumHours} or more hours per week.</p>
    </div>
    <SourceLinks sources={placementSources} />
    {!singleIndustry && <table className="neighborhood-data-table placement-table">
      <caption>Job placement shares within each industry</caption>
      <thead><tr><th scope="col">Industry</th><th scope="col">Full time</th><th scope="col">Part time</th></tr></thead>
      <tbody>{result.rows.map(row => <tr key={row.naics}>
        <th scope="row">{row.industry}</th><td>{rateLabel(row.fullTime)}</td><td>{rateLabel(row.partTime)}</td>
      </tr>)}</tbody>
    </table>}
  </>;
}

function SourceLinks({ sources }: { sources: readonly { label: string; url: string }[] }) {
  return <ul className="neighborhood-data-sources" aria-label="Sources">{sources.map(source =>
    <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label}<ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul>;
}

export function NeighborhoodDataReply({ outcome, onNewQuestion, onRetry, onEdit }: {
  outcome: Outcome;
  onNewQuestion: () => void;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const title = heading.current;
    title?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (!title) return;
      const rect = title.getBoundingClientRect();
      if (rect.top < 8 || rect.bottom + 96 > (window.visualViewport?.height ?? window.innerHeight)) {
        title.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return <section className="conversation-reply neighborhood-data-reply" aria-labelledby={titleId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true"><ChartNoAxesCombined size={19} /></span>
      <h2 id={titleId} ref={heading} tabIndex={-1}>{outcome.kind === 'workforce' ? 'Job training through Workforce1'
        : outcome.kind === 'broadband' || outcome.kind === 'broadband-unavailable' ? 'Broadband access'
        : outcome.kind === 'placements' || outcome.kind === 'placements-unavailable' ? 'Workforce job placements' : 'Neighborhood data'}</h2>
    </div>
    {outcome.kind === 'loading' && <PendingLine text="Checking the local data…" />}
    {outcome.kind === 'error' && <div className="answer-card">
      <p role="alert">{outcome.message}</p>
      <button type="button" className="text-button" onClick={onRetry}>Retry lookup</button>
    </div>}
    {(outcome.kind === 'unsupported' || outcome.kind === 'unavailable' || outcome.kind === 'clarify') && <>
      <div className="answer-card">
        <p role="status">{outcome.kind === 'clarify' ? outcome.prompt : outcome.message}</p>
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
      </div>
      <SourceLinks sources={[{ label: 'Explore Poverty Atlas', url: atlasDataTool }, { label: 'Poverty Atlas methodology', url: atlasMethodology },
        ...(outcome.kind === 'unsupported' ? [{ label: 'Jobs NYC Workforce1', url: workforceUrl }] : [])]} />
    </>}
    {outcome.kind === 'workforce' && <>
      <div className="answer-card neighborhood-data-answer">
        <p role="status"><strong>NYC Workforce1 offers free job search and training services.</strong></p>
        <p>Jobs NYC explains how to enroll, get career help, and find available training.</p>
      </div>
      <SourceLinks sources={[{ label: 'Explore Workforce1 on Jobs NYC', url: workforceUrl }]} />
    </>}
    {outcome.kind === 'threshold' && <>
      <div className="answer-card neighborhood-data-answer">
        <p role="status"><strong>{dollars.format(outcome.dollars)}</strong> was NYC’s {outcome.year} poverty threshold for two adults and two children.</p>
        <p>The threshold is a statistical measure. Benefit programs use their own eligibility rules.</p>
      </div>
      <SourceLinks sources={[{ label: 'Poverty Atlas methodology', url: atlasMethodology }, findings]} />
    </>}
    {outcome.kind === 'rates' && <RatesAnswer result={outcome} />}
    {outcome.kind === 'broadband' && <BroadbandAnswer result={outcome} />}
    {outcome.kind === 'broadband-unavailable' && <>
      <div className="answer-card">
        <p role="status">{outcome.message}</p>
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
      </div>
      <SourceLinks sources={broadbandSources} />
    </>}
    {outcome.kind === 'placements' && <PlacementsAnswer result={outcome} />}
    {outcome.kind === 'placements-unavailable' && <>
      <div className="answer-card">
        <p role="status">{outcome.message}</p>
        <button type="button" className="text-button" onClick={onEdit}>Edit question</button>
      </div>
      <SourceLinks sources={placementSources} />
    </>}
    <ReplyActions onNewQuestion={onNewQuestion} share={'replay' in outcome
      ? { replay: { area: 'neighborhood-data', question: outcome.replay } } : undefined} />
  </section>;
}
