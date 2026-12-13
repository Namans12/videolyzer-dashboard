import { describe, expect, it } from "vitest";
import { startedText, stepSentence } from "./progress";
import type { RunSnapshot } from "./types";

const run = (stage: string) => ({ stage }) as unknown as RunSnapshot;
const job = (current: string, ...msgs: string[]) => ({ current, events: msgs.map((msg) => ({ msg, ts: 1 })) });

describe("stepSentence", () => {
  it("names the picture pair from an engine line", () => {
    expect(stepSentence(run("pixels"), job("[2/3] A.mkv vs B.mkv: started (accurate)"))).toBe("Comparing pictures, pair 2 of 3.");
  });
  it("reads link and file counts", () => {
    expect(stepSentence(run("facts"), job("reading link 2 of 3"))).toBe("Reading link 2 of 3.");
    expect(stepSentence(run("facts"), job("Reading file 1 of 4"))).toBe("Reading file 1 of 4.");
  });
  it("knows ranking and cleaning, from the line or the stage", () => {
    expect(stepSentence(run("rank"), job("", "Ranking"))).toBe("Putting the versions in order.");
    expect(stepSentence(run("rank"), job(""))).toBe("Putting the versions in order.");
    expect(stepSentence(run("facts"), job("Cleaning up temporary files"))).toBe("Cleaning up.");
    expect(stepSentence(run("pixels"), job(""))).toBe("Comparing pictures.");
  });
  it("does not call a movie title with clean in it Cleaning up", () => {
    const line = "Metadata received: 'The Cleaner (2025)' 3 file(s)";
    expect(stepSentence(run("facts"), job(line, line))).toBe("Working.");
  });
  it("while checking, says what is read instead of one link's engine line", () => {
    const checking = (kind: string) => ({ stage: "planning", request: { input_kind: kind } }) as unknown as RunSnapshot;
    expect(stepSentence(checking("magnets"), job("Cleaning up torrent session and temp files…"))).toBe("Reading the start of each link.");
    expect(stepSentence(checking("files"), job("Planning 3 file(s)"))).toBe("Reading the file details.");
  });
  it("says Working for anything else and never shows the raw line", () => {
    const text = stepSentence(run("facts"), job("peer 10.0.0.1 connected"));
    expect(text).toBe("Working.");
    expect(stepSentence(run("facts"), null)).toBe("Working.");
  });
});

describe("startedText", () => {
  it("counts whole minutes", () => {
    expect(startedText(0, 30_000)).toBe("Started less than a minute ago.");
    expect(startedText(0, 60_000)).toBe("Started 1 minute ago.");
    expect(startedText(0, 4 * 60_000 + 5_000)).toBe("Started 4 minutes ago.");
  });
});
