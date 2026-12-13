import { useEffect, useRef, useState } from "react";
import { Disclosure, ErrorBox, Notice, friendlyError } from "../ui";
import { appControl, fetchActiveJob, fetchAppStatus } from "./api";
import type { ActiveJob, AppStatus } from "./api";
import "../compare/compare.css";

export type AppControlsProps = {
  status: AppStatus; onReconnect: () => void | Promise<void>; connected?: boolean;
  /** Called when the app accepted a Quit that stops it (so a lost connection afterwards is not an error). */
  onQuitAccepted?: () => void;
  /** A connection problem to show above the bar (the footer keeps it visible). */
  problem?: string;
};
const STOPPED_TEXT = "The app has stopped. Reopen the shortcut to use it again.";
const LOST_TEXT = "App connection lost. Reopen the shortcut to return.";
const terminal = new Set(["done", "error", "cancelled", "gone"]);

/** The owner never sees the engine's job kinds: each one gets a plain word. */
function jobWord(kind: string): string {
  if (kind === "comparison_plan") return "Checking versions";
  if (kind === "comparison_run" || kind.startsWith("suite") || kind === "compare") return "Comparing";
  if (kind === "single" || kind === "batch" || kind === "path") return "Analyzing files";
  if (kind === "magnet") return "Reading a magnet link";
  if (kind.startsWith("calibrate")) return "Calibrating the TV";
  return "Working";
}

/** The one plain sentence for something that went wrong, with the raw text kept for the Details line. */
function plainFailure(error: unknown, fallback: string): { text: string; raw: string | null } {
  const raw = error instanceof Error ? error.message : null;
  // The app's own sentences (api.ts) are already plain; anything else (a failed fetch, a bug) is not.
  const own = error instanceof Error && !(error instanceof TypeError) && /\.$/.test(error.message);
  return { text: own ? error.message : error instanceof TypeError ? friendlyError(error).message : fallback, raw };
}

export function AppControls({ status, onReconnect, connected = true, onQuitAccepted, problem = "" }: AppControlsProps) {
  const [updates, setUpdates] = useState<Map<string, Partial<ActiveJob>>>(new Map());
  const jobs = status.active_jobs.map(job => ({ ...job, ...updates.get(status.session_id + job.job_id) }));
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [lost, setLost] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const quit = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [menu, setMenu] = useState(false);
  const [more, setMore] = useState(false);
  const subscription = JSON.stringify(status.active_jobs.map(job => job.job_id));
  const say = (text: string, bad = false, rawText: string | null = null) => {
    setMessage(text); setFailed(bad); setLost(false); setRaw(bad ? rawText : null);
  };
  const reconnect = () => {
    setRevision(n => n + 1);
    setLost(false); setFailed(false); setMessage(""); setRaw(null);
    void onReconnect();
  };
  useEffect(() => {
    if (!menu) return;
    const outside = (event: MouseEvent) => {
      if (wrap.current && event.target instanceof Node && !wrap.current.contains(event.target)) setMenu(false);
    };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [menu]);
  useEffect(() => {
    let disposed = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function schedule(callback: () => void, delay: number) {
      const timer = setTimeout(() => { timers.delete(timer); callback(); }, delay);
      timers.add(timer);
    }
    const active = JSON.parse(subscription) as string[];
    for (const id of active) {
      const poll = async () => {
        try {
          const fresh = await fetchActiveJob(id);
          if (disposed) return;
          setUpdates(old => new Map(old).set(status.session_id + id, fresh));
          if (!terminal.has(fresh.status)) schedule(() => { void poll(); }, 1000);
        } catch { if (!disposed) { setMessage("Job connection lost. Reconnect to retry."); setFailed(true); setLost(true); } }
      };
      // Delay permits one render of the server census before updates arrive.
      schedule(() => { void poll(); }, 0);
    }
    return () => { disposed = true; timers.forEach(clearTimeout); };
  }, [subscription, status.session_id, revision]);

  async function control(mode: "keep" | "when_finished" | "stop") {
    setBusy(true);
    setMenu(false);
    try {
      await appControl(status, "quit", { mode });
      if (mode === "stop") onQuitAccepted?.();
      say(mode === "keep" ? "App will keep running." : mode === "stop"
        ? "The app is stopping. Reopen the shortcut to use it again." : "App will quit when work finishes.");
      await onReconnect();
    } catch (error) {
      const f = plainFailure(error, "The app could not do that. Press Reconnect to check its state.");
      say(f.text, true, f.raw);
    }
    finally { setBusy(false); }
  }
  const running = connected && !status.quit_pending;
  const problems = status.checks.filter(c => c.status !== "ok");
  const rawLines = [
    ...(raw !== null ? [raw] : []),
    ...problems.map(c => `${c.capability}: ${c.message}`),
    ...jobs.map(j => `${j.kind}: ${j.current}, ${j.status}`),
    ...(more ? [`Install id: ${status.install_id}`] : []),
  ];
  return <section aria-label="App controls" className="app-strip" onKeyDown={e => {
    if (e.key === "Escape" && menu) { setMenu(false); quit.current?.focus(); }
  }}>
    <div className="app-strip-bar">
      <span className={`ui-status-dot ${running ? "ok" : "warn"}`} aria-hidden="true" />
      <span className="app-strip-state">{!connected ? "Not connected" : status.quit_pending ? "Quitting when work finishes" : "Running"}</span>
      <span className="app-strip-menu-wrap" ref={wrap}>
        <button type="button" className="secondary-button" aria-expanded={menu} ref={quit}
                onClick={() => setMenu(m => !m)}>Quit</button>
        {menu && <div role="group" aria-label="Quit choices" className="app-strip-menu">
          {jobs.length > 0 && <ul className="app-strip-jobs" aria-label="Active work">
            {jobs.map(j => <li key={j.job_id}>{jobWord(j.kind)}</li>)}
          </ul>}
          <button type="button" className="ui-quiet app-strip-item" disabled={busy}
                  onClick={() => { void control("stop"); }}>Quit now</button>
          <button type="button" className="ui-quiet app-strip-item" disabled={busy}
                  onClick={() => { void control("when_finished"); }}>Quit when the current job finishes</button>
          <button type="button" className="ui-quiet app-strip-item" disabled={busy}
                  onClick={() => { void control("keep"); }}>Keep running</button>
          <p className="app-strip-note">Closing this tab does not stop the app.</p>
        </div>}
      </span>
      <button type="button" className="ui-quiet" aria-expanded={more} onClick={() => setMore(m => !m)}>More</button>
    </div>
    <div className="app-strip-extra">
    {problems.length > 0 && <div className="app-strip-alerts">
      <div role="alert"><Notice>{problems.length === 1 ? "One part of the app is not working." : "Some parts of the app are not working."}{" "}
        Open More, then Details, for the technical text.</Notice></div>
    </div>}
    {more && <div className="app-strip-more">
      <div className="compare-row">
        <button type="button" className="secondary-button" onClick={reconnect}>
          Reconnect</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => {
          void appControl(status, "open-log", {}).then(() => say("Log opened."), () => say("Could not open app log.", true));
        }}>Open log</button>
      </div>
      {rawLines.length > 0 && <Disclosure summary="Details">
        <ul className="compare-plain-list">{rawLines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </Disclosure>}
    </div>}
    <p role="status" className={message === "" || failed ? "compare-sr-only" : "compare-help"}>{failed ? "" : message}</p>
    {problem !== "" && <ErrorBox message={problem} />}
    {failed && message !== "" && <ErrorBox message={message} />}
    {lost && <div className="compare-row">
      <button type="button" className="secondary-button" onClick={reconnect}>Reconnect</button>
    </div>}
    </div>
  </section>;
}

function ConnectedApp() {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [error, setError] = useState("");
  const quitAccepted = useRef(false);
  const lastQuitPending = useRef(false);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const fresh = await fetchAppStatus();
        if (!disposed) { lastQuitPending.current = fresh.quit_pending; setStatus(fresh); setError(""); }
      } catch { if (!disposed) setError(quitAccepted.current || lastQuitPending.current ? STOPPED_TEXT : LOST_TEXT); }
      if (!disposed) timer = setTimeout(() => { void refresh(); }, 2000);
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); };
  }, []);
  async function reconnect() {
    try { const fresh = await fetchAppStatus(); lastQuitPending.current = fresh.quit_pending; setStatus(fresh); setError(""); }
    catch { setError(quitAccepted.current || lastQuitPending.current ? STOPPED_TEXT : LOST_TEXT); }
  }
  return <>
    {status && <AppControls status={status} onReconnect={reconnect} connected={error === ""} problem={error}
                            onQuitAccepted={() => { quitAccepted.current = true; }} />}
    {error && !status && <div className="app-strip">
      <div className="app-strip-bar"><span className="ui-status-dot warn" aria-hidden="true" /><span className="app-strip-state">Not connected</span></div>
      <div className="app-strip-extra"><ErrorBox message={error} /></div>
    </div>}
  </>;
}

export function AppConnection({ enabled = import.meta.env.PROD }: { enabled?: boolean }) {
  return enabled ? <ConnectedApp /> : null;
}
