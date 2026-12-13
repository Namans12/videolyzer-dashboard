import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FactsTable } from "./FactsTable";
import { asRunDetail } from "./types";
import { localFullBoth, magnetQuickOverall } from "./testing/fixtures";
import type { ScoreRecord } from "../suite/types";

const factsOf = (detail: unknown) => asRunDetail(detail).result!.facts as unknown as ScoreRecord[];

describe("FactsTable", () => {
  it("puts the frozen facts of every version in one row each, without scores", () => {
    render(<FactsTable records={factsOf(localFullBoth())} />);
    const table = screen.getByRole("table", { name: "File details of every version" });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Version", "Picture", "Sound", "Size and length", "How much was read", "File checks"]);
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["A.mkv", "B.mkv", "C.mkv"]);
    const row = within(table).getByRole("rowheader", { name: "A.mkv" }).closest("tr")!;
    expect(row).toHaveTextContent("1920 x 1080");
    expect(row).toHaveTextContent("h264");
    expect(row).toHaveTextContent("10000 kb/s");
    expect(row).toHaveTextContent("SDR");
    expect(row).toHaveTextContent("none found");
    expect(row).toHaveTextContent("0 MB");
    expect(row).toHaveTextContent("whole file");
    expect(table.textContent).not.toMatch(/bytes/);
    for (const header of within(table).getAllByRole("columnheader")) expect(header.textContent).not.toMatch(/quality|score/i);
    expect(table).toHaveClass("ui-table");
  });

  it("names Atmos and DTS:X from object_audio and counts the audio tracks", () => {
    const records = factsOf(localFullBoth());
    (records[0] as unknown as { audio: unknown[] }).audio = [
      { codec: "truehd", channels: 8, object_audio: "atmos" }, { codec: "ac3", channels: 6, object_audio: "none" },
    ];
    (records[1] as unknown as { audio: unknown[] }).audio = [{ codec: "dts", channels: 6, object_audio: "dtsx" }];
    render(<FactsTable records={records} />);
    const first = screen.getByRole("rowheader", { name: "A.mkv" }).closest("tr")!;
    expect(first).toHaveTextContent("2 audio tracks");
    expect(first).toHaveTextContent("Atmos");
    expect(first).not.toHaveTextContent("DTS:X");
    const second = screen.getByRole("rowheader", { name: "B.mkv" }).closest("tr")!;
    expect(second).toHaveTextContent("1 audio track");
    expect(second).toHaveTextContent("DTS:X");
    expect(screen.getByRole("rowheader", { name: "C.mkv" }).closest("tr")).toHaveTextContent("none found");
  });

  it("M7: shows lossless and the language per track, and says not known when the engine says unknown", () => {
    const records = factsOf(localFullBoth());
    (records[0] as unknown as { audio: unknown[] }).audio = [
      { codec: "truehd", channels: 8, lossless: true, lang: "eng", object_audio: "unknown" }, { codec: "ac3", channels: 6, lossless: false, object_audio: "none" },
    ];
    render(<FactsTable records={records} />);
    const row = screen.getByRole("rowheader", { name: "A.mkv" }).closest("tr")!;
    expect(row).toHaveTextContent("truehd");
    expect(row).toHaveTextContent("lossless");
    expect(row).toHaveTextContent("English");
    expect(row).toHaveTextContent("Atmos / DTS:X: not known");
    expect(row).not.toHaveTextContent("Atmos / DTS:X: not found");
  });

  it("marks partial magnet facts and unknown values instead of guessing", () => {
    render(<FactsTable records={factsOf(magnetQuickOverall())} />);
    const table = screen.getByRole("table", { name: "File details of every version" });
    const row = within(table).getAllByRole("row")[1];
    expect(row).toHaveTextContent("only part of the file");
    expect(row).toHaveTextContent("not known");
    expect(screen.getAllByText("only the start of the file was downloaded and probed").length).toBeGreaterThan(0);
    expect(table.textContent).not.toMatch(/unknown/);
  });

  it("shows a plain sentence when there are no facts", () => {
    render(<FactsTable records={[]} />);
    expect(screen.getByText("No file facts were recorded for this run.")).toBeInTheDocument();
  });
});
