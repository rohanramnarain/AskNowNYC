import { ChartNoAxesCombined, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PendingLine } from '../ai/SearchControls';
import { boundaryLabelPoint } from '../boundaries/boundary-map-layout';
import { LocalResultsMap } from '../boundaries/LocalResultsMap';
import { useLocalMapSnapshot } from '../boundaries/useLocalMapSnapshot';
import { useMapPreview } from '../boundaries/useMapPreview';
import { ReplyActions } from '../ReplyActions';
import { censusBroadband, equityBroadband, pumaBoundaries } from './broadband-query';
import { rateLabel, type NeighborhoodDataResult } from './data';
import { internetPrivacyRequest, internetPrivacySources } from './internet-privacy';
import { atlasDataTool, atlasFindings, atlasMethodology, workforceUrl } from './query';
import { schoolBorough, schoolFundingQuestion, schoolFundingReport, schoolFundingWorkbook, schoolFundingYear, schoolPointSource,
  schoolProfile, type SchoolFundingResult } from './school-funding';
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
const schoolSources = [{ label: 'NYC Public Schools · Fair Student Funding report', url: schoolFundingReport },
  { label: 'Download the 2024–25 funding workbook', url: schoolFundingWorkbook }];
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
  const pair = selected.length === 2 ? selected : undefined;
  const higher = pair && (pair[0].rate > pair[1].rate ? pair[0] : pair[1]);
  const gap = pair && Math.abs(pair[0].rate - pair[1].rate);
  return <>
    <div className="answer-card neighborhood-data-answer">
      <p role="status">{first && selected.length === 1
        ? <><strong>{rateLabel(first.rate)} in {area}</strong> and <strong>{rateLabel(city.rate)} citywide</strong> in {result.year}. {citywideDifference(first.difference!)}.</>
        : pair ? <><strong>{rateLabel(pair[0].rate)} in {area}</strong> and <strong>{rateLabel(pair[1].rate)} in {pair[1].area === 'Bronx' ? 'the Bronx' : pair[1].area}</strong> in {result.year}. NYC overall was {rateLabel(city.rate)}.</>
        : <>The <strong>NYC poverty rate was {rateLabel(city.rate)}</strong> in {result.year}.</>}</p>
      {higher && <p>{gap ? `${higher.area === 'Bronx' ? 'The Bronx' : higher.area} was higher by ${gap.toFixed(1)} percentage points.`
        : 'Both boroughs had the same published rate.'}</p>}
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

function InternetPrivacyAnswer() {
  const [feedback, setFeedback] = useState('');
  async function copyRequest() {
    try {
      await navigator.clipboard.writeText(internetPrivacyRequest);
      setFeedback('Request copied.');
    } catch {
      setFeedback('Select the request above to copy it manually.');
    }
  }

  return <>
    <div className="answer-card neighborhood-data-answer internet-privacy">
      <p role="status"><strong>I couldn’t verify which privacy policy covers your building’s home internet.</strong></p>
      <p>Ask your building manager or email HPD’s Broadband team at <a href="mailto:GetConnected@hpd.nyc.gov">GetConnected@hpd.nyc.gov</a>.</p>
      <p>The New York Public Library operates Neighborhood Internet. You can also call AskNYPL at <a href="tel:+19172756975">917-275-6975</a> and ask for the program team.</p>
      <div className="privacy-request">
        <h3>What to ask</h3>
        <blockquote>{internetPrivacyRequest}</blockquote>
        <button type="button" className="new-question-button" onClick={copyRequest}><Copy size={16} aria-hidden="true" />Copy request</button>
        <span role="status">{feedback}</span>
      </div>
    </div>
    <SourceLinks sources={internetPrivacySources} />
  </>;
}

type SchoolRecord = Extract<SchoolFundingResult, { kind: 'school-funding' }>['school'];
type SchoolMapResult = Extract<SchoolFundingResult, { kind: 'school-funding' | 'school-funding-nearby' }>;

function SchoolChoices({ schools, choose }: { schools: SchoolRecord[]; choose: (question: string) => void }) {
  return <ul className="school-funding-choices" aria-label="Schools">
    {schools.map(school => <li key={school.dbn}>
      <button type="button" className="text-button" onClick={() => choose(schoolFundingQuestion(school))}>{school.name}</button>
      <span>{schoolBorough(school)} · {school.dbn}</span>
    </li>)}
  </ul>;
}

function SchoolFundingMap({ result }: { result: SchoolMapResult }) {
  const { boundaries, retry } = useLocalMapSnapshot();
  const interaction = useMapPreview<string>();
  const nearby = result.kind === 'school-funding-nearby';
  const center = nearby ? result.location.point : result.school.point;
  if (!center) return null;
  if (boundaries === null) return <p className="inline-note">The school map couldn’t load. <button type="button" className="text-button" onClick={retry}>Retry map</button></p>;
  if (!boundaries) return <PendingLine text="Loading school map…" />;
  const sites = new Map<string, SchoolRecord[]>();
  for (const school of nearby ? result.matches.map(match => match.school) : [result.school]) {
    const key = school.building ?? school.dbn;
    sites.set(key, [...(sites.get(key) ?? []), school]);
  }
  const markers = [...sites].flatMap(([id, schools]) => {
    const [school] = schools;
    if (!school.point) return [];
    return [{
      id, point: school.point,
      name: schools.length === 1 ? school.name : `${schools.length} schools at building ${id}`,
      summary: <ul className="school-funding-pin-list">{schools.map(entry => <li key={entry.dbn}>
        {schools.length > 1 && `${entry.name} · `}{entry.dbn} · {entry.allocationCents === null
          ? 'Allocation unavailable' : dollars.format(entry.allocationCents / 100)}
      </li>)}</ul>,
      sources: schools.map(entry => ({ label: `School profile · ${entry.dbn}`, url: schoolProfile(entry) })),
    }];
  });
  return <LocalResultsMap boundaries={boundaries} center={center} radius={nearby ? result.radius : 0.3}
    markers={markers} interaction={interaction} showCenterPin={nearby} streetBackdrop={false}
    label={nearby ? 'Map of nearby NYC public schools' : `School location for ${result.school.name}`}
    descriptionText="School points show the published locations." markerCountLabel={`${markers.length} school ${markers.length === 1 ? 'site' : 'sites'}`} />;
}

function SchoolFundingAnswer({ result, choose, edit }: {
  result: SchoolFundingResult; choose: (question: string) => void; edit: () => void;
}) {
  if (result.kind === 'school-funding-unavailable') return <>
    <div className="answer-card"><p role="status">{result.message}</p>
      <button type="button" className="text-button" onClick={edit}>Edit question</button></div>
    <SourceLinks sources={schoolSources} />
  </>;
  if (result.kind === 'school-funding-choices') return <>
    <div className="answer-card"><p role="status">Which school should I check?</p></div>
    <SchoolChoices schools={result.schools} choose={choose} />
  </>;
  if (result.kind === 'school-funding-nearby') return <>
    <div className="answer-card"><p role="status">Choose a school to see its {schoolFundingYear} funding.</p></div>
    <SchoolChoices schools={result.matches.map(match => match.school)} choose={choose} />
    <SchoolFundingMap result={result} />
    <SourceLinks sources={[{ label: 'NYC Open Data · School Point Locations', url: schoolPointSource }]} />
  </>;
  const { school } = result;
  return <>
    <div className="answer-card neighborhood-data-answer">
      <p role="status"><strong>{school.name}</strong> {school.allocationCents === null
        ? <>has no published Fair Student Funding amount for {schoolFundingYear} in this workbook.</>
        : <>was allocated <strong>{dollars.format(school.allocationCents / 100)}</strong> in Fair Student Funding for <strong>{schoolFundingYear}</strong>.</>}</p>
      <p>{schoolBorough(school)} · {school.dbn}{school.allocationCents !== null && ' · Includes foundation and collective bargaining costs.'}</p>
    </div>
    <SourceLinks sources={[...schoolSources, { label: 'NYC Public Schools · School profile', url: schoolProfile(school) },
      ...(school.point ? [{ label: 'NYC Open Data · School Point Locations', url: schoolPointSource }] : [])]} />
    <SchoolFundingMap result={result} />
  </>;
}

export function NeighborhoodDataReply({ outcome, onNewQuestion, onRetry, onEdit, onChooseSchool }: {
  outcome: Outcome;
  onNewQuestion: () => void;
  onRetry: () => void;
  onEdit: () => void;
  onChooseSchool: (question: string) => void;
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
  const schoolFunding = outcome.kind === 'school-funding' || outcome.kind === 'school-funding-nearby'
    || outcome.kind === 'school-funding-choices' || outcome.kind === 'school-funding-unavailable' ? outcome : undefined;

  return <section className="conversation-reply neighborhood-data-reply" aria-labelledby={titleId}>
    <div className="reply-head">
      <span className="reply-avatar" aria-hidden="true">{outcome.kind === 'internet-privacy' ? <ShieldCheck size={19} /> : <ChartNoAxesCombined size={19} />}</span>
      <h2 id={titleId} ref={heading} tabIndex={-1}>{outcome.kind === 'workforce' ? 'Job training through Workforce1'
        : outcome.kind === 'internet-privacy' ? 'Neighborhood Internet privacy'
        : outcome.kind === 'broadband' || outcome.kind === 'broadband-unavailable' ? 'Broadband access'
        : outcome.kind === 'placements' || outcome.kind === 'placements-unavailable' ? 'Workforce job placements'
        : schoolFunding ? 'Public school funding' : 'Neighborhood data'}</h2>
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
    {outcome.kind === 'internet-privacy' && <InternetPrivacyAnswer />}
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
    {schoolFunding && <SchoolFundingAnswer result={schoolFunding} choose={onChooseSchool} edit={onEdit} />}
    <ReplyActions onNewQuestion={onNewQuestion} share={'replay' in outcome
      ? { replay: { area: 'neighborhood-data', question: outcome.replay } } : undefined} />
  </section>;
}
