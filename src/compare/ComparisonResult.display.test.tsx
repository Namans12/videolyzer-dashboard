import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ComparisonResult } from "./ComparisonResult";
import type { RunResult } from "./types";
import { failedPairs, localQuickBoth } from "./testing/fixtures";
import type { Json } from "./testing/fixtures";
import quickThreeOneFailedJson from "../../tests/fixtures/comparison/quick_three_one_failed.json";
import { devicesDoc } from "../suite/testing/fixtures";

const obj = (v: unknown) => v as Json;
const list = (v: unknown) => v as Json[];
const clone = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;
const show = (result: unknown) => render(<ComparisonResult result={result as RunResult} devices={devicesDoc()} />);
const region = (name: string | RegExp) => screen.getByRole("region", { name });
const A = "2e9929ac57d537af2a54a53d3c96d15af6fb4526";

/** The real Quick run with the same picture facts everywhere except the lossless audio lists of A and of the second place. */
function withLossless(a: boolean[], b: boolean[]): Json {
  const result = obj(clone(localQuickBoth()).result);
  const groups = list(obj(result.overall).groups);
  for (const g of groups) for (const basis of Object.values(obj(g.basis))) {
    Object.assign(obj(obj(basis).observed), { width: 1920, bitrate: 10000, hdr: [], lossless_audio: [] });
  }
  obj(obj(obj(groups[0].basis)[A]).observed).lossless_audio = a;
  const otherId = (groups[1].ids as string[])[0];
  obj(obj(obj(groups[1].basis)[otherId]).observed).lossless_audio = b;
  return result;
}

describe("Quick reason: lossless audio", () => {
  it("does not claim lossless audio when both have a lossless track, however many tracks they have", () => {
    show(withLossless([true, ...Array(10).fill(false)], [true]));
    expect(region("Best overall")).not.toHaveTextContent("lossless");
  });
  it("does not claim it when neither has one", () => {
    show(withLossless([false, false], [false]));
    expect(region("Best overall")).not.toHaveTextContent("lossless");
  });
  it("claims it when only the winner has one", () => {
    show(withLossless([true], [false]));
    expect(region("Best overall")).toHaveTextContent("lossless audio");
  });
});

describe("places of versions the order cannot place", () => {
  it("says Will not play for a version that will not play and Not enough information for the others, never Not ordered", () => {
    const result = obj(clone(localQuickBoth()).result);
    const order = obj(Object.values(obj(obj(result.device).devices))[0]);
    const groups = list(order.groups);
    Object.assign(groups[1], { rank: null, status: "insufficient" });
    const ids = groups[1].ids as string[];
    obj(obj(obj(groups[1].basis)[ids[0]]).playback).verdict = "WONT_PLAY";
    obj(obj(obj(groups[1].basis)[ids[1]]).playback).verdict = "PLAYS_WELL";
    const view = show(result);
    const card = region("Best for your TV");
    const names = (id: string) => (list(obj(result.snapshot).candidates).find((c) => c.record_id === id)!.path as string).split("\\").pop()!;
    const rows = within(card).getAllByRole("row");
    const row = (id: string) => rows.find((r) => r.textContent?.includes(names(id)))!;
    expect(row(ids[0])).toHaveTextContent("Will not play");
    expect(row(ids[1])).toHaveTextContent("Not enough information");
    expect(view.container.textContent?.toLowerCase()).not.toContain("not ordered");
  });
});

describe("headline and tables", () => {
  const LONG = "Spider-Man.Brand.New.Day.2026.2160p.WEB-DL.DDP5.1.";
  it("shows the short distinguishing name big and the full name small, and full names in the table", () => {
    const result = obj(clone(localQuickBoth()).result);
    const paths = [`C:\\x\\${LONG}BYNDR.mkv`, `C:\\x\\${LONG}Ben.The.Men.mp4`, `C:\\x\\${LONG}Other.Crew.mkv`];
    list(obj(result.snapshot).candidates).forEach((c, i) => { c.path = paths[i]; });
    show(result);
    const overall = region("Best overall");
    expect(within(overall).getByRole("heading", { level: 2 })).toHaveTextContent(/^BYNDR \(MKV\)$/);
    expect(overall).toHaveTextContent(`${LONG}BYNDR.mkv`);
    const table = within(overall).getByRole("table", { name: "Best overall: other versions" });
    expect(table).toHaveTextContent(`${LONG}Ben.The.Men.mp4`);
    expect(table.querySelector(".compare-name")).not.toBeNull();
  });
  it("shows a tie with the short names", () => {
    const result = obj(clone(localQuickBoth()).result);
    const groups = list(obj(result.overall).groups);
    groups[0].ids = [...(groups[0].ids as string[]), ...(groups[1].ids as string[]).slice(0, 1)];
    groups[0].status = "tie";
    Object.assign(obj(groups[0].basis), { [(groups[1].ids as string[])[0]]: obj(groups[1].basis)[(groups[1].ids as string[])[0]] });
    const paths = [`C:\\x\\${LONG}BYNDR.mkv`, `C:\\x\\${LONG}Ben.The.Men.mp4`, `C:\\x\\${LONG}Other.Crew.mkv`];
    list(obj(result.snapshot).candidates).forEach((c, i) => { c.path = paths[i]; });
    show(result);
    expect(within(region("Best overall")).getByRole("heading", { level: 2 })).toHaveTextContent("Tie: BYNDR (MKV) and");
  });
});

describe("a version that could not be read", () => {
  it("is listed once, in the table, with Not compared and its reason", () => {
    const result = obj(clone(quickThreeOneFailedJson).result);
    show(result);
    const overall = region("Best overall");
    expect((overall.textContent ?? "").split("No one is sharing this torrent")).toHaveLength(2);
    expect((overall.textContent ?? "").split("Obsession 2026 KiT")).toHaveLength(2);
    expect(within(overall).queryByRole("list", { name: "Order of the other versions" })).toBeNull();
    const row = within(overall).getAllByRole("row").find((r) => r.textContent?.includes("Obsession 2026 KiT"))!;
    expect(row).toHaveTextContent("Not compared");
  });
});

describe("final audit fixes (answers)", () => {
  it("I1: Quick for a device where every version will not play says so in the same words as Full", () => {
    const result = obj(clone(localQuickBoth()).result);
    const order = obj(Object.values(obj(obj(result.device).devices))[0]);
    const groups = list(order.groups);
    const all = groups.flatMap((g) => g.ids as string[]);
    const basis: Json = {};
    for (const g of groups) Object.assign(basis, obj(g.basis));
    for (const id of all) obj(obj(basis[id]).playback).verdict = "WONT_PLAY";
    order.groups = [{ ...groups[0], ids: all, rank: null, status: "insufficient", basis }];
    show(result);
    const card = region("Best for your TV");
    expect(card).toHaveTextContent("None of the versions that could be read will play on your TV.");
    expect(card).not.toHaveTextContent("not enough");
  });

  it("M4: the picture comparison total counts only the versions that could be read", () => {
    const result = obj(failedPairs().run).result as Json;
    obj(result.coverage).expected_pairs = 6;
    show(result);
    expect(region("Best overall")).toHaveTextContent("Only 2 of 3 picture comparisons finished");
  });

  it("M5: a tie of three reads A, B and C", () => {
    const result = obj(clone(localQuickBoth()).result);
    const groups = list(obj(result.overall).groups);
    const all = groups.flatMap((g) => g.ids as string[]);
    const basis: Json = {};
    for (const g of groups) Object.assign(basis, obj(g.basis));
    obj(result.overall).groups = [{ ...groups[0], ids: all, status: "tie", basis }];
    show(result);
    const heading = within(region("Best overall")).getByRole("heading", { level: 2 }).textContent ?? "";
    expect(heading).toMatch(/^Tie: [^,]+, [^,]+ and [^,]+$/);
  });

  it("M6: a cancelled run's missing answer says you cancelled it", () => {
    const result = obj(clone(localQuickBoth()).result);
    obj(result.snapshot).stage = "cancelled";
    result.overall = null;
    show(result);
    expect(region("Best overall")).toHaveTextContent("You cancelled this run.");
    expect(region("Best overall")).not.toHaveTextContent("The run stopped before");
  });
});
