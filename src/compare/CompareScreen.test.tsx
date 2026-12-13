import { act } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CompareScreen } from "./CompareScreen";
import { API } from "../suite/config";
import { bodyOf, callsTo, installFetch, jsonResponse, unexpectedFetch } from "../suite/testing/fetchMock";
import type { FetchHandler } from "../suite/testing/fetchMock";
import { devicesDoc, versionInfo, versionInfo07 } from "../suite/testing/fixtures";
import { BAD_JOB_RESPONSE_TEXT } from "../suite/messages";
import {
  changedSettings, localFullBoth, localJustPlayerAlternatives, magnetQuickOverall, magnetSelectionRequired, publicSnapshotsHttp,
} from "./testing/fixtures";
import type { Json } from "./testing/fixtures";

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

/** The screen's own reads (version, devices, runs list) plus a test-specific handler for everything else. */
function backend(runs: unknown[], extra: FetchHandler = (url) => unexpectedFetch(url), version = versionInfo07()) {
  return installFetch((url, init) => {
    if (url === `${API}/suite/version`) return jsonResponse(200, version);
    if (url === `${API}/suite/devices`) return jsonResponse(200, devicesDoc());
    if (url === `${API}/comparison/runs` && init?.method !== "POST") return jsonResponse(200, { runs });
    return extra(url, init);
  });
}
const checked = (name: RegExp | string) => screen.getByRole("radio", { name });
const THREE = "D:\\Movies\\A.mkv\nD:\\Movies\\B.mkv\nD:\\Movies\\C.mkv";
const pathsBox = () => screen.getByRole("textbox", { name: /Video files on this computer/ });
const announcer = () => screen.getByRole("status", { name: "Comparison status" });

const OPENSSL_TEXT = "Magnet links are unavailable on this PC (OpenSSL 1.1 files not found); file comparison still works";
/** A failed planning job from the real magnet run snapshot and the real plan job: the run ends `error` with no
 *  RunResult and the job carries the backend's own message (comparison_runs.plan_run). */
function failedPlanning(): { failedRun: Json; failedJob: Json; jobId: string } {
  const run = magnetQuickOverall().run as Json;
  const jobId = "00000000000000000000000000000009";
  const failedRun: Json = { ...run, stage: "error", job_id: jobId };
  const planJob = publicSnapshotsHttp().plan_job as Json;
  const failedJob: Json = {
    ...planJob, status: "error", error: OPENSSL_TEXT, error_kind: "magnet_unavailable",
    events: [{ msg: `Error: ${OPENSSL_TEXT}`, ts: 1700000000 }], run: failedRun,
  };
  return { failedRun, failedJob, jobId };
}

describe("CompareScreen", () => {
  it("defaults Both TV and Quick magnets or Full files without hidden prior choices", async () => {
    backend([]);
    const first = render(<CompareScreen />);
    await tick();
    expect(checked("Downloaded files")).toBeChecked();
    expect(checked(/^Both/)).toBeChecked();
    expect(checked(/^Full/)).toBeChecked();
    expect(checked(/Sony Bravia 8 II \(TV\)/)).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Player" })).toHaveValue("builtin_usb");
    fireEvent.click(checked("Magnet links"));
    expect(checked(/^Quick/)).toBeChecked();
    expect(checked(/^Full/)).toBeDisabled();
    fireEvent.click(checked(/ASUS Vivobook/));
    fireEvent.click(checked(/^Best overall/));
    fireEvent.click(checked("Downloaded files"));
    expect(checked(/^Full/)).toBeChecked();
    first.unmount();

    // a fresh screen never inherits the previous choices (nothing is stored in the browser)
    backend([]);
    render(<CompareScreen />);
    await tick();
    expect(checked(/^Both/)).toBeChecked();
    expect(checked(/Sony Bravia 8 II \(TV\)/)).toBeChecked();
    expect(localStorage.length).toBe(0);
  });

  it("keeps a completed run's frozen choices while the form is refilled from the run's own request", async () => {
    const detail = localJustPlayerAlternatives();
    backend([detail.run], (url) => url === `${API}/comparison/runs/run-0001` ? jsonResponse(200, detail) : unexpectedFetch(url));
    render(<CompareScreen />);
    await tick();
    const frozen = screen.getByText("Settings used").closest("details")!;
    expect(frozen).not.toHaveAttribute("open");
    expect(frozen).toHaveTextContent("Both");
    expect(frozen).toHaveTextContent("Quick");
    expect(frozen).not.toHaveTextContent("metadata");
    expect(frozen).toHaveTextContent("English");
    expect(frozen).not.toHaveTextContent("unknown if not set");
    expect(frozen).toHaveTextContent("Sony Bravia 8 II (TV)");
    expect(frozen).toHaveTextContent("Just Player");
    expect(frozen).toHaveTextContent("with the other players as alternatives");
    expect(checked(/^Quick/)).toBeChecked();                // after a reload the form shows the run's own choices
    fireEvent.click(checked(/^Best overall/));
    expect(frozen).toHaveTextContent("Both");
  });

  it("shows the honest result of a reconnected run with the chosen player first", async () => {
    const detail = localJustPlayerAlternatives();
    backend([detail.run], (url) => url === `${API}/comparison/runs/run-0001` ? jsonResponse(200, detail) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("region", { name: "Answer" })).toHaveTextContent("Estimate from file details");
    const players = screen.getByText("Every player on your TV").closest("details")!;
    expect(within(players).getAllByRole("region")[0]).toHaveAccessibleName("Your player: Just Player on the TV (ExoPlayer based)");
    expect(screen.getByRole("table", { name: "File details of every version" })).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
    // the inputs are empty after a reload: the "add files first" hint is not shown under the restored answer
    expect(screen.queryByText(/Add 2 to 50 different video files first/)).not.toBeInTheDocument();
  });

  /** Plans three files and lets `onStart` answer the Start request. */
  async function planThree(onStart: (init: RequestInit | undefined) => Response | Promise<Response>, runs: (confirmed: boolean) => unknown) {
    const http = publicSnapshotsHttp();
    const pending = { run: (http.plan_job as Json).run, result: null };
    let confirmed = false;
    const fetch = backend([], (url, init) => {
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: "plan-job", run_id: "run-0001" });
      if (url === `${API}/job/plan-job`) return jsonResponse(200, http.plan_job);
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, confirmed ? runs(true) : pending);
      if (url === `${API}/comparison/runs` && init?.method === "POST") { confirmed = true; return onStart(init); }
      if (url === `${API}/comparison/runs/run-0001/cancel`) return jsonResponse(200, { run_id: "run-0001", stage: "cancelled" });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    return { fetch, http };
  }

  it("explains a refused Start after a file or settings change in plain words, without the generic problem card", async () => {
    const http = publicSnapshotsHttp();
    const errored = { run: { ...((http.plan_job as Json).run as Json), stage: "error", job_id: null }, result: null };
    await planThree(() => jsonResponse(409, { detail: "A file changed after planning; plan the run again." }), () => errored);
    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    await tick(); await tick();
    expect(screen.getByText("A file changed after you checked it. Check the files again.")).toBeInTheDocument();
    expect(screen.queryByText(/busy with another job/)).toBeNull();
    expect(screen.queryByText("Stopped with a problem")).toBeNull();
    expect(screen.queryByText(/no longer has the details/)).toBeNull();
    expect(screen.getByRole("button", { name: "New comparison" })).toBeEnabled();
  });

  it("explains a refused Start after a settings change, and keeps the busy words for a really busy app", async () => {
    const http = publicSnapshotsHttp();
    const errored = { run: { ...((http.plan_job as Json).run as Json), stage: "error", job_id: null }, result: null };
    await planThree(() => jsonResponse(409, { detail: "VideoSuite settings or device rules changed after planning; plan the run again." }), () => errored);
    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    await tick(); await tick();
    expect(screen.getByText("The settings changed after you checked. Check the files again.")).toBeInTheDocument();
    expect(screen.queryByText(/busy with another job/)).toBeNull();
  });

  it("leaves the stale stage when the run is gone: no progress card and a working New comparison button", async () => {
    const http = publicSnapshotsHttp();
    const running = { run: { ...((http.plan_job as Json).run as Json), stage: "facts", job_id: "run-job" }, result: null };
    const fetch = backend([running.run], (url) => {
      if (url === `${API}/comparison/runs/run-0001`) return running.run && callsTo(fetch, "/job/run-job").length > 0
        ? jsonResponse(404, { detail: "Run not found." }) : jsonResponse(200, running);
      if (url === `${API}/job/run-job`) return jsonResponse(404, { detail: "Job not found." });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 4; i += 1) await tick(10);
    expect(screen.getAllByText(/no longer known to the app/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.queryByText("Reading the versions")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New comparison" }));
    await tick();
    expect(screen.queryByText(/no longer known to the app/)).toBeNull();
  });

  it("offers Check again when the engine notice is shown and asks the engine again", async () => {
    let calls = 0;
    installFetch((url, init) => {
      if (url === `${API}/suite/version`) { calls += 1; return calls === 1 ? jsonResponse(500, { detail: "x" }) : jsonResponse(200, versionInfo07()); }
      if (url === `${API}/suite/devices`) return jsonResponse(200, devicesDoc());
      if (url === `${API}/comparison/runs` && init?.method !== "POST") return jsonResponse(200, { runs: [] });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    await tick(10);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await tick(10);
    expect(calls).toBe(2);
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("shows the engine check as a quiet line, not a warning, while it loads", () => {
    installFetch((url) => (url === `${API}/comparison/runs` ? jsonResponse(200, { runs: [] }) : new Promise<Response>(() => undefined)));
    const { container } = render(<CompareScreen />);
    expect(screen.getByText("Checking the comparison engine\u2026")).toBeInTheDocument();
    expect(container.querySelector(".ui-notice")).toBeNull();
  });

  it("shows the backend's own sentence for a failed check of a plain kind", async () => {
    const { failedRun, failedJob, jobId } = failedPlanning();
    const job = { ...failedJob, error: "None of the files could be read.", error_kind: "no_files" };
    backend([failedRun], (url) => {
      if (url === `${API}/comparison/runs/${String(failedRun.run_id)}`) return jsonResponse(200, { run: failedRun, result: null });
      if (url === `${API}/job/${jobId}`) return jsonResponse(200, job);
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 4; i += 1) await tick(10);
    expect(screen.getAllByText("None of the files could be read.").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  });

  it("refills the form from a reconnected run's own request", async () => {
    const detail = localJustPlayerAlternatives();
    backend([detail.run], (url) => url === `${API}/comparison/runs/run-0001` ? jsonResponse(200, detail) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    const request = (detail.run as { request: { paths: string[] } }).request;
    expect(pathsBox()).toHaveValue(request.paths.join("\n"));
  });

  it("keeps Quick when switching to magnets and back to files", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    fireEvent.click(checked(/^Quick/));
    fireEvent.click(checked("Magnet links"));
    fireEvent.click(checked("Downloaded files"));
    expect(checked(/^Quick/)).toBeChecked();
  });

  it("shows the add-files hint when there is no answer and the list is empty", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    expect(screen.getByText("Add 2 to 50 different video files first.")).toBeInTheDocument();
  });

  it("never confirms stale plan or sends a second start on double click", async () => {
    const http = publicSnapshotsHttp();
    const pending = { run: (http.plan_job as Json).run, result: null };
    let confirmed = false;
    const fetch = backend([], (url, init) => {
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: "plan-job", run_id: "run-0001" });
      if (url === `${API}/job/plan-job`) return jsonResponse(200, http.plan_job);
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, confirmed ? http.detail : pending);
      if (url === `${API}/comparison/runs` && init?.method === "POST") {
        confirmed = true;
        return jsonResponse(200, { job_id: "run-job", run_id: "run-0001" });
      }
      if (url === `${API}/job/run-job`) return jsonResponse(200, http.run_job);
      if (url === `${API}/comparison/runs/run-0001/cancel`) return jsonResponse(200, { run_id: "run-0001", stage: "cancelled" });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    await tick();
    const paths = screen.getByRole("textbox", { name: /Video files on this computer/ });
    fireEvent.change(paths, { target: { value: "D:\\Movies\\A.mkv\nD:\\Movies\\B.mkv\nD:\\Movies\\C.mkv" } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    expect(bodyOf(fetch, "/comparison/plans")).toMatchObject({
      input_kind: "files", results: "both", depth: "full", device: "sony_bravia_8_ii", primary_player: "builtin_usb", player: "all",
    });
    const plan = screen.getByRole("region", { name: /can be compared/ });
    expect(plan).toHaveTextContent("The app's own rough estimate: about 45 minutes for 3 pair(s)");
    expect(plan).toHaveTextContent("3 of 3 files can be compared");
    expect(plan).not.toHaveTextContent("%");
    // the plan card's Start and Change versions are the actions: the big Check button is gone until the choices change
    expect(screen.queryByRole("button", { name: /^Check \d+ files$/ })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Also show the other players on this device as alternatives" })).toBeInTheDocument();

    // editing the inputs makes the shown plan stale: it can no longer be started
    fireEvent.change(paths, { target: { value: "D:\\Movies\\A.mkv\nD:\\Movies\\B.mkv" } });
    expect(screen.getByRole("button", { name: "Check 2 files" })).toBeEnabled();
    expect(screen.getByRole("button", { name: /^Start/ })).toBeDisabled();
    expect(screen.getByText("Your choices changed after this check. Check again before starting.")).toBeInTheDocument();
    fireEvent.change(paths, { target: { value: "D:\\Movies\\A.mkv\nD:\\Movies\\B.mkv\nD:\\Movies\\C.mkv" } });
    expect(screen.getByRole("button", { name: /^Start/ })).toBeDisabled();       // an edit back is still a new plan
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    expect(callsTo(fetch, "/comparison/plans")).toHaveLength(2);

    const start = screen.getByRole("button", { name: /^Start/ });
    expect(start).toBeEnabled();
    fireEvent.click(start);
    fireEvent.click(start);
    await tick();
    await tick();
    expect(callsTo(fetch, "/comparison/runs").filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    expect(screen.getByText("Settings used").closest("details")!).toHaveTextContent("Full");
  });

  it("asks for one explicit video file per multi-video magnet link and plans again with it", async () => {
    const selection = magnetSelectionRequired();
    const fetch = backend([selection.run], (url) => {
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, selection);
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: "plan-2", run_id: "run-0002" });
      if (url === `${API}/job/plan-2`) return jsonResponse(404, { detail: "Job not found." });
      if (url === `${API}/comparison/runs/run-0002`) return jsonResponse(404, { detail: "Run not found." });
      if (url === `${API}/comparison/runs/run-0001/cancel`) return jsonResponse(200, { run_id: "run-0001", stage: "cancelled" });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    const plan = screen.getByRole("region", { name: /Choose one video file/ });
    const again = within(plan).getByRole("button", { name: "Check again with these files" });
    expect(again).toBeDisabled();                       // nothing is picked automatically
    const group = within(plan).getByRole("radiogroup", { name: "Video file for link 1" });
    expect(within(group).getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual([
      expect.stringContaining("A.mkv"), expect.stringContaining("C.mkv"),
    ]);
    fireEvent.click(within(group).getByRole("radio", { name: /C\.mkv/ }));
    // any further link that also needs a choice (the backend fixture may list two links) gets its last entry
    const run = selection.run as { candidates: Array<{ uri: string; status: string; entries?: Array<{ index: number }> }>;
                                   request: { magnets: Json[] } };
    const picks = new Map<string, number>([["magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567", 2]]);
    run.candidates.filter((c) => c.status === "selection_required").forEach((c, i) => {
      if (i === 0) return;
      const radios = within(within(plan).getByRole("radiogroup", { name: `Video file for link ${i + 1}` })).getAllByRole("radio");
      fireEvent.click(radios[radios.length - 1]);
      picks.set(c.uri, c.entries![c.entries!.length - 1].index);
    });
    fireEvent.click(again);
    await tick(10);
    const body = bodyOf(fetch, "/comparison/plans") as Json;
    expect(body.magnets).toEqual(run.request.magnets.map((m) => (picks.has(m.uri as string)
      ? { ...m, file_index: picks.get(m.uri as string) } : m)));
    expect(callsTo(fetch, "/comparison/runs/run-0001/cancel")).toHaveLength(1);   // its own old plan, before re-planning
    expect(body).toMatchObject({ input_kind: "magnets", depth: "quick", results: "overall" });
  });

  it("explains a missing or too-old suite with the compatible-update hint and blocks planning", async () => {
    backend([], (url) => unexpectedFetch(url), versionInfo({ status: "ok", tool_version: "0.6.0" }));
    render(<CompareScreen />);
    await tick();
    expect(screen.getByRole("status", { name: "Comparison engine" })).toHaveTextContent("needs a newer comparison engine");
    expect(screen.getByRole("button", { name: "Check files" })).toBeDisabled();
  });

  it("shows a failed check in plain words with the server's own message, also after a reload", async () => {
    const { failedRun, failedJob, jobId } = failedPlanning();
    const runs: unknown[] = [];
    const extra: FetchHandler = (url) => {
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: jobId, run_id: failedRun.run_id });
      if (url === `${API}/job/${jobId}`) return jsonResponse(200, failedJob);
      if (url === `${API}/comparison/runs/${String(failedRun.run_id)}`) return jsonResponse(200, { run: failedRun, result: null });
      return unexpectedFetch(url);
    };
    backend(runs, extra);
    const first = render(<CompareScreen />);
    await tick();
    fireEvent.click(checked("Magnet links"));
    fireEvent.change(screen.getByRole("textbox", { name: /Magnet links/ }), { target: {
      value: `magnet:?xt=urn:btih:${"1".repeat(40)} magnet:?xt=urn:btih:${"2".repeat(40)}` } });
    const check = screen.getByRole("button", { name: "Check 2 links" });
    check.focus();
    fireEvent.click(check);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("alert")).toHaveTextContent(OPENSSL_TEXT);
    expect(screen.getByRole("heading", { name: "Stopped with a problem" })).toHaveFocus();
    expect(announcer()).toHaveTextContent("Stopped with a problem");
    fireEvent.click(screen.getByRole("button", { name: "New comparison" }));
    await tick();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { name: "What are you comparing?" })).toHaveFocus();
    first.unmount();

    // after a reload the failed check is found again and its message is read from its job
    runs.push(failedRun);
    backend(runs, extra);
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("alert")).toHaveTextContent(OPENSSL_TEXT);
    expect(screen.getByRole("button", { name: "New comparison" })).toBeEnabled();
    expect(document.activeElement).toBe(document.body);         // a reload never moves focus by itself
  });

  it("refuses a malformed result with a clear message instead of crashing", async () => {
    const full = localFullBoth();
    const devices = ((full.result as Json).device as Json).devices as Json;
    (((devices[Object.keys(devices)[0]] as Json).ranking as Json[])[0]).device_score = "invalid";
    const runId = String((full.run as Json).run_id);
    backend([full.run], (url) => url === `${API}/comparison/runs/${runId}` ? jsonResponse(200, full) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("alert")).toHaveTextContent(BAD_JOB_RESPONSE_TEXT);
    expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  });

  it("states the pairs that will run and the submitted set without contradicting itself", async () => {
    const http = publicSnapshotsHttp();
    const planJob = http.plan_job as Json;
    const run = planJob.run as Json;
    Object.assign((run.candidates as Json[])[2], { status: "unreadable", record_id: null, reason: "could not be probed" });
    run.estimate = { pairs: 1, minutes: 15 };
    backend([], (url) => {
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: "plan-job", run_id: "run-0001" });
      if (url === `${API}/job/plan-job`) return jsonResponse(200, planJob);
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, { run, result: null });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    const plan = screen.getByRole("region", { name: /can be compared/ });
    expect(plan).toHaveTextContent("2 of 3 files can be compared");
    expect(plan).toHaveTextContent("about 15 minutes for 1 pair(s)");
    expect(plan).toHaveTextContent("Comparisons that will run: 1 (every pair of the 2 readable versions)");
    expect(plan).toHaveTextContent("Versions submitted: 3, which would make 3 possible pairs");
    expect(plan).not.toHaveTextContent("pair(s) for all");
  });

  it("clears an earlier error as soon as the inputs change", async () => {
    backend([], (url) => url === `${API}/comparison/plans` ? jsonResponse(404, { detail: "path not found" }) : unexpectedFetch(url));
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("Not found");
    fireEvent.change(pathsBox(), { target: { value: "D:\\Movies\\A.mkv\nD:\\Movies\\B.mkv" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not carry a run's USB file system or audio output into the next comparison", async () => {
    const detail = localJustPlayerAlternatives();
    backend([detail.run], (url) => url === `${API}/comparison/runs/run-0001` ? jsonResponse(200, detail) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    fireEvent.change(screen.getByRole("combobox", { name: "USB file system" }), { target: { value: "fat32" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Audio output" }), { target: { value: "soundbar" } });
    fireEvent.click(checked(/ASUS Vivobook/));
    expect(screen.getByRole("combobox", { name: "USB file system" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Audio output" })).toHaveValue("");
    fireEvent.click(checked(/Sony Bravia 8 II \(TV\)/));
    fireEvent.change(screen.getByRole("combobox", { name: "Audio output" }), { target: { value: "soundbar" } });
    fireEvent.click(screen.getByRole("button", { name: "New comparison" }));
    await tick();
    expect(screen.getByRole("combobox", { name: "Audio output" })).toHaveValue("");
  });

  it("offers to discard an older never-started plan while showing the newest finished run", async () => {
    const done = localJustPlayerAlternatives();
    const oldPlan = { ...((publicSnapshotsHttp().plan_job as Json).run as Json), run_id: "run-0000" };
    const fetch = backend([done.run, oldPlan], (url) => {
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, done);
      if (url === `${API}/comparison/runs/run-0000/cancel`) return jsonResponse(200, { run_id: "run-0000", stage: "cancelled" });
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("region", { name: "Answer" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /can be compared/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard the earlier unstarted check" }));
    await tick();
    expect(callsTo(fetch, "/comparison/runs/run-0000/cancel")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Discard the earlier unstarted check" })).toBeNull();
  });

  it("announces each step politely and moves focus to the new step after Check, Start and Cancel", async () => {
    const http = publicSnapshotsHttp();
    const planJob = http.plan_job as Json;
    const runJob = http.run_job as Json;
    const jobId = String((runJob.run as Json).job_id);
    const line = "[1/3] A.mkv vs B.mkv: started (accurate)";
    const runningRun = { ...(runJob.run as Json), stage: "pixels" };
    const runningJob = { ...runJob, status: "running", results: null, current: line, run: runningRun,
                         events: [{ msg: line, ts: 1700000000 }] };
    const cancelledRun = { ...(runJob.run as Json), stage: "cancelled" };
    const cancelledJob = { ...runJob, status: "cancelled", results: null, error: null, error_kind: null, run: cancelledRun };
    let phase: "pending" | "running" | "cancelled" = "pending";
    backend([], (url, init) => {
      if (url === `${API}/comparison/plans`) return jsonResponse(200, { job_id: "plan-job", run_id: "run-0001" });
      if (url === `${API}/job/plan-job`) return jsonResponse(200, planJob);
      if (url === `${API}/comparison/runs/run-0001`) {
        return jsonResponse(200, { run: phase === "pending" ? planJob.run : phase === "running" ? runningRun : cancelledRun, result: null });
      }
      if (url === `${API}/comparison/runs` && init?.method === "POST") { phase = "running"; return jsonResponse(200, { job_id: jobId, run_id: "run-0001" }); }
      if (url === `${API}/job/${jobId}`) return jsonResponse(200, phase === "running" ? runningJob : cancelledJob);
      if (url === `${API}/job/${jobId}/cancel`) { phase = "cancelled"; return jsonResponse(200, { ok: true }); }
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    await tick();
    expect(announcer()).toHaveTextContent("");
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    const check = screen.getByRole("button", { name: "Check 3 files" });
    check.focus();
    fireEvent.click(check);
    for (let i = 0; i < 2; i += 1) await tick(10);
    expect(screen.getByRole("heading", { name: "3 of 3 files can be compared" })).toHaveFocus();
    expect(announcer()).toHaveTextContent("Plan ready: 3 of 3 files can be compared. Press Start to begin.");

    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByRole("heading", { name: "Comparing the pictures" })).toHaveFocus();
    expect(announcer()).toHaveTextContent("Comparing the pictures");
    const log = screen.getByRole("log", { name: "Progress messages" });
    expect(log).toHaveTextContent(line);
    expect(log.closest("details")).not.toHaveAttribute("open");   // the log sits in a closed disclosure

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    for (let i = 0; i < 4; i += 1) await tick(3000);
    expect(screen.queryByRole("heading", { name: "Comparing the pictures" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Cancelled" })).toHaveFocus();
    expect(announcer()).toHaveTextContent("Cancelled");
    expect(document.activeElement).not.toBe(document.body);
  });

  it.each(["error", "done"])("keeps the complete Best overall answer when changed settings withheld only the device answer (stage %s)", async (stage) => {
    // Read the regenerated HTTP envelope unchanged: an error stage must not hide the independent Overall answer.
    const detail = changedSettings().run as Json;
    const result = detail.result as Json;
    expect((detail.run as Json).stage).toBe("error");
    expect((result.request as Json).results).toBe("both");
    expect(result.device).toBeNull();
    expect((result.coverage as Json).complete).toBe(true);
    const overall = result.overall as Json;
    // The error case uses the real file unchanged; done is derived only to prove the answer does not require success.
    if (stage === "done") {
      (detail.run as Json).stage = stage;
      (result.snapshot as Json).stage = stage;
    }
    const runId = String((detail.run as Json).run_id);
    backend([detail.run], (url) => url === `${API}/comparison/runs/${runId}` ? jsonResponse(200, detail) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    const top = (overall.quality as Json[]).find((q) => q.rank === 1)!;
    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(screen.getByRole("region", { name: "Best overall" })).getByRole("heading", { level: 2 })).toHaveTextContent(String(top.label));
    expect(answer).toHaveTextContent("The device answer was withheld because your settings or the device rules changed");
    expect(answer).toHaveTextContent("Run it again to get the device answer with the new rules");
    expect(screen.getByRole("region", { name: "Best for your TV" })).toHaveTextContent("No winner");
    const coverage = screen.getByRole("region", { name: "What is missing" });
    if (stage === "error") expect(coverage).toHaveTextContent("The Best overall answer is complete; only the device answer was withheld.");
    expect(coverage).not.toHaveTextContent("anything shown is partial");
  });

  it("names the Check button for what is being checked", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    expect(screen.getByRole("button", { name: "Check files" })).toBeInTheDocument();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    expect(screen.getByRole("button", { name: "Check 3 files" })).toBeInTheDocument();
    fireEvent.click(checked("Magnet links"));
    expect(screen.getByRole("button", { name: "Check links" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Check .*files/ })).toBeNull();
  });

  it("shows running progress text from the backend without inventing percentages or times", async () => {
    const http = publicSnapshotsHttp();
    const runJob = http.run_job as Json;
    const running = { ...runJob, status: "running", results: null, current: "[1/3] A.mkv vs B.mkv: started (accurate)",
                      run: { ...(runJob.run as Json), stage: "pixels" } };
    const fetch = backend([running.run], (url) => {
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, { run: running.run, result: null });
      if (url === `${API}/job/${String(runJob.run && (runJob.run as Json).job_id)}`) return jsonResponse(200, running);
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 4; i += 1) await tick(10);       // timers set during a tick run 1 ms later
    const progress = screen.getByRole("region", { name: "Comparing the pictures" });
    expect(progress).toHaveTextContent("Comparing pictures, pair 1 of 3.");
    expect(progress).toHaveTextContent(/Started (less than a minute|\d+ minutes?) ago\./);
    expect(screen.getByText("Show progress messages").closest("details")!).not.toHaveAttribute("open");
    expect(progress).not.toHaveTextContent("started (accurate)");
    expect(progress).toHaveTextContent("You can close this tab. The app keeps working; reopen the shortcut to see the answer.");
    expect(within(progress).queryByRole("progressbar")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(callsTo(fetch, `/job/${String((runJob.run as Json).job_id)}`).length).toBeGreaterThan(0);
  });

  it("counts a still-pending magnet as able to be compared at plan time", async () => {
    const detail = magnetQuickOverall();
    const run = detail.run as Json;
    const base = (run.candidates as Json[])[0];
    const statuses = ["pending", "pending", "failed"];
    run.stage = "awaiting_confirmation";
    run.candidates = statuses.map((status, i) => ({
      ...base, candidate_id: `c${i}`, status, record_id: null,
      uri: `magnet:?xt=urn:btih:${String(i + 1).repeat(40)}&dn=Film.${i}`, path: null,
      reason: status === "failed" ? "No one is sharing this torrent right now. Try again later or use another link." : null,
    }));
    run.estimate = null;
    backend([run], (url) => url === `${API}/comparison/runs/${String(run.run_id)}` ? jsonResponse(200, { run, result: null }) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    const plan = screen.getByRole("region", { name: "2 of 3 links can be compared" });
    const rows = within(plan).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Film 0");
    expect(rows[2]).toHaveTextContent("No one is sharing this torrent right now. Try again later or use another link.");
    expect(plan).not.toHaveTextContent("0 of");
    expect(within(plan).getByRole("button", { name: "Start" })).toBeEnabled();
    expect(within(plan).getByRole("button", { name: "Change versions" })).toBeEnabled();
  });

  it("shows an error as one friendly sentence with the raw text only under Details", async () => {
    backend([], (url) => url === `${API}/comparison/plans` ? jsonResponse(409, { detail: "job 5f1b0c is already running" }) : unexpectedFetch(url));
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    const box = screen.getByRole("alert");
    expect(within(box).getByText("The app is busy with another job. Wait for it to finish, then try again.").tagName).toBe("P");
    const details = box.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText(/job 5f1b0c is already running/)).toBeInTheDocument();
    expect(box.querySelector("p")!.textContent).not.toContain("5f1b0c");
  });

  it("hides device, player and conditions when Best overall is chosen", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    expect(screen.getByRole("radiogroup", { name: "Device" })).toBeInTheDocument();
    fireEvent.click(checked(/^Best overall/));
    expect(screen.queryByRole("radiogroup", { name: "Device" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Player" })).toBeNull();
    expect(screen.queryByText("Playback conditions")).toBeNull();
  });

  it("shows the page head with three steps and the current one marked", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    expect(screen.getByRole("heading", { level: 1, name: "Which version should I keep?" })).toBeInTheDocument();
    const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(steps.map((li) => li.textContent)).toEqual(["1Add versions", "2Check", "3Answer"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
  });

  /** A plan of three submitted versions with the given statuses, as the backend returns it at plan time. */
  function planOf(statuses: string[], reason: string | null): Json {
    const run = magnetQuickOverall().run as Json;
    const base = (run.candidates as Json[])[0];
    run.stage = "awaiting_confirmation";
    const uris = statuses.map((_, i) => `magnet:?xt=urn:btih:${String(i + 1).repeat(40)}&dn=Film.${i}`);
    run.candidates = statuses.map((status, i) => ({
      ...base, candidate_id: `c${i}`, status, record_id: null, uri: uris[i], path: null,
      reason: status === "unreadable" ? reason : null,
    }));
    run.request = { ...(run.request as Json), magnets: uris.map((uri) => ({ uri, file_index: null })) };
    run.estimate = null;
    return run;
  }
  const showPlan = async (run: Json) => {
    backend([run], (url) => url === `${API}/comparison/runs/${String(run.run_id)}` ? jsonResponse(200, { run, result: null }) : unexpectedFetch(url));
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    return screen.getByRole("region", { name: /can be compared/ });
  };

  it("writes an unreadable file as one proper sentence and says the best of the rest will be named", async () => {
    const plan = await showPlan(planOf(["pending", "pending", "unreadable"], "could not be read"));
    const rows = within(plan).getAllByRole("listitem");
    expect(rows[2]).toHaveTextContent("The app could not read this file. It will be left out.");
    expect(rows[2]).not.toHaveTextContent("could not be read It");
    expect(plan).toHaveTextContent("The best of the 2 that can be read will be named.");
    expect(plan).not.toHaveTextContent("no whole-set winner");
    expect(within(plan).getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("handles the newer backend wording and a missing reason", async () => {
    const plan = await showPlan(planOf(["pending", "unreadable", "unreadable"], null));
    const rows = within(plan).getAllByRole("listitem");
    expect(rows[1]).toHaveTextContent("The app could not read this version. It will be left out.");
  });

  it("disables Start with one plain sentence when fewer than 2 versions can be compared", async () => {
    const plan = await showPlan(planOf(["pending", "unreadable", "unreadable"], "The app could not read this file."));
    expect(within(plan).getByRole("button", { name: "Start" })).toBeDisabled();
    expect(plan).toHaveTextContent("Fewer than 2 versions can be compared. Add more versions and check again.");
    expect(within(plan).getByRole("button", { name: "Change versions" })).toBeEnabled();
  });

  it("folds the two input cards into one closed 'Your choices' line once a plan exists", async () => {
    await showPlan(planOf(["pending", "pending", "pending"], null));
    const summary = screen.getByText(/^Your choices:/);
    expect(summary).toHaveTextContent("Your choices: 3 links, Best overall, Quick");
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    // still mounted inside it
    expect(within(details).getByRole("radiogroup", { name: "Results" })).toBeInTheDocument();
    expect(within(details).getByRole("radiogroup", { name: "Depth" })).toBeInTheDocument();
  });

  it("shows the full input view again after Change versions", async () => {
    const run = planOf(["pending", "pending", "pending"], null);
    const cancelled = { ...run, stage: "cancelled" };
    let phase: "plan" | "cancelled" = "plan";
    backend([run], (url) => {
      if (url === `${API}/comparison/runs/${String(run.run_id)}`) return jsonResponse(200, { run: phase === "plan" ? run : cancelled, result: null });
      if (url === `${API}/comparison/runs/${String(run.run_id)}/cancel`) { phase = "cancelled"; return jsonResponse(200, { run_id: run.run_id, stage: "cancelled" }); }
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 3; i += 1) await tick(10);
    expect(screen.getByText(/^Your choices:/).closest("details")).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Change versions" }));
    for (let i = 0; i < 3; i += 1) await tick(10);
    // back to the filled form (the never-started plan is cancelled on the server), not a "Cancelled" card
    expect(screen.getByText("Your choices").closest("details")).toHaveAttribute("open");
    expect(screen.queryByText("Cancelled")).toBeNull();
    expect(screen.getByRole("button", { name: /^Check / })).toBeInTheDocument();
  });

  it("keeps raw engine lines out of the progress card and inside 'Show progress messages'", async () => {
    const http = publicSnapshotsHttp();
    const runJob = http.run_job as Json;
    const raw = "Metadata received: 'Film' \u2014 3 file(s)";
    const lines = ["Starting libtorrent session\u2026", "Fetching torrent metadata via DHT/peers\u2026", raw];
    const running = { ...runJob, status: "running", results: null, current: raw, events: lines.map((msg) => ({ msg, ts: 1700000000 })),
                      run: { ...(runJob.run as Json), stage: "facts" } };
    backend([running.run], (url) => {
      if (url === `${API}/comparison/runs/run-0001`) return jsonResponse(200, { run: running.run, result: null });
      if (url === `${API}/job/${String((runJob.run as Json).job_id)}`) return jsonResponse(200, running);
      return unexpectedFetch(url);
    });
    render(<CompareScreen />);
    for (let i = 0; i < 4; i += 1) await tick(10);
    const progress = screen.getByRole("region", { name: "Reading the versions" });
    for (const text of [/libtorrent/, /DHT/, /Metadata received/]) {
      const hits = within(progress).getAllByText(text);
      for (const hit of hits) expect(hit.closest("details")).not.toBeNull();
    }
    expect(progress.querySelector("details")).not.toHaveAttribute("open");
    expect(progress.querySelector(".compare-help")).not.toHaveTextContent(/libtorrent|DHT|Metadata/);
    expect(progress.querySelector("h2")).toHaveTextContent("Reading the versions");
  });

  it("says a typed path that does not exist could not be found", async () => {
    backend([], (url) => url === `${API}/comparison/plans` ? jsonResponse(404, { detail: "path not found" }) : unexpectedFetch(url));
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.click(screen.getByRole("button", { name: "Check 3 files" }));
    await tick();
    const box = screen.getByRole("alert");
    expect(box.querySelector("p")).toHaveTextContent("One of the files could not be found. Check the paths and try again.");
  });

  it("names every checkbox for screen readers", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    for (const box of screen.getAllByRole("checkbox")) expect(box).toHaveAccessibleName(/\S{3}/);
    expect(screen.getByRole("checkbox", { name: "Also show the other players on this device as alternatives" })).toBeChecked();
  });

  it("lets Check run for Best overall even when the hidden Language value is not valid", async () => {
    backend([]);
    render(<CompareScreen />);
    await tick();
    fireEvent.change(pathsBox(), { target: { value: THREE } });
    fireEvent.change(screen.getByLabelText("Audio and subtitle language"), { target: { value: "english" } });
    expect(screen.getByRole("button", { name: "Check 3 files" })).toBeDisabled();
    fireEvent.click(checked(/^Best overall/));
    expect(screen.getByRole("button", { name: "Check 3 files" })).toBeEnabled();
    expect(screen.queryByText("Language must be a code such as eng or pt-BR.")).toBeNull();
  });
});
