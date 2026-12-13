import { CANCELLED_TEXT, JOB_GONE_TEXT } from "../jobStatus";
import { CANCELLING_TEXT, CANCEL_FAILED_TEXT, UNREACHABLE_TEXT, errorKindSentence } from "./messages";
import type { UseJobResult } from "./useJob";
import { ErrorBox } from "../ui";

export function JobMessage({ label, job }: { label: string; job: Pick<UseJobResult, "status" | "current" | "error" | "errorKind" | "errorDetail" | "unreachable" | "cancelRequested" | "cancelFailed"> }) {
  if (job.status === "running") return <div><p className="suite-text">{label}: running…</p>{job.current && <p className="suite-text suite-muted">{job.current}</p>}
    {job.cancelRequested && <p className="suite-text">{CANCELLING_TEXT}</p>}{job.cancelFailed && <ErrorBox message={CANCEL_FAILED_TEXT} />}{job.unreachable && <ErrorBox message={UNREACHABLE_TEXT} />}</div>;
  if (job.status === "cancelled") return <p className="suite-text">{CANCELLED_TEXT}</p>;
  if (job.status === "gone") return <ErrorBox message={JOB_GONE_TEXT} />;
  if (job.status === "error") return <ErrorBox message={errorKindSentence(job.errorKind)} details={[job.error, job.errorDetail].filter(Boolean).join("\n\n") || null} />;
  return null;
}
