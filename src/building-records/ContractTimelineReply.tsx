import { ArrowUpRight, Copy } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { contractEvidenceUrl, dcasRecordsRequestUrl, paymentCents, transferRequest, type ContractTimeline } from './contract-timeline';
import './contract-timeline.css';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const money = (amount: string) => currency.format(paymentCents(amount) / 100);
const formatDate = (day: string) => date.format(new Date(day));

function SourceLink({ href, label }: { href: string; label: string }) {
  return <a href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={14} aria-hidden="true" /></a>;
}

function RecordedDates({ start, end }: { start: string; end: string }) {
  return <dl className="contract-dates">
    <div><dt>Recorded start</dt><dd><time dateTime={start}>{formatDate(start)}</time></dd></div>
    <div><dt>Recorded end</dt><dd><time dateTime={end}>{formatDate(end)}</time></dd></div>
  </dl>;
}

function RecordsRequest() {
  const requestId = useId();
  const [feedback, setFeedback] = useState('');
  const [manual, setManual] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(transferRequest);
      setManual(false);
      setFeedback('Records request copied.');
    } catch {
      setManual(true);
      setFeedback('Clipboard unavailable. Copy the selected text below.');
      requestAnimationFrame(() => { text.current?.focus(); text.current?.select(); });
    }
  }

  return <section className="contract-request" aria-labelledby={requestId}>
    <h3 id={requestId}>Request the missing transfer record</h3>
    <p>The executed assignment, successor contract ID and full lease payment total remain unverified.</p>
    <details className="contract-disclosure">
      <summary>Read the records request</summary>
      <blockquote>{transferRequest}</blockquote>
    </details>
    <div className="contract-actions">
      <button type="button" className="new-question-button" onClick={() => void copy()}>
        <Copy size={16} aria-hidden="true" />Copy records request
      </button>
      <SourceLink href={dcasRecordsRequestUrl} label="DCAS records request instructions" />
    </div>
    <span role="status">{feedback}</span>
    {manual && <label className="contract-manual">Records request text
      <textarea ref={text} readOnly rows={5} value={transferRequest} />
    </label>}
  </section>;
}

export function ContractTimelineReply({ result }: { result: ContractTimeline }) {
  const { subject, registeredViews, payments, capturedDateInNewYork, sources } = result.evidence;
  const [original, later] = registeredViews.map(view => view.record);
  const title = useId();
  const annual = Object.entries(payments.byFiscalYear);
  const requested = annual.find(([year]) => year === result.fiscalYear)?.[1];

  return <div className="contract-timeline">
    <div className="contract-heading">
      <h3 id={title}>HRA office lease at {subject.address}</h3>
      <p><strong>{subject.displayFmsId}</strong> · {original.prime_vendor}</p>
      <p>{subject.contractingAgency} · Checkbook capture <time dateTime={capturedDateInNewYork}>{formatDate(capturedDateInNewYork)}</time></p>
    </div>
    <ol className="contract-stages" aria-labelledby={title}>
      <li className="contract-stage">
        <h3>Original registration</h3>
        <p className="contract-amount">{money(original.prime_contract_original_amount)}</p>
        <p>FY2018 registered expense · Version {original.prime_contract_version}</p>
        <RecordedDates start={original.prime_contract_start_date} end={original.prime_contract_end_date} />
        <div className="contract-sources">
          <SourceLink href={sources.fy2018Report} label="Comptroller’s FY2018 report" />
          <SourceLink href={sources.cityRecordHraNotice} label="City Record office lease notice" />
          <SourceLink href={contractEvidenceUrl} label="Checkbook version 1 capture" />
        </div>
      </li>
      <li className="contract-stage">
        <h3>Version {later.prime_contract_version}</h3>
        <p className="contract-amount">{money(later.prime_contract_current_amount)}</p>
        <p>Current amount in the captured Checkbook record</p>
        <RecordedDates start={later.prime_contract_start_date} end={later.prime_contract_end_date} />
        <p>Checkbook lists a transfer to a new landlord. The recorded end date applies to this FMS record.</p>
        <div className="contract-sources">
          <SourceLink href={contractEvidenceUrl} label="Checkbook version 12 capture" />
        </div>
      </li>
      <li className="contract-stage contract-payments">
        <h3>Payments under this contract ID</h3>
        <p className="contract-amount">{money(payments.postedAmount)}</p>
        <p>{payments.sourceQuery.rowsReturned} published spending rows · {formatDate(payments.firstIssueDate)} to {formatDate(payments.lastIssueDate)}</p>
        {result.fiscalYear && <p className="contract-year">{requested
          ? <><strong>FY{result.fiscalYear} · {money(requested.amount)}</strong> across {requested.rows} rows</>
          : <>FY{result.fiscalYear} falls outside the verified payment years in this capture.</>}</p>}
        <p>The Department of Social Services paid Sabey for rentals and leasehold improvements under this ID. These records do not establish funding for the separate data center work.</p>
        <details className="contract-disclosure" open={Boolean(result.fiscalYear)}>
          <summary>Payments by NYC fiscal year</summary>
          <dl className="contract-years">{annual.map(([year, item]) => <div key={year}>
            <dt>FY{year} <span>· {item.rows} {item.rows === 1 ? 'row' : 'rows'}</span></dt><dd>{money(item.amount)}</dd>
          </div>)}</dl>
        </details>
        <div className="contract-sources">
          <SourceLink href={contractEvidenceUrl} label="Checkbook payment capture" />
          <SourceLink href={sources.apiSourceDocumentation} label="Checkbook API field reference" />
        </div>
      </li>
    </ol>
    <RecordsRequest />
  </div>;
}
