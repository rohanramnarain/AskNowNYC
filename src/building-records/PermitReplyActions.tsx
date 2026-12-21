import { ReplyActionButtons } from '../ReplyActions';
import { sharedFragmentUrl, sharedQuestionUrl } from '../shared-question';
import { exactPermitHash, type selectPermit } from './permit-record';
import { permitDraft } from './query';

function draftUrl() {
  return sharedQuestionUrl({
    area: 'building-records', edit: true, question: permitDraft,
  });
}

export function PermitReplyActions({ selection, onNewQuestion }: {
  selection: ReturnType<typeof selectPermit>;
  onNewQuestion: () => void;
}) {
  const record = selection.kind === 'matched' ? selection.record : undefined;
  const hash = record && exactPermitHash(record);
  if (!record || !hash) {
    return <ReplyActionButtons onNewQuestion={onNewQuestion} link={draftUrl}
      shareDetails={<p>I couldn’t verify one permit. This link shares an editable question without the building.</p>} />;
  }
  const { key, date, version } = record;
  const permit = key.source === 'rbx6-tga4'
    ? `DOB NOW permit ${key.workPermit}, sequence ${key.sequence}, tracking ${key.tracking}`
    : `BIS permit ID ${key.permitSiNo}`;
  // A new issuance or revision remounts the controls, including consent and manual-copy feedback.
  return <ReplyActionButtons key={hash} onNewQuestion={onNewQuestion}
    link={optIn => optIn ? sharedFragmentUrl(hash) : draftUrl()}
    choice={{
      label: 'Share this exact permit',
      default: 'The link opens an editable question without the building or permit. An exact permit link reveals the building.',
      selected: <>Anyone with this link can identify the building. The link includes {permit} and the NYC Department of
        Buildings snapshot from <time dateTime={date}>{date}</time> (version <code>{version}</code>). Your question stays private.</>,
    }} />;
}
