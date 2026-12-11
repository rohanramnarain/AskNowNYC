export function PendingLine({ text }: { text: string }) {
  return <p className="pending-line" role="status"><span className="reply-activity" aria-hidden="true"><i /><i /><i /></span>{text}</p>;
}
