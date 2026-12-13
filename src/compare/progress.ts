import { parseProgressLine } from "../suite/messages";
import type { RunSnapshot } from "./types";

interface JobLike { current: string; events: { msg: string; ts: number }[] }

const LINK = /\blink\s+(\d+)\s*(?:of|\/)\s*(\d+)/i;
const FILE = /\bfile\s+(\d+)\s*(?:of|\/)\s*(\d+)/i;

/** The job's current step as one plain sentence, read from known engine lines and the run stage. Anything else is "Working". */
export function stepSentence(run: RunSnapshot, job: JobLike | null): string {
  // While checking, links are read side by side, so a single engine line would mislead.
  if (run.stage === "planning") {
    return run.request.input_kind === "magnets" ? "Reading the start of each link." : "Reading the file details.";
  }
  const last = job !== null && job.events.length > 0 ? job.events[job.events.length - 1].msg : "";
  const lines = [job?.current ?? "", last];
  for (const line of lines) {
    const pair = parseProgressLine(line);
    if (pair !== null && pair.kind !== "estimate" && pair.kind !== "pair_end") {
      return `Comparing pictures, pair ${pair.pair} of ${pair.pairs}.`;
    }
    const link = LINK.exec(line);
    if (link) return `Reading link ${link[1]} of ${link[2]}.`;
    const file = FILE.exec(line);
    if (file) return `Reading file ${file[1]} of ${file[2]}.`;
    if (/^\s*clean/i.test(line)) return "Cleaning up.";
    if (/^ranking/i.test(line.trim())) return "Putting the versions in order.";
  }
  if (run.stage === "pixels") return "Comparing pictures.";
  if (run.stage === "rank") return "Putting the versions in order.";
  return "Working.";
}

/** "Started less than a minute ago", "Started 1 minute ago", "Started 4 minutes ago". */
export function startedText(startedMs: number, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - startedMs) / 60000));
  if (minutes < 1) return "Started less than a minute ago.";
  return `Started ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago.`;
}
