import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ComparisonResult } from "./ComparisonResult";
import type { RunResult } from "./types";
import {
  changedSettings, failedPairs, localFullBoth, localJustPlayerAlternatives, localQuickBoth, magnetPartialFailure,
  magnetQuickDevice, magnetQuickOverall,
} from "./testing/fixtures";
import type { Json } from "./testing/fixtures";
import quickThreeOneFailedJson from "../../tests/fixtures/comparison/quick_three_one_failed.json";
import { devicesDoc } from "../suite/testing/fixtures";
import { EVIDENCE_WORDS } from "../suite/types";

const obj = (v: unknown) => v as Json;
const list = (v: unknown) => v as Json[];
const clone = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;
/** Quick with three magnet links, one of which nobody shares (derived from the real local Quick run: see mk script notes). */
const quickThreeOneFailed = (): Json => clone(quickThreeOneFailedJson);

function show(result: unknown) {
  return render(<ComparisonResult result={result as RunResult} devices={devicesDoc()} />);
}
const region = (name: string | RegExp) => screen.getByRole("region", { name });

/** The real Full run trimmed to two files A and B with the given quality scores (the guard is bypassed on purpose). */
function twoFiles(a: number, b: number, same = false): RunResult {
  const result = obj(clone(localFullBoth()).result);
  const drop = (rows: Json[]) => rows.filter((x) => x.label !== "C.mkv");
  const snapshot = obj(result.snapshot);
  snapshot.candidates = list(snapshot.candidates).slice(0, 2);
  result.facts = list(result.facts).slice(0, 2);
  result.coverage = { submitted: 2, readable: 2, expected_pairs: 1, completed_pairs: 1, missing_pairs: 0, complete: true };
  result.reports = list(result.reports).slice(0, 1);
  for (const doc of [obj(result.overall), obj(result.device)]) {
    doc.quality = drop(list(doc.quality));
    list(doc.quality)[0].quality_score = a; list(doc.quality)[1].quality_score = b;
    doc.same_picture_groups = same ? [["A.mkv", "B.mkv"]] : [];
    for (const d of Object.values(obj(doc.devices))) {
      const dev = obj(d);
      dev.ranking = drop(list(dev.ranking)); dev.not_compared = []; dev.will_not_play = [];
      list(dev.ranking)[0].quality_score = a; list(dev.ranking)[1].quality_score = b;
      list(dev.ranking)[0].device_rank = 1; list(dev.ranking)[1].device_rank = 2;
    }
  }
  return result as unknown as RunResult;
}

describe("answer card", () => {
  it("(a) Quick, 3 magnets, one failed: names the best of the readable ones and says what was not compared", () => {
    const view = show(obj(quickThreeOneFailed().result));
    const answer = region("Answer");
    const overall = within(answer).getByRole("region", { name: "Best overall" });
    expect(overall).toHaveTextContent("Best of the 2 versions that could be read");
    expect(within(overall).getByRole("heading", { level: 2 })).toHaveTextContent("BTM");
    expect(overall).toHaveTextContent("Obsession 2025 BTM");
    expect(overall).toHaveTextContent("No one is sharing this torrent");
    expect(overall).toHaveTextContent("Estimate from file details");
    expect(overall).toHaveTextContent("Confidence: estimate from file details");
    expect(overall).not.toHaveTextContent("Keep this one");
    expect(overall).not.toHaveTextContent("No winner");
    const device = within(answer).getByRole("region", { name: "Best for your TV" });
    expect(device).toHaveTextContent("Best of the 2 versions that could be read");
    expect(device).toHaveTextContent("Plays with a loss on your TV");
    // the failed link is listed in the other versions table with its reason
    const row = within(overall).getAllByRole("row").find((r) => r.textContent?.includes("Obsession 2026 KiT"))!;
    expect(row).toHaveTextContent("Not compared");
    expect(row).toHaveTextContent("No one is sharing this torrent");
    expect(view.container.textContent).not.toMatch(/magnet:\?/);
  });

  it("says Keep this one and shows the other versions with their place when everything could be read", () => {
    show(obj(clone(localQuickBoth()).result));
    const overall = region("Best overall");
    expect(overall).toHaveTextContent("Keep this one");
    expect(within(overall).getByRole("heading", { level: 2 })).toHaveTextContent("A.mkv");
    const list = within(overall).getByRole("list", { name: "Order of the other versions" });
    expect(list).toHaveTextContent("2nd");
    const table = within(overall).getByRole("table", { name: "Best overall: other versions" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Other versions", "Place", "Details"]);
    const device = region("Best for your TV");
    const head = within(device).getAllByRole("columnheader").map((h) => h.textContent);
    expect(head).toEqual(["Other versions", "Place", "On your TV"]);
  });

  it("(b) a Full near tie reads near tie and never prints the two quality numbers in the answer", () => {
    show(twoFiles(55.9, 44.1));
    const answer = region("Answer");
    expect(answer).toHaveTextContent("Confidence: near tie");
    expect(answer.textContent).not.toContain("55.9");
    expect(answer.textContent).not.toContain("44.1");
    expect(region("Best overall")).toHaveTextContent("Keep this one");
    // the raw numbers stay inside the closed details
    const how = screen.getByText("How this answer was made").closest("details")!;
    expect(how).not.toHaveAttribute("open");
    expect(how).toHaveTextContent("55.9");
    expect(how).toHaveTextContent("44.1");
  });

  it.each([[60, 40, "slight edge"], [75, 25, "clear win"], [57, 43, "near tie"], [57.5, 42.5, "slight edge"], [70, 30, "slight edge"], [70.5, 29.5, "clear win"]])(
    "(c) difference of %s and %s is a %s", (a, b, word) => {
      show(twoFiles(a, b));
      expect(region("Best overall")).toHaveTextContent(`Confidence: ${word}`);
    });

  it("(d) the first two in one same-picture group read same picture", () => {
    show(twoFiles(52, 48, true));
    const overall = region("Best overall");
    expect(overall).toHaveTextContent("Confidence: same picture");
    expect(overall).toHaveTextContent("Its picture looks the same as B.mkv");
    expect(overall).not.toHaveTextContent("near tie");
  });

  it("(e) a top group that cannot be ordered gives No winner, and a tie at the top is named as a tie", () => {
    const insufficient = quickThreeOneFailed();
    const groups = list(obj(obj(insufficient.result).overall).groups);
    Object.assign(groups[0], { rank: null, status: "insufficient" });
    const first = show(obj(insufficient.result));
    const overall = region("Best overall");
    expect(within(overall).getByRole("heading", { level: 2 })).toHaveTextContent("No winner");
    expect(overall).not.toHaveTextContent("Keep this one");
    expect(overall).not.toHaveTextContent("Best of the");
    first.unmount();

    const tie = quickThreeOneFailed();
    const order = obj(obj(tie.result).overall);
    const g = list(order.groups);
    g[0].ids = [...(g[0].ids as string[]), ...(g[1].ids as string[])]; g[0].status = "tie";
    Object.assign(g[0].basis as Json, g[1].basis); g.splice(1, 1);
    show(obj(tie.result));
    expect(within(region("Best overall")).getByRole("heading", { level: 2 })).toHaveTextContent("Tie: Obsession 2025 BTM and Obsession 2025 TRB");
  });

  it("(e) Full with missing pairs among the readable versions gives No winner", () => {
    show(obj(failedPairs().run).result);
    expect(within(region("Best overall")).getByRole("heading", { level: 2 })).toHaveTextContent("No winner");
    expect(region("Best overall")).toHaveTextContent("Only 2 of 3 picture comparisons finished");
    expect(region("What is missing")).toHaveTextContent("1 comparison pair(s) failed");
  });

  it("(f) says Even better in <player> when another player does better, and only then", () => {
    const plain = show(obj(clone(localJustPlayerAlternatives()).result));
    expect(plain.container.textContent).not.toContain("Even better in");
    plain.unmount();

    const detail = clone(localJustPlayerAlternatives());
    const device = obj(obj(detail.result).device);
    const kodi = list(device.alternatives).find((a) => a.player === "kodi")!;
    const winner = (obj(kodi.order).groups as Json[])[0];
    const playback = obj(obj(Object.values(obj(winner.basis))[0]).playback);
    Object.assign(playback, { verdict: "PLAYS_WELL", score: 92, effective_hdr: "dolby_vision" });
    show(obj(detail.result));
    const card = region("Best for your TV");
    expect(card).toHaveTextContent("Even better in Kodi: Dolby Vision plays there. Just Player shows only SDR.");
    expect(region("Best overall")).not.toHaveTextContent("Even better in");
  });

  it("M13: another first place with the same player quality reads 'In Kodi, X comes first instead.'", () => {
    const detail = clone(localJustPlayerAlternatives());
    const device = obj(obj(detail.result).device);
    const kodi = list(device.alternatives).find((a) => a.player === "kodi")!;
    const [g1, g2] = obj(kodi.order).groups as Json[];
    const ids1 = g1.ids as string[], ids2 = g2.ids as string[];
    const merged: Json = { ...obj(g1.basis), ...obj(g2.basis) };
    const pick = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, merged[id]]));
    obj(kodi.order).groups = [
      { ...g2, rank: 1, status: "estimated", ids: [ids2[0]], basis: pick([ids2[0]]) },
      { ...g1, rank: 2, status: "tie", ids: [ids1[0], ids2[1]], basis: pick([ids1[0], ids2[1]]) },
    ];
    show(obj(detail.result));
    const card = region("Best for your TV");
    expect(card.textContent).not.toContain("Even better in Kodi");
    expect(card).toHaveTextContent(/In Kodi, .+ comes first instead\./);
  });

  it("(g) shows Atmos and DTS:X from object_audio, in the badges and in the file details", () => {
    const detail = clone(localQuickBoth());
    const facts = list(obj(detail.result).facts);
    facts[0].audio = [{ codec: "truehd", channels: 8, lang: "eng", object_audio: "atmos" }, { codec: "dts", channels: 6, object_audio: "dtsx" }];
    show(obj(detail.result));
    const card = region("Best overall");
    expect(within(card).getByLabelText("Facts about this version")).toHaveTextContent("Atmos");
    expect(within(card).getByLabelText("Facts about this version")).toHaveTextContent("DTS:X");
    const file = screen.getByRole("table", { name: "File details of every version" });
    const row = within(file).getByRole("rowheader", { name: "A.mkv" }).closest("tr")!;
    expect(row).toHaveTextContent("2 audio tracks");
    expect(row).toHaveTextContent("Atmos and DTS:X");
    expect(within(file).getByRole("rowheader", { name: "B.mkv" }).closest("tr")).toHaveTextContent("none found");
  });

  it("keeps every detail inside closed disclosures with the planned titles", () => {
    const { container } = show(obj(clone(localFullBoth()).result));
    const summaries = [...container.querySelectorAll(".compare-details > details > summary")].map((s) => s.textContent);
    expect(summaries).toEqual(["File details", "Every player on your TV", "Reports", "How this answer was made"]);
    for (const d of container.querySelectorAll("details")) expect(d).not.toHaveAttribute("open");
    // report titles come from the version names; the file on disk keeps its own name
    expect(within(screen.getByText("Reports").closest("details")!).getByText("A.mkv vs B.mkv")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u2013\u2014]/);
  });

  it("shows the Full result as a card with the measured picture, and the player tables only in the details", () => {
    show(obj(clone(localFullBoth()).result));
    const overall = region("Best overall");
    expect(overall).toHaveTextContent("A.mkv");
    expect(overall).toHaveTextContent(/Confidence: (near tie|slight edge|clear win)/);
    const players = screen.getByText("Every player on your TV").closest("details")!;
    const sections = within(players).getAllByRole("region");
    expect(sections[0]).toHaveAccessibleName(/^Your player: .*Just Player/);
    expect(sections.slice(1).every((s) => /^Alternative player: /.test(s.getAttribute("aria-label") ?? ""))).toBe(true);
  });

  it("keeps the evidence word for every player verdict inside the details, and shows a missing one as unknown", () => {
    const detail = clone(localJustPlayerAlternatives());
    const { container } = show(obj(detail.result));
    const players = screen.getByText("Every player on your TV").closest("details")!;
    const verdicts = players.querySelectorAll(".suite-verdict");
    expect(verdicts.length).toBeGreaterThan(0);
    expect(players.querySelectorAll(".suite-evidence")).toHaveLength(verdicts.length);
    for (const e of players.querySelectorAll(".suite-evidence")) expect(EVIDENCE_WORDS).toContain(String(e.textContent).replace("evidence: ", ""));
    expect(container.textContent).not.toMatch(/quality_score|device_score/);
    const sections = within(players).getAllByRole("region").map((s) => s.getAttribute("aria-label"));
    expect(sections[0]).toMatch(/^Your player: Just Player/);
    expect(sections.slice(1).every((s) => /^Alternative player: /.test(s ?? ""))).toBe(true);
  });

  it("keeps same-picture, conflict, stale and legacy notices and the raw scores inside How this answer was made", () => {
    const detail = clone(localFullBoth());
    const overall = obj(obj(detail.result).overall);
    overall.same_picture_groups = [["A.mkv", "B.mkv"], ["C.mkv"]];
    overall.head_to_head_conflicts = [{ winner: "C.mkv", ranked_above: "B.mkv" }];
    overall.stale_reports = [{ name1: "A.mkv", name2: "C.mkv", reason: "engine changed" }];
    overall.legacy_reports = [{ name1: "B.mkv", name2: "C.mkv" }];
    show(obj(detail.result));
    const how = screen.getByText("How this answer was made").closest("details")!;
    expect(how).toHaveTextContent("Same picture: A.mkv = B.mkv");
    expect(how).toHaveTextContent("Note: C.mkv beat B.mkv head to head but ranks below it overall");
    expect(how).toHaveTextContent("Ignored 1 stale report(s)");
    expect(how).toHaveTextContent("1 older report(s) could not be checked against the current files: B.mkv vs C.mkv");
    expect(how).toHaveTextContent("3 of 3 pairs compared");
    expect(how).toHaveTextContent("Evidence (weakest rule used)");
    expect(how).toHaveTextContent("comparison engine version 0.7.0");
    expect(how).toHaveTextContent("562ab353");
    expect(how).toHaveTextContent("App build: not recorded");
    expect(how.textContent).not.toMatch(/[A-Za-z]:\\/);
  });

  it("renders only the requested answers", () => {
    const deviceOnly = show(obj(clone(magnetQuickDevice()).result));
    expect(screen.queryByRole("region", { name: "Best overall" })).toBeNull();
    expect(region("Best for your TV")).toBeInTheDocument();
    deviceOnly.unmount();
    show(obj(clone(magnetQuickOverall()).result));
    expect(screen.queryByRole("region", { name: "Best for your TV" })).toBeNull();
    expect(region("Best overall")).toBeInTheDocument();
    expect(screen.queryByText(/Every player on your/)).toBeNull();
  });

  it("is honest when only one version could be read, and when the run stopped", () => {
    const partial = show(obj(clone(magnetPartialFailure()).result));
    expect(within(region("Best overall")).getByRole("heading", { level: 2 })).toHaveTextContent("No winner");
    expect(region("Best overall")).toHaveTextContent("Only one version could be read");
    partial.unmount();

    show(obj(clone(changedSettings().run).result));
    expect(region("What is missing")).toHaveTextContent("Your settings or the device rules changed during the run");
    expect(region("Best for your TV")).toHaveTextContent("Run it again");
    expect(region("Best for your TV")).toHaveTextContent("No winner");
    expect(region("Best overall")).toHaveTextContent("Keep this one");
    expect(region("What is missing")).toHaveTextContent("The Best overall answer is complete; only the device answer was withheld.");
  });

  it("renders hostile backend text literally", () => {
    const detail = quickThreeOneFailed();
    const result = obj(detail.result);
    list(obj(result.snapshot).candidates)[0].uri = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E";
    list(result.failures).push({ candidate_id: null, stage: "report", kind: "x", message: "<script>alert(1)</script>" });
    const { container } = show(result);
    expect(container.querySelector("img, script")).toBeNull();
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });
});

describe("failures and local paths in the answer", () => {
  it("says a failed version's failure once, even when it was recorded at two stages", () => {
    const result = obj(quickThreeOneFailed().result);
    const failures = list(result.failures);
    failures.push({ candidate_id: "c2", stage: "quick", kind: "unreadable", message: "No one is sharing this torrent" });
    failures.push({ candidate_id: null, stage: "facts", kind: "unreadable", message: "Nothing could be read from the third link" });
    failures.push({ candidate_id: null, stage: "quick", kind: "unreadable", message: "Nothing could be read from the third link" });
    failures.push({ candidate_id: null, stage: "quick", kind: "unreadable", message: "No one is sharing this torrent" });
    const { container } = show(result);
    const text = container.textContent ?? "";
    expect(text.split("Nothing could be read from the third link")).toHaveLength(2);        // exactly once
    // the reason already given for that version in its answer card is not repeated as a general problem
    expect(region("What is missing")).not.toHaveTextContent("No one is sharing this torrent");
    for (const name of ["Best overall", "Best for your TV"]) {
      expect((region(name).textContent ?? "").split("No one is sharing this torrent")).toHaveLength(2);
    }
  });

  it("never shows a local settings folder outside a Details disclosure", () => {
    const where = "C:\\Users\\x\\AppData\\Local\\VideoComparator\\settings.json";
    const put = (v: unknown): void => {
      if (Array.isArray(v)) { v.forEach(put); return; }
      if (v === null || typeof v !== "object") return;
      const o = v as Json;
      if (o.settings !== null && typeof o.settings === "object" && !Array.isArray(o.settings)) obj(o.settings).path = where;
      Object.values(o).forEach(put);
    };
    for (const make of [localQuickBoth, localFullBoth, localJustPlayerAlternatives, () => quickThreeOneFailed()]) {
      const result = obj(clone(make()).result);
      put(result);
      const { container, unmount } = show(result);
      const copy = container.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("details").forEach((d) => d.remove());
      expect(copy.textContent).not.toMatch(/AppData|settings\.json|C:\\Users/);
      unmount();
    }
  });
});
