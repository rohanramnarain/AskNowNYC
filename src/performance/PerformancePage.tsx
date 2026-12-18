import { AboutDetails } from '../AboutDetails';
import { snapshotMapTools } from '../capabilities/snapshot-map-tools';
import type { CorpusMetadata } from '../search/types';
import { SiteHeader } from '../SiteHeader';
import { found, hitRate, passageQuestion, scopeNames, type MeasuredQuestion, type Method, type PerformanceReport } from './report';

const methods = [
  { id: 'betanyc', name: 'BetaNYC keyword', detail: 'MCP search' },
  { id: 'hybrid', name: 'AskNowNYC hybrid', detail: 'Keyword + semantic' },
] as const;

function dateLabel(isoDate: string) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(isoDate + 'T00:00:00Z'));
}

function rateLabel(questions: MeasuredQuestion[], method: Method, k: 5 | 10) {
  const { hits, total, percent } = hitRate(questions, method, k);
  return `${hits}/${total} (${percent})`;
}

function rankText(rank: number | null) {
  return rank === null ? 'Miss' : `#${rank}`;
}

function Summary({ questions }: { questions: MeasuredQuestion[] }) {
  const covered = questions.filter(q => q.scope === 'covered');
  const all = questions.filter(passageQuestion);
  const shared = covered.filter(q => found(q, 'hybrid', 10) && found(q, 'betanyc', 10)).length;
  const hybridOnly = covered.filter(q => found(q, 'hybrid', 10) && !found(q, 'betanyc', 10)).length;
  const keywordOnly = covered.filter(q => found(q, 'betanyc', 10) && !found(q, 'hybrid', 10)).length;
  const differences = covered.filter(q => q.ranks.hybrid !== q.ranks.betanyc);
  const sharedMisses = covered.filter(q => q.ranks.hybrid === null && q.ranks.betanyc === null);

  return (
    <section className="report-summary" aria-labelledby="results-heading">
      <h2 id="results-heading">Retrieval accuracy</h2>
      <p>A hit means the expected law appeared among the first five or ten results. Of the {all.length} questions that ask for a section, {covered.length} have an expected law in this snapshot.</p>
      <table className="score-table">
        <caption className="sr-only">Retrieval accuracy on the {covered.length} in-scope questions</caption>
        <thead><tr><th scope="col">Search method</th><th scope="col">Top 5</th><th scope="col">Top 10</th></tr></thead>
        <tbody>{methods.map(method => <tr key={method.id}>
          <th scope="row">{method.name}<small>{method.detail}</small></th>
          {([5, 10] as const).map(k => {
            const { hits, total, percent } = hitRate(covered, method.id, k);
            return <td key={k}><strong>{hits} / {total}</strong><small>{percent}</small></td>;
          })}
        </tr>)}</tbody>
      </table>
      <p className="report-finding">{hybridOnly === 0 && keywordOnly === 0
        ? `Both methods found the expected law for the same ${shared} questions in their first ten results.`
        : `In the first ten results, both methods found the expected law on ${shared} questions. Hybrid alone found it on ${hybridOnly}, and BetaNYC keyword alone on ${keywordOnly}.`}</p>
      {differences.length > 0 && <div className="rank-changes">
        <h3>Where the rank changed</h3>
        <ul>{differences.map(q => <li key={q.id}>
          <a href={`#${q.id}`}>{q.question}</a>
          <span>BetaNYC {rankText(q.ranks.betanyc)} · Hybrid {rankText(q.ranks.hybrid)}</span>
        </li>)}</ul>
        {differences.every(q => q.ranks.keyword === q.ranks.hybrid) && <p className="control-note">AskNowNYC’s keyword-only control gave these laws the same ranks as hybrid.</p>}
      </div>}
      {sharedMisses.length > 0 && <p className="shared-misses">Both methods missed {sharedMisses.map((q, i) => <span key={q.id}>{i > 0 ? ', ' : ''}<a href={`#${q.id}`}>{q.id} ({q.expected})</a></span>)} in the top ten.</p>}
    </section>
  );
}

function QuestionTable({ questions }: { questions: MeasuredQuestion[] }) {
  return (
    <section className="report-section" id="questions" aria-labelledby="questions-heading">
      <h2 id="questions-heading">Question-by-question results</h2>
      <p>Read the rank of the expected law for all {questions.length} original questions. A miss means the law was absent from the first ten results.</p>
      <table className="questions-table">
        <caption className="sr-only">Ranks of the expected authority and scope for every BetaNYC question</caption>
        <thead><tr><th scope="col">Question and expected authority</th><th scope="col">BetaNYC keyword</th><th scope="col">AskNowNYC hybrid</th></tr></thead>
        <tbody>{questions.map(q => <tr id={q.id} key={q.id}>
          <th scope="row">
            <span className="question-id">{q.id}{q.scope !== 'covered' && ` · ${scopeNames[q.scope]}`}</span>
            <span className="question-text">{q.question}</span>
            {q.sourceUrl ? <a className="expected-law" href={q.sourceUrl} rel="noreferrer">{q.expected}</a> : <span className="expected-law">{q.expected}</span>}
          </th>
          {methods.map(({ id }) => <td key={id}>{q.scope === 'covered'
            ? <span className={q.ranks[id] === null ? 'rank-miss' : 'rank-number'}>{rankText(q.ranks[id])}</span>
            : <span className="rank-excluded">{q.scope === 'outside' ? 'Outside corpus' : 'Unscored'}</span>}</td>)}
        </tr>)}</tbody>
      </table>
    </section>
  );
}

function ToolsOverview() {
  const aroundBlockLookups = new Intl.ListFormat('en-US').format([
    'licenses and local activity', 'after-hours construction permits', 'building records', 'stormwater flooding',
    'step-free stations', ...Object.values(snapshotMapTools).map(tool => tool.guideLabel), 'poverty rates, household broadband access, public school funding, workforce job placement shares, and job training through Workforce1',
  ]);
  return <section className="report-section report-tools" id="tools" aria-labelledby="tools-heading">
    <h2 id="tools-heading">What you can ask AskNowNYC</h2>
    <p>The scores on this page measure NYC law retrieval. The other tools in the chat look up dated public datasets in your browser, with links to their sources. Questions and addresses stay on your device.</p>
    <ul className="report-tool-grid">
      <li><strong>NYC laws</strong><span>Find laws and check reviewed answers with citations.</span></li>
      <li><strong>Around your block</strong><span>Look up {aroundBlockLookups}.</span></li>
      <li><strong>District maps</strong><span>Find borough, community district, City Council, police precinct, and school district boundaries.</span></li>
      <li><strong>Outdoor heat</strong><span>Compare neighborhood heat exposure and see historical modeled summer temperatures.</span></li>
      <li><strong>BikeStat</strong><span>Check reported bike and e-bike summonses by district and date.</span></li>
      <li><strong>Find food</strong><span>Find nearby food pantries and community kitchens with published schedules.</span></li>
      <li><strong>Street trees</strong><span>See confirmed street trees and newer plantings near an address.</span></li>
      <li><strong>Playgrounds</strong><span>Find nearby playgrounds with wheelchair access, accessible restrooms, or inclusive play features.</span></li>
      <li><strong>Community boards</strong><span>Ask for monthly district 311 counts or an adopted board budget directly in the chat.</span></li>
    </ul>
    <p className="report-links"><a href="/">Open AskNowNYC</a><a href="#about">Read data coverage and sources</a></p>
  </section>;
}

export function PerformancePage({ report, metadata }: { report: PerformanceReport; metadata: CorpusMetadata }) {
  const covered = report.questions.filter(q => q.scope === 'covered');
  const all = report.questions.filter(passageQuestion);
  const revisionUrl = `https://github.com/BetaNYC/nyc-charter-laws-rules/blob/${report.upstreamRevision}`;
  return (
    <>
      <a className="skip-link" href="#main">Skip to benchmark</a>
      <SiteHeader performance />
      <main className="performance" id="main">
        <section className="hero report-hero" aria-labelledby="report-title">
          <div className="container hero-inner">
            <p className="hero-kicker"><span /> Independent retrieval benchmark</p>
            <h1 id="report-title">Search <span>Performance.</span></h1>
            <p className="hero-description">How often does search find the expected NYC law? We tested BetaNYC’s keyword search and AskNowNYC’s hybrid search with the same questions and the same {report.sectionCount} legal sections.</p>
            <p className="run-date">Evaluated <time dateTime={report.measuredOn}>{dateLabel(report.measuredOn)}</time></p>
          </div>
        </section>
        <div className="container report-content">
          <div className="report-overview">
            <Summary questions={report.questions} />
            <aside className="launch-limits" aria-labelledby="limits-heading">
              <h2 id="limits-heading">Launch limitations</h2>
              <dl>
                <dt>What the scores measure</dt><dd>This benchmark checks whether search found a specified law. Explore the <a href="#tools">other tools in the chat</a> and the <a href="#about">separate answer checks</a>.</dd>
                <dt>Corpus coverage</dt><dd>{report.sectionCount.toLocaleString('en-US')} selected sections. The latest index date in this snapshot is <time dateTime={report.snapshotDate}>{dateLabel(report.snapshotDate)}</time>.</dd>
                <dt>Browser downloads</dt><dd>Search downloads public files and can cache them on this device. Data Saver uses keyword search.</dd>
              </dl>
            </aside>
          </div>
          <QuestionTable questions={report.questions} />
          <section className="report-section report-notes" id="method" aria-labelledby="method-heading">
            <h2 id="method-heading">How we ran the comparison</h2>
            <p><strong>Same input.</strong> Both engines received the original question and searched all three books. For residential heating questions, AskNowNYC adds vocabulary about minimum temperatures to keyword and semantic search. The winter-heating benchmark question was known when we made this change. It is a development example. BetaNYC’s annotations supplied the expected citations for scoring. Its original tool checks also use direct lookups, corpus filters and answer text.</p>
            <p><strong>Same source text.</strong> We ran the original keyword ranker from BetaNYC’s search tool on the {report.sectionCount} selected whole sections in source order. We verified their IDs, headings, citations, and text against a checksum taken before chunking. AskNowNYC searched {report.passageCount.toLocaleString('en-US')} passages from those sections in Node.js using the app’s hybrid ranking. BetaNYC’s separate Law Reader website uses Pagefind.</p>
            <p><strong>Same result budget.</strong> We scored each engine’s first five and first ten displayed results. BetaNYC returns sections. AskNowNYC returns passages, so repeated passages from one section occupy separate slots. A match requires the expected book and citation, including the permitted citation prefix for the Open Data Law question.</p>
            <p><strong>Coverage and scoring.</strong> The all-section-question denominator includes missing laws as misses. On all {all.length} such questions, BetaNYC scored {rateLabel(all, 'betanyc', 5)} at top 5 and {rateLabel(all, 'betanyc', 10)} at top 10. Hybrid scored {rateLabel(all, 'hybrid', 5)} and {rateLabel(all, 'hybrid', 10)}, respectively. The chapter overview and version check are listed separately.</p>
            <p><strong>Keyword-only control.</strong> AskNowNYC’s own keyword search scored {rateLabel(covered, 'keyword', 5)} at top 5 and {rateLabel(covered, 'keyword', 10)} at top 10. Differences between the two projects can reflect their indexing and keyword ranking as well as semantic search.</p>
            <p className="report-links"><a href={`${revisionUrl}/eval/questions.json`}>Original questions</a><a href={`${revisionUrl}/src/corpus.ts`}>BetaNYC ranking code</a><a href="/data/search-performance.json" download>Download ranks and source IDs (JSON)</a></p>
            <p className="build-id">Corpus build <code>{report.indexVersion}</code> · BetaNYC revision <code>{report.upstreamRevision.slice(0, 12)}</code></p>
          </section>
          <ToolsOverview />
          <section className="report-section report-notes" id="about" aria-labelledby="about-heading">
            <h2 id="about-heading">About AskNowNYC</h2>
            <AboutDetails metadata={metadata} benchmarkHref="#questions" />
          </section>
        </div>
      </main>
      <footer className="footer"><div className="container footer-inner"><p>AskNowNYC is an independent experimental prototype, unaffiliated with BetaNYC or the City of New York. It does not provide legal advice.</p><a className="text-button" href="/">Open AskNowNYC</a></div></footer>
    </>
  );
}
