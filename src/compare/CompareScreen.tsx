import { useEffect, useRef, useState } from "react";
import { errorSentence, getDevices, getVersion, SuiteApiError } from "../suite/api";
import { estimateText } from "../suite/messages";
import type { DevicesDocument, VersionInfo } from "../suite/types";
import { ChoicePills, Disclosure, ErrorBox, Notice, fileTitle, friendlyError, languageName, magnetTitle, reasonSentence, sizeText } from "../ui";
import { noLongDashes } from "../suite/verdict";
import { shortNames } from "./names";
import { startedText, stepSentence } from "./progress";
import { InputPanel } from "./InputPanel";
import { RunOptions } from "./RunOptions";
import { ComparisonResult } from "./ComparisonResult";
import { useComparison } from "./useComparison";
import type { ComparisonJobView } from "./useComparison";
import {
  ACTIVE_STAGES, AUDIO_LABELS, buildRunRequest, checkCandidates, clearRunConditions, CLOSE_TAB_TEXT, defaultForm, defaultPlayerFor,
  DEPTH_LABELS, deviceLabel, formFromRequest, formProblem, FS_LABELS, playerLabel, RESULTS_LABELS, STAGE_TEXT, unifiedSupport,
} from "./types";
import type { CompareForm, RunRequest, RunSnapshot } from "./types";
import "./compare.css";

type Candidate = RunSnapshot["candidates"][number];

/** The hook keeps one sentence per error; turn it back into the friendly sentence, with the sentence itself as the details. */
const STALE_FILE = /file changed after planning/i;
const STALE_SETTINGS = /settings or device rules changed after planning/i;
/** A refused Start because the files or the settings changed after the check: the plan is dead, checking again is the fix. */
const isStalePlan = (sentence: string | null): boolean =>
  sentence !== null && sentence.startsWith("Busy") && (STALE_FILE.test(sentence) || STALE_SETTINGS.test(sentence));

function errorView(sentence: string): { message: string; details: string | null } {
  if (sentence.startsWith("Busy") && STALE_FILE.test(sentence)) {
    return { message: "A file changed after you checked it. Check the files again.", details: sentence };
  }
  if (sentence.startsWith("Busy") && STALE_SETTINGS.test(sentence)) {
    return { message: "The settings changed after you checked. Check the files again.", details: sentence };
  }
  const status = sentence.startsWith("The Dashboard backend is not answering") ? 0
    : sentence.startsWith("Busy") ? 409
      : sentence.startsWith("Not found") ? 404
        : sentence.startsWith("The request") ? 422
          : sentence.startsWith("The comparison engine is not available") ? 503 : -1;
  const detail = status === 404 && /path not found/i.test(sentence) ? "path not found" : "";
  const message = status === -1 ? friendlyError(sentence).message : friendlyError(new SuiteApiError(status, detail)).message;
  return { message, details: sentence };
}

/** Backend failure kinds whose sentence is already plain and tells the owner what happened. */
const PLAIN_ERROR_KINDS = ["no_files", "unavailable", "magnet_unavailable", "settings", "timeout"];

const STEPS = ["Add versions", "Check", "Answer"] as const;

/** Three steps: Add versions, Check, Answer. `at` is the current step (3 = answered, all done). */
function Steps({ at, answered }: { at: 1 | 2 | 3; answered: boolean }) {
  return <ol className="ui-steps" aria-label="Steps">
    {STEPS.map((label, i) => {
      const n = i + 1;
      const done = n < at || (answered && n === at);
      return <li key={label} aria-current={n === at && !answered ? "step" : undefined}>
        <span className="ui-step-num">{done ? "\u2713" : n}</span>{label}
      </li>;
    })}
  </ol>;
}

function FrozenChoices({ run, devices }: { run: RunSnapshot; devices: DevicesDocument | null }) {
  const r = run.request;
  const count = r.input_kind === "files" ? r.paths?.length ?? 0 : r.magnets?.length ?? 0;
  const noun = r.input_kind === "files" ? (count === 1 ? "downloaded file" : "downloaded files") : (count === 1 ? "magnet link" : "magnet links");
  return <Disclosure summary="Settings used">
    <dl className="compare-facts" aria-label="Settings used for this run">
        <dt>Compared</dt><dd>{count} {noun}</dd>
        <dt>Results</dt><dd>{RESULTS_LABELS[r.results]}</dd>
        <dt>Depth</dt><dd>{DEPTH_LABELS[r.depth]}</dd>
        {r.results === "overall"
          ? <><dt>Device</dt><dd>None (Best overall uses no device rules)</dd></>
          : <>
            <dt>Device</dt><dd>{deviceLabel(r.device)}</dd>
            <dt>Player</dt>
            <dd>{playerLabel(devices, r.device, r.primary_player)}{r.include_alternatives
              ? ", with the other players as alternatives" : ", this player only"}</dd>
            <dt>USB file system</dt><dd>{r.fs ? FS_LABELS[r.fs] : "Your saved setting"}</dd>
            <dt>Audio output</dt><dd>{r.audio_output ? AUDIO_LABELS[r.audio_output] : "Your saved setting"}</dd>
          </>}
        <dt>Language</dt><dd>{languageName(r.lang)}</dd>
    </dl>
  </Disclosure>;
}

/** Card while a run works: the current step in one sentence, how long ago it started, the raw lines closed. */
function ProgressCard({ run, job, cancelRequested, onCancel }: {
  run: RunSnapshot; job: ComparisonJobView | null; cancelRequested: boolean; onCancel: () => void;
}) {
  const [mountedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const first = job !== null && job.events.length > 0 ? job.events[0].ts * 1000 : mountedAt;
  const started = Number.isFinite(first) ? Math.min(first, mountedAt) : mountedAt;
  return <section className="ui-card" aria-labelledby="compare-progress-title">
    <h2 id="compare-progress-title" className="ui-card-title" tabIndex={-1}>{STAGE_TEXT[run.stage]}</h2>
    <p className="compare-progress-step">{stepSentence(run, job)}</p>
    <p className="compare-help">{startedText(started, now)}</p>
    <div className="compare-bar" aria-hidden="true"><i /></div>
    {job?.unreachable && <Notice>Lost contact with the app; retrying…</Notice>}
    <p className="compare-help">{CLOSE_TAB_TEXT}</p>
    <div className="compare-row">
      <button type="button" className="secondary-button" onClick={onCancel} disabled={cancelRequested}>
        {cancelRequested ? "Cancelling…" : "Cancel"}
      </button>
    </div>
    {job !== null && job.events.length > 0 && <Disclosure summary="Show progress messages">
      <ol role="log" aria-label="Progress messages" className="compare-log">
        {job.events.map((e, i) => <li key={i}>{e.msg}</li>)}
      </ol>
    </Disclosure>}
  </section>;
}

/** Plain name of a version: a magnet by its title, a file by its name. */
function versionName(c: Candidate, index: number, all: Candidate[]): string {
  if (c.path !== null) return fileTitle(c.path, all.map((x) => x.path).filter((x): x is string => x !== null));
  if (c.uri !== null) return magnetTitle(c.uri, index);
  return c.candidate_id;
}

/** The closed "Your choices" line: how many, which answer, how deep. */
function choicesSummary(run: RunSnapshot): string {
  const r = run.request;
  const count = r.input_kind === "files" ? r.paths?.length ?? 0 : r.magnets?.length ?? 0;
  const noun = r.input_kind === "files" ? (count === 1 ? "file" : "files") : (count === 1 ? "link" : "links");
  const target = r.results === "overall" ? "Best overall"
    : `${r.results === "both" ? "Both answers" : "Best"} for ${deviceLabel(r.device)}`;
  return `Your choices: ${count} ${noun}, ${target}, ${r.depth === "full" ? "Full" : "Quick"}`;
}

/** The target and the estimate in one line. */
function planLine(run: RunSnapshot, devices: DevicesDocument | null): string {
  const r = run.request;
  const target = r.results === "overall" ? "Best overall, no device rules" : (() => {
    const player = playerLabel(devices, r.device, r.primary_player);
    return `${r.results === "both" ? "Both answers" : "Best"} for ${deviceLabel(r.device)}${player ? `, ${player}` : ""}`;
  })();
  const depth = r.depth === "full"
    ? (run.estimate !== null ? estimateText(run.estimate) : "Full picture comparison. This can take a long time.")
    : "Quick estimate from file details (picture not checked).";
  return `${target}. ${depth}`;
}

type View = "input" | "checking" | "problem" | "plan" | "progress" | "result" | "outcome";
/** Where keyboard focus lands for each step (first element that exists). */
const FOCUS: Record<View, string[]> = {
  input: ["compare-input-title"], checking: ["compare-progress-title", "compare-go-title"], problem: ["compare-go-title"],
  plan: ["compare-plan-title"], progress: ["compare-progress-title"], result: ["compare-answer-title"],
  outcome: ["compare-outcome-title"],
};

export function CompareScreen() {
  const [version, setVersion] = useState<VersionInfo | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [devices, setDevices] = useState<DevicesDocument | null>(null);
  const [devicesFailed, setDevicesFailed] = useState(false);
  const [engineTry, setEngineTry] = useState(0);
  const [form, setForm] = useState<CompareForm>(() => defaultForm("files", null));
  const [revision, setRevision] = useState(0);
  const [plannedAt, setPlannedAt] = useState(0);
  const [entryChoices, setEntryChoices] = useState<Record<string, number>>({});
  const comparison = useComparison();
  // A run the app no longer knows is not shown at all: no stale stage, no progress card.
  const gone = comparison.gone;
  const run = gone ? null : comparison.run;
  const result = gone ? null : comparison.result;
  const job = gone ? null : comparison.job;
  // Focus moves only after the owner pressed one of this screen's buttons (never on a reload or a background update),
  // and then to the heading of the step that replaced the pressed control.
  const engaged = useRef(false);
  const pendingFocus = useRef(false);
  const acted = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    engaged.current = true;
    pendingFocus.current = true;
    fn(...args);
  };

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      getVersion(false, ctrl.signal).then((info) => {
        if (ctrl.signal.aborted) return;
        setVersion(info);
        if (info.status !== "ok") return;
        getDevices(ctrl.signal).then((d) => { if (!ctrl.signal.aborted) { setDevices(d); setDevicesFailed(false); } })
          .catch(() => { if (!ctrl.signal.aborted) { setDevices(null); setDevicesFailed(true); } });
      }).catch((err: unknown) => { if (!ctrl.signal.aborted) setVersionError(errorSentence(err)); });
    }, 0);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [engineTry]);
  const checkEngineAgain = () => {
    setVersion(null); setVersionError(null); setDevicesFailed(false);
    setEngineTry((n) => n + 1);
  };

  // After a reload the run comes back from the server; the form is filled from the run's own request, once, and only
  // while the owner has not typed anything yet.
  const restoredRun = comparison.restored;
  const appliedRestore = useRef<RunSnapshot | null>(null);
  useEffect(() => {
    if (restoredRun === null || appliedRestore.current === restoredRun || revision !== 0) return;
    appliedRestore.current = restoredRun;
    setForm(formFromRequest(restoredRun.request));
  }, [restoredRun, revision]);

  const effective: CompareForm = form.primaryPlayer ? form : { ...form, primaryPlayer: defaultPlayerFor(devices, form.device) };
  const support = versionError !== null ? { ok: false, text: versionError } : unifiedSupport(version);
  const active = run !== null && ACTIVE_STAGES.includes(run.stage);
  const stalePlan = isStalePlan(comparison.error);
  const working = comparison.busy || active;
  const problem = formProblem(effective, devices);
  const stale = run !== null && run.stage === "awaiting_confirmation" && plannedAt !== revision;

  const update = (next: CompareForm) => {
    setForm(next);
    setRevision((n) => n + 1);
    comparison.dismissError();                       // an error about the earlier inputs no longer applies
  };
  const plan = acted((request: RunRequest = buildRunRequest(effective)) => {
    setPlannedAt(revision);
    setEntryChoices({});
    comparison.plan(request);
  });
  const changeVersions = acted(() => { comparison.reset(); });   // cancels a never-started plan and keeps the filled form
  const startNew = acted(() => {
    comparison.reset();
    update(clearRunConditions(form));
  });
  const replanWithEntries = () => {
    if (run === null || run.request.magnets === undefined) return;
    const magnets = run.request.magnets.map((m) => ({
      uri: m.uri, file_index: Object.hasOwn(entryChoices, m.uri) ? entryChoices[m.uri] : m.file_index,
    }));
    plan({ ...run.request, magnets });
  };
  const needsChoice = run?.stage === "selection_required"
    ? run.candidates.filter((c) => c.status === "selection_required") : [];
  const allChosen = needsChoice.every((c) => c.uri !== null && (Object.hasOwn(entryChoices, c.uri) || c.file_index !== null));
  // At plan time a magnet is still "pending" (it becomes "ready" after the run), so both count as "can be compared".
  const readable = run ? run.candidates.filter((c) => c.status === "pending" || c.status === "ready").length : 0;
  const tooFew = readable < 2;
  const unreadable = run ? run.candidates.filter((c) => c.status === "unreadable" || c.status === "failed") : [];
  const submitted = run?.candidates.length ?? 0;
  const pending = run !== null && (run.stage === "awaiting_confirmation" || run.stage === "selection_required");
  const view: View = run === null ? (comparison.busy ? "checking" : comparison.error !== null || gone ? "problem" : "input")
    : active ? (run.stage === "planning" ? "checking" : "progress")
      : pending ? "plan" : result !== null ? "result" : "outcome";
  const noun = form.inputKind === "files" ? "files" : "links";
  const runNoun = run?.request.input_kind === "magnets" ? "links" : "files";
  const items = checkCandidates(effective.inputKind, effective.inputKind === "files" ? effective.pathsText : effective.magnetsText).items.length;
  const checkLabel = items === 0 ? `Check ${noun}` : `Check ${items} ${items === 1 ? noun.slice(0, -1) : noun}`;
  const step: 1 | 2 | 3 = view === "input" || view === "problem" ? 1 : view === "checking" || view === "plan" ? 2 : 3;

  useEffect(() => {
    if (!engaged.current) return;
    const now = document.activeElement;
    const lost = now === null || now === document.body || !now.isConnected;
    if (!pendingFocus.current && !lost) return;
    const target = FOCUS[view].map((id) => document.getElementById(id)).find((el) => el !== null);
    if (!target) return;
    target.focus();
    if (view !== "checking") pendingFocus.current = false;   // keep going until the check lands on its plan
  }, [view]);

  const announcement = gone ? "This run is no longer known to the app."
    : run === null ? (comparison.busy ? STAGE_TEXT.planning : "")
      : run.stage === "awaiting_confirmation" ? `Plan ready: ${readable} of ${submitted} ${runNoun} can be compared. Press Start to begin.`
        : run.stage === "done" ? (result !== null ? "Finished. The answer is shown below." : STAGE_TEXT.done)
          : run.stage === "error" ? `${STAGE_TEXT.error} The details are shown below.`
            : STAGE_TEXT[run.stage];
  const scheduled = run?.estimate?.pairs ?? readable * (readable - 1) / 2;
  const leftovers = comparison.leftoverPlans.length;
  const failure = job?.status === "error" && job.error
    ? (job.errorKind !== null && PLAIN_ERROR_KINDS.includes(job.errorKind)
      ? { message: noLongDashes(job.error), details: job.error } : friendlyError(job.error))
    : { message: "The app no longer has the details of this problem. Check the files again to see it.", details: null };

  const showCheck = run === null || plannedAt !== revision;
  const collapsed = view === "checking" || view === "plan" || view === "progress" || view === "result";
  const shortOf = run !== null ? shortNames(run.candidates.map((c, i) => versionName(c, i, run.candidates))) : [];
  return <div className="compare-screen">
    <header className="compare-head">
      <h1 className="compare-title">Which version should I keep?</h1>
      <p className="compare-sub">Add versions of one movie. The app tells you which one is best.</p>
      <Steps at={step} answered={view === "result"} />
    </header>
    <div role="status" aria-label="Comparison engine">
      {!support.ok && version === null && versionError === null && <p className="compare-help">{support.text}</p>}
      {!support.ok && (version !== null || versionError !== null) && <>
        <Notice>{support.text}</Notice>
        <div className="compare-row">
          <button type="button" className="secondary-button" onClick={checkEngineAgain}>Check again</button>
        </div>
      </>}
      {support.ok && devicesFailed && <>
        <Notice>The device list is not available yet, so only Best overall can run.</Notice>
        <div className="compare-row">
          <button type="button" className="secondary-button" onClick={checkEngineAgain}>Check again</button>
        </div>
      </>}
    </div>
    <p role="status" aria-label="Comparison status" className="compare-sr-only">{announcement}</p>

    <Disclosure
      summary={run !== null ? choicesSummary(run) : "Your choices"} open={run === null || !collapsed}
      className={run === null ? "compare-choices-bare" : undefined} summaryClassName={run === null ? "compare-sr-only" : undefined}>
      <div className="compare-choices">
        <InputPanel form={effective} onChange={update} disabled={false} />
        <RunOptions form={effective} onChange={update} devices={devices} disabled={false} />
      </div>
    </Disclosure>

    {run !== null && <FrozenChoices run={run} devices={devices} />}

    <section className="compare-actions" aria-labelledby="compare-go-title">
      <h2 id="compare-go-title" className="compare-sr-only" tabIndex={-1}>Check</h2>
      {showCheck && <div className="compare-row">
        <button type="button" className="primary-button" onClick={() => plan()} disabled={!support.ok || problem !== null || working}>
          {checkLabel}
        </button>
      </div>}
      {problem !== null && !(run !== null && items === 0) && <p className="compare-help">{problem}</p>}
      {comparison.error !== null && <ErrorBox {...errorView(comparison.error)} />}
      {gone && <ErrorBox
        message="This run is no longer known to the app (it was cleaned up or the app restarted). Check the files again." />}
    </section>

    {leftovers > 0 && <section className="ui-card" aria-label="Earlier unstarted check">
      <Notice>{leftovers === 1 ? "An earlier check was never started and is still waiting."
        : `${leftovers} earlier checks were never started and are still waiting.`} It does not affect the run shown here.</Notice>
      <div className="compare-row">
        <button type="button" className="secondary-button" onClick={comparison.discardLeftoverPlans}>
          {leftovers === 1 ? "Discard the earlier unstarted check" : "Discard the earlier unstarted checks"}
        </button>
      </div>
    </section>}

    {pending && <section className="ui-card" aria-labelledby="compare-plan-title">
      {run.stage === "selection_required" ? <>
        <h2 id="compare-plan-title" className="ui-card-title" tabIndex={-1}>{STAGE_TEXT.selection_required}</h2>
        <p className="compare-help">The app does not guess which file is the movie.</p>
        {needsChoice.map((c, i) => <div key={c.candidate_id} className="compare-choose">
          <p className="input-label">{c.uri !== null ? magnetTitle(c.uri, i) : c.candidate_id}</p>
          <ChoicePills
            name={`compare-entry-${c.candidate_id}`} legend={`Video file for link ${i + 1}`}
            value={c.uri !== null && entryChoices[c.uri] !== undefined ? String(entryChoices[c.uri]) : ""}
            options={(c.entries ?? []).map((e) => ({ value: String(e.index), label: e.name, hint: sizeText(e.size) }))}
            onChange={(v) => { if (c.uri !== null) setEntryChoices((x) => ({ ...x, [c.uri as string]: Number(v) })); }}
          />
        </div>)}
        <div className="compare-row">
          <button type="button" className="primary-button" onClick={replanWithEntries} disabled={!allChosen || working}>
            Check again with these files</button>
          <button type="button" className="secondary-button" onClick={changeVersions}
                  disabled={working || comparison.cancelRequested}>Change versions</button>
        </div>
      </> : <>
        <h2 id="compare-plan-title" className="ui-card-title" tabIndex={-1}>
          {readable} of {submitted} {runNoun} can be compared</h2>
        <p className="compare-help">{planLine(run, devices)}</p>
        <ul className="compare-versions" aria-label="Versions">
          {run.candidates.map((c, i) => {
            const ok = c.status === "pending" || c.status === "ready";
            return <li key={c.candidate_id} className="compare-version">
              <span className={`compare-mark ${ok ? "ok" : "bad"}`} aria-hidden="true">{ok ? "\u2713" : "!"}</span>
              <span className="compare-version-text">
                <span className="compare-version-name" title={c.path ?? c.uri ?? undefined}>{shortOf[i]}</span>
                {shortOf[i] !== versionName(c, i, run.candidates) && <span className="compare-version-full">{versionName(c, i, run.candidates)}</span>}
                <span className="compare-sr-only">{ok ? ": can be compared" : ": could not be read"}</span>
                {!ok && <span className="compare-why">{reasonSentence(c.reason)} It will be left out.</span>}
              </span>
              {ok && c.size !== null && <span className="compare-tag">{sizeText(c.size)}</span>}
            </li>;
          })}
        </ul>
        {tooFew
          ? <Notice>Fewer than 2 versions can be compared. Add more versions and check again.</Notice>
          : unreadable.length > 0 && <Notice>The best of the {readable} that can be read will be named.</Notice>}
        {run.request.depth === "full" && <Disclosure summary="About this check">
          <p className="compare-help">Comparisons that will run: {scheduled} (every pair of the {readable} readable versions).
            Each one is an accurate picture comparison.</p>
          <p className="compare-help">Versions submitted: {submitted}, which would make {submitted * (submitted - 1) / 2} possible pairs
            {readable < submitted ? "; the versions that could not be read cannot be compared" : ""}.</p>
          <p className="compare-help">This can take a long time. To shorten it, remove some versions and check again, or
            choose Quick. Nothing is left out automatically.</p>
        </Disclosure>}
        {stale && <Notice>Your choices changed after this check. Check again before starting.</Notice>}
        <div className="compare-row">
          <button type="button" className="primary-button" onClick={acted(comparison.start)}
                  disabled={stale || working || !support.ok || tooFew}>Start</button>
          <button type="button" className="secondary-button" onClick={changeVersions}
                  disabled={working || comparison.cancelRequested}>Change versions</button>
        </div>
      </>}
    </section>}

    {run !== null && (active || job?.status === "running") && <ProgressCard
      run={run} job={job} cancelRequested={comparison.cancelRequested} onCancel={acted(comparison.cancel)} />}

    {view === "outcome" && run !== null && !(run.stage === "error" && stalePlan) && <section className="ui-card" aria-labelledby="compare-outcome-title">
      <h2 id="compare-outcome-title" className="ui-card-title" tabIndex={-1}>
        {run.stage === "error" ? "Stopped with a problem" : run.stage === "cancelled" ? "Cancelled" : "Finished"}</h2>
      {run.stage === "error" && <ErrorBox {...failure} />}
      {run.stage === "cancelled" && <p className="compare-help">Nothing more will be compared. Press New comparison to start again.</p>}
      {run.stage === "done" && <p className="compare-help">The result is no longer available. Check the files again to see it.</p>}
    </section>}

    {run !== null && result !== null && !active && <ComparisonResult result={result} devices={devices} />}

    {(run !== null || gone) && !working && <div className="compare-row">
      <button type="button" className="secondary-button" onClick={startNew}>New comparison</button>
    </div>}
  </div>;
}
