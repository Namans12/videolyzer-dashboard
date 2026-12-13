// @ts-expect-error Node APIs are used only by the test emitter, outside browser types.
import { mkdtempSync } from "node:fs";
// @ts-expect-error Node APIs are used only by the test emitter, outside browser types.
import { resolve } from "node:path";
// @ts-expect-error Node APIs are used only by the test emitter, outside browser types.
import { execFileSync } from "node:child_process";
// @ts-expect-error Node APIs are used only by the test emitter, outside browser types.
import process from "node:process";
import { act } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppConnection, AppControls } from "./AppControls";
import { AppFooter } from "./AppFooter";
import { parseAppStatus } from "./api";

const scratch = mkdtempSync(resolve(process.env.VIDEOLYZER_DATA_ROOT!, "../status-emitter-"));
const env = { ...process.env, VIDEOSUITE_SETTINGS: resolve(scratch, "settings.json"),
  VIDEOSUITE_CALIBRATION: resolve(scratch, "calibration.json"), VC_CACHE_DIR: resolve(scratch, "cache"),
  VIDEOLYZER_DATA_ROOT: resolve(scratch, "app"), TORCH_HOME: resolve(scratch, "torch"),
  HF_HOME: resolve(scratch, "hf"), CLIP_CACHE_DIR: resolve(scratch, "clip") };
const emitted = execFileSync(resolve(".venv/Scripts/python.exe"), ["-B", "tests/test_app_routes.py"], { env, encoding: "utf8", windowsHide: true });
function actualStatus() { return parseAppStatus(JSON.parse(emitted)); }
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Quit" }));
const openMore = () => fireEvent.click(screen.getByRole("button", { name: "More" }));

it("shows a slim bar with Running, a Quit popover and the actual legacy census as plain words", () => {
  render(<AppControls status={actualStatus()} onReconnect={vi.fn()} />);
  expect(screen.getByText("Running")).toBeVisible();
  expect(screen.queryByRole("group", { name: "Quit choices" })).toBeNull();
  openMenu();
  expect(screen.queryByRole("menu")).toBeNull();
  const menu = screen.getByRole("group", { name: "Quit choices" });
  for (const word of ["Comparing", "Analyzing files", "Reading a magnet link", "Calibrating the TV"]) {
    expect(within(menu).getByText(word)).toBeVisible();
  }
  expect(screen.queryByText(/suite:|calibrate-build|magnet:/)).toBeNull();
  expect(within(menu).getAllByRole("button").map(b => b.textContent))
    .toEqual(["Quit now", "Quit when the current job finishes", "Keep running"]);
  expect(screen.queryByText(/Install id/)).toBeNull();
  openMore();
  // the install id is a raw id: it sits inside the closed Details, never in the open panel
  expect(screen.getByText(`Install id: ${actualStatus().install_id}`)).not.toBeVisible();
  for (const name of ["Reconnect", "Open log"]) expect(screen.getByRole("button", { name })).toBeVisible();
  // the engine's own job lines are only under "Details" inside More
  expect(screen.getByText("Details").closest("details")).not.toHaveAttribute("open");
  for (const kind of ["suite", "path", "magnet", "calibrate-build"]) expect(screen.getByText(new RegExp(`${kind}:`))).toBeInTheDocument();
});

it("closes the Quit popover with Escape and gives the focus back to Quit", () => {
  render(<AppControls status={actualStatus()} onReconnect={vi.fn()} />);
  openMenu();
  const first = screen.getByRole("button", { name: "Quit now" });
  first.focus();
  fireEvent.keyDown(first, { key: "Escape" });
  expect(screen.queryByRole("group", { name: "Quit choices" })).toBeNull();
  expect(screen.getByRole("button", { name: "Quit" })).toHaveFocus();
});

it("closes the Quit popover when the owner clicks somewhere else", () => {
  render(<div><p>elsewhere</p><AppControls status={actualStatus()} onReconnect={vi.fn()} /></div>);
  openMenu();
  fireEvent.mouseDown(screen.getByText("Quit now"));
  expect(screen.getByRole("group", { name: "Quit choices" })).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByText("elsewhere"));
  expect(screen.queryByRole("group", { name: "Quit choices" })).toBeNull();
});

it("shows a visible Reconnect button next to the message when the job connection is lost", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
  const reconnect = vi.fn();
  render(<AppControls status={actualStatus()} onReconnect={reconnect} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
  expect(screen.getByRole("alert")).toHaveTextContent("Job connection lost. Reconnect to retry.");
  expect(screen.queryByRole("button", { name: "Open log" })).toBeNull();       // More is still closed
  fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  expect(reconnect).toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();
});

it("never shows the browser's own error text, only a plain sentence, with the raw text under Details in More", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("/job/")) return { ok: true, status: 200, json: async () => ({ status: "running" }) };
    throw new TypeError("Failed to fetch");
  }));
  render(<AppControls status={actualStatus()} onReconnect={vi.fn()} />);
  openMenu();
  fireEvent.click(screen.getByRole("button", { name: "Keep running" }));
  await act(async () => {});
  expect(screen.getByRole("alert")).toHaveTextContent("The app is not answering.");
  expect(document.body).not.toHaveTextContent("Failed to fetch");
  openMore();
  expect(screen.getByText("Failed to fetch").closest("details")).not.toBeNull();
});

it("shows startup warnings as one plain sentence; the technical text is under Details in More", () => {
  const status = { ...actualStatus(), checks: [
    { id: "suite", status: "missing" as const, message: "VideoSuite missing at C:\\Users\\x\\suite.exe", capability: "compare" },
  ] };
  render(<AppControls status={status} onReconnect={vi.fn()} />);
  expect(screen.getByRole("alert")).toHaveTextContent("One part of the app is not working.");
  expect(document.body).not.toHaveTextContent("suite.exe");
  openMore();
  expect(screen.getByText(/suite\.exe/).closest("details")).not.toBeNull();
});

it("says Not connected when the connection is lost", () => {
  render(<AppControls status={actualStatus()} onReconnect={vi.fn()} connected={false} />);
  expect(screen.getByText("Not connected")).toBeVisible();
  expect(screen.queryByText("Running")).toBeNull();
});

it.each(["done", "error", "cancelled", "gone"])("reconnects active IDs and stops polling at %s", async outcome => {
  vi.useFakeTimers();
  const status = actualStatus();
  const fetcher = vi.fn(async () => ({ ok: outcome !== "gone", status: outcome === "gone" ? 404 : 200,
    json: async () => ({ status: outcome }) }));
  vi.stubGlobal("fetch", fetcher);
  const reconnect = vi.fn();
  render(<AppControls status={status} onReconnect={reconnect} />);
  openMenu();
  openMore();
  fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(reconnect).toHaveBeenCalled();
  expect(fetcher.mock.calls.length).toBe(status.active_jobs.length);
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(fetcher.mock.calls.length).toBe(status.active_jobs.length);
  expect(screen.getAllByText(new RegExp(`, ${outcome}$`))).toHaveLength(status.active_jobs.length);
});

it("unmount and browser unload never request cancellation or Quit", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: "running" }) }));
  vi.stubGlobal("fetch", fetcher);
  const { unmount } = render(<AppControls status={actualStatus()} onReconnect={vi.fn()} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  unmount();
  window.dispatchEvent(new Event("beforeunload"));
  window.dispatchEvent(new Event("unload"));
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(fetcher.mock.calls.length).toBe(actualStatus().active_jobs.length);
});

it("keeps the launch token in memory and sends JSON only on explicit controls", async () => {
  const status = actualStatus();
  const calls: [string, RequestInit | undefined][] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    return { ok: true, status: 200, json: async () => url.endsWith("bootstrap")
      ? { token: "private-token", session_id: status.session_id }
      : { accepted: true, quit_pending: false, active_jobs: status.active_jobs } };
  }));
  render(<AppControls status={status} onReconnect={vi.fn()} />);
  openMenu();
  fireEvent.click(screen.getByRole("button", { name: "Keep running" }));
  await act(async () => {});
  const controls = calls.filter(c => c[0].startsWith("/app/"));
  expect(controls.map(c => c[0])).toEqual(["/app/bootstrap", "/app/quit"]);
  expect(controls[1][1]?.body).toBe(JSON.stringify({ mode: "keep" }));
  expect(controls[1][1]?.headers).toMatchObject({ "Content-Type": "application/json", "X-VideoSuite-Token": "private-token" });
  expect(JSON.stringify(localStorage)).not.toContain("private-token");
  expect(JSON.stringify(sessionStorage)).not.toContain("private-token");
});

// Last on purpose: the launch token is kept in module memory, and the test above needs a fresh bootstrap.
it.each([["Quit now", "stop"], ["Quit when the current job finishes", "when_finished"], ["Keep running", "keep"]])(
  "the Quit menu item %s sends the %s quit mode", async (name, mode) => {
    const status = actualStatus();
    const calls: [string, RequestInit | undefined][] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return { ok: true, status: 200, json: async () => url.endsWith("bootstrap")
        ? { token: "t", session_id: status.session_id } : { accepted: true, quit_pending: false, active_jobs: status.active_jobs } };
    }));
    render(<AppControls status={status} onReconnect={vi.fn()} />);
    openMenu();
    fireEvent.click(screen.getByRole("button", { name }));
    await act(async () => {});
    const quit = calls.find(c => c[0] === "/app/quit");
    expect(quit?.[1]?.body).toBe(JSON.stringify({ mode }));
    expect(screen.queryByRole("group", { name: "Quit choices" })).toBeNull();
  });

it("says the app has stopped (not that the connection broke) after an accepted Quit now", async () => {
  const status = actualStatus();
  let stopped = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/app/status")) {
      if (stopped) throw new TypeError("Failed to fetch");
      return { ok: true, status: 200, json: async () => JSON.parse(emitted) };
    }
    if (url.endsWith("bootstrap")) return { ok: true, status: 200, json: async () => ({ token: "t", session_id: status.session_id }) };
    if (url.endsWith("/app/quit")) { stopped = true; return { ok: true, status: 200, json: async () => ({ accepted: true, quit_pending: false, active_jobs: [] }) }; }
    return { ok: true, status: 200, json: async () => ({ accepted: true, quit_pending: false, active_jobs: [] }) };
  }));
  render(<AppConnection enabled />);
  await act(async () => {});
  openMenu();
  fireEvent.click(screen.getByRole("button", { name: "Quit now" }));
  await act(async () => {});
  expect(screen.getByText("The app has stopped. Reopen the shortcut to use it again.")).toBeInTheDocument();
  expect(screen.queryByText(/App connection lost/)).toBeNull();
  expect(screen.queryByText(/Stopping owned work/)).toBeNull();
});

it("lives in the footer bar and its Quit menu still opens", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => JSON.parse(emitted) })));
  render(<AppFooter enabled />);
  await act(async () => {});
  const footer = screen.getByRole("contentinfo");
  expect(within(footer).getByRole("region", { name: "App controls" })).toBeVisible();
  expect(within(footer).getByText("Running")).toBeVisible();
  fireEvent.click(within(footer).getByRole("button", { name: "Quit" }));
  expect(within(footer).getByRole("group", { name: "Quit choices" })).toBeVisible();
});

it("draws no footer at all when the controls are off and there is nothing to put in it", () => {
  const { container, rerender } = render(<AppFooter enabled={false} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<AppFooter enabled={false} left={<button type="button" className="ui-quiet">Pause animation</button>} />);
  expect(within(screen.getByRole("contentinfo")).getByRole("button", { name: "Pause animation" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "App controls" })).toBeNull();
});
