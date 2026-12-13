import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportPanel } from "./ReportPanel";
import { asRunDetail } from "./types";
import type { ReportRef } from "./types";
import { localFullBoth } from "./testing/fixtures";
import { API } from "../suite/config";
import { callsTo, installFetch, jsonResponse, unexpectedFetch } from "../suite/testing/fetchMock";

const reportsOf = () => asRunDetail(localFullBoth()).result!.reports;
async function sha256(text: string): Promise<string> {
  const { createHash } = await vi.importActual<{ createHash: (a: string) => { update: (t: string) => { digest: (e: string) => string } } }>("node:crypto");
  return createHash("sha256").update(text).digest("hex");
}

describe("ReportPanel", () => {
  it("lists only the run's registry reports with relative view and export links", () => {
    installFetch(unexpectedFetch);
    render(<ReportPanel reports={reportsOf()} />);
    const list = screen.getByRole("list", { name: "Reports" });
    const items = within(list).getAllByRole("listitem");
    // the visible title comes from the two version names; the file on disk keeps its own name
    expect(items.map((i) => i.querySelector(".compare-path")?.textContent)).toEqual(["A vs B", "A vs C", "B vs C"]);
    expect(items).toHaveLength(3);
    for (const link of within(list).getAllByRole("link", { name: /Export/ })) {
      expect(link.getAttribute("href")).toMatch(/^\/comparison\/runs\/run-0002\/reports\/[0-9a-f]+\?download=1$/);
      expect(link).toHaveAttribute("download", expect.stringMatching(/^[A-C]_vs_[A-C]_accurate_[0-9a-f]+\.json$/));
    }
    expect(document.body.innerHTML).not.toMatch(/file:|[A-Za-z]:\\/);
  });

  it("shows a JSON report as text after checking its hash, and refuses changed bytes", async () => {
    const [first, second] = reportsOf();
    const body = JSON.stringify({ verdict: "<script>alert(1)</script>", winner: "A.mkv" });
    const good: ReportRef = { ...first, sha256: await sha256(body) };      // test-only: hash of the bytes served below
    const fetch = installFetch((url) => {
      if (url === `${API}${good.url}` || url === `${API}${second.url}`) return jsonResponse(200, body);
      return unexpectedFetch(url);
    });
    render(<ReportPanel reports={[good, second]} />);
    fireEvent.click(screen.getByRole("button", { name: "View report A vs B" }));
    const viewer = await screen.findByRole("region", { name: "Report A vs B" });
    expect(await within(viewer).findByText(/"verdict": "<script>alert\(1\)<\/script>"/)).toBeInTheDocument();
    expect(viewer.querySelector("script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View report A vs C" }));
    const refused = await screen.findByRole("region", { name: "Report A vs C" });
    await waitFor(() => expect(refused).toHaveTextContent("This report changed after the run, so it is not shown."));
    expect(refused).not.toHaveTextContent("A.mkv");
    expect(callsTo(fetch, good.url)).toHaveLength(1);
  });

  it("opens an HTML report only in a sandboxed frame without scripts", () => {
    installFetch(unexpectedFetch);
    const html: ReportRef = { ...reportsOf()[0], kind: "html", name: "A_vs_B_accurate_f5fe396524.html" };
    render(<ReportPanel reports={[html]} />);
    fireEvent.click(screen.getByRole("button", { name: "View report A vs B" }));
    const frame = screen.getByTitle("Report A vs B");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("src")).toBe(`${API}${html.url}?download=0`);
    expect(frame).not.toHaveAttribute("srcdoc");
  });

  it("builds the title from the distinguishing part of the two version names", () => {
    const ref: ReportRef = { ...reportsOf()[0], kind: "html", name: "BYNDR_vs_Ben_The_Men_accurate_f5fe396524.html" };
    render(<ReportPanel reports={[ref]} versions={["BYNDR.mkv", "Ben The Men.mp4"]} />);
    expect(screen.getByText("BYNDR.mkv vs Ben The Men.mp4")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export report BYNDR.mkv vs Ben The Men.mp4" })).toHaveAttribute("download", ref.name);
    expect(screen.queryByText(ref.name)).toBeNull();
  });

  it("gives two reports of the same pair different button names", () => {
    const first = reportsOf()[0];
    const web: ReportRef = { ...first, report_id: "r-web", kind: "html", name: "A_vs_B_accurate_f5fe396524.html" };
    const text: ReportRef = { ...first, report_id: "r-text", kind: "text", name: "A_vs_B_accurate_f5fe396524.txt" };
    render(<ReportPanel reports={[web, text]} />);
    expect(screen.getByRole("button", { name: "View report A vs B (web report)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View report A vs B (text report)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export report A vs B (web report)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export report A vs B (text report)" })).toBeInTheDocument();
  });

  it("says plainly when a run has no reports", () => {
    render(<ReportPanel reports={[]} />);
    expect(screen.getByText("This run produced no report files.")).toBeInTheDocument();
  });
});
