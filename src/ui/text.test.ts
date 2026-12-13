import { describe, expect, it } from "vitest";
import { SuiteApiError } from "../suite/api";
import { fileTitle, friendlyError, languageName, magnetTitle, plainReason, reasonSentence, sizeText } from "./text";

describe("magnetTitle", () => {
  it("uses the decoded dn name", () => {
    expect(magnetTitle("magnet:?xt=urn:btih:ABCDEF1234567890&dn=My.Movie_2020%201080p&tr=x", 0)).toBe("My Movie 2020 1080p");
  });
  it("trims long names to 80 characters", () => {
    const t = magnetTitle(`magnet:?xt=urn:btih:abc&dn=${"a".repeat(200)}`, 0);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.endsWith("\u2026")).toBe(true);
  });
  it("keeps the dots in 7.1, H.265 and DDP5.1 but not the ones between words or in 2026.2160p", () => {
    const t = magnetTitle("magnet:?xt=urn:btih:abc&dn=Spider-Man.Brand.New.Day.2026.2160p.WEB-DL.DDP5.1.H.265-BTM", 0);
    expect(t).toContain("DDP5.1");
    expect(t).toContain("H.265");
    expect(t).toContain("Brand New Day 2026 2160p");
    expect(magnetTitle("magnet:?xt=urn:btih:abc&dn=Film.TrueHD.7.1.Atmos", 0)).toBe("Film TrueHD 7.1 Atmos");
  });
  it("cuts a long name at a word boundary and adds an ellipsis", () => {
    const words = Array.from({ length: 30 }, (_, i) => `word${i}`).join(".");
    const t = magnetTitle(`magnet:?xt=urn:btih:abc&dn=${words}`, 0);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.endsWith("\u2026")).toBe(true);
    expect(t.slice(0, -1)).toMatch(/word\d+$/);
    expect(words.replace(/\./g, " ").startsWith(t.slice(0, -1))).toBe(true);
  });
  it("falls back to Magnet N and the first 8 hash characters, never the link", () => {
    const t = magnetTitle("magnet:?xt=urn:btih:0123456789abcdef0123", 2);
    expect(t).toBe("Magnet 3 (01234567)");
    expect(t).not.toContain("magnet:");
  });
  it("copes with no hash", () => {
    expect(magnetTitle("magnet:?foo=bar", 0)).toBe("Magnet 1");
  });
});

describe("languageName", () => {
  it("turns a language code into its name and keeps unknown codes", () => {
    expect(languageName("eng")).toBe("English");
    expect(languageName("en")).toBe("English");
    expect(languageName("zz-not-a-code-at-all")).toBe("zz-not-a-code-at-all");
    expect(languageName("")).toBe("");
  });
});

describe("fileTitle", () => {
  it("shows just the file name", () => {
    expect(fileTitle("D:\\Films\\a.mkv", ["D:\\Films\\a.mkv", "D:\\Films\\b.mkv"])).toBe("a.mkv");
  });
  it("adds the parent folder when two names match", () => {
    const all = ["D:\\Films\\one\\a.mkv", "D:\\Films\\two\\a.mkv"];
    expect(fileTitle(all[0], all)).toBe("a.mkv (in one)");
    expect(fileTitle(all[1], all)).toBe("a.mkv (in two)");
  });
});

describe("sizeText", () => {
  it("formats GB, MB and unknown", () => {
    expect(sizeText(25.3 * 1024 ** 3)).toBe("25.3 GB");
    expect(sizeText(640 * 1024 ** 2)).toBe("640 MB");
    expect(sizeText(null)).toBe("unknown size");
  });
});

describe("friendlyError", () => {
  const msg = (e: unknown) => friendlyError(e).message;
  it("maps statuses to plain sentences", () => {
    expect(msg(new SuiteApiError(0, ""))).toMatch(/not answering/);
    expect(msg(new TypeError("Failed to fetch"))).toMatch(/not answering/);
    expect(msg(new SuiteApiError(409, "x"))).toMatch(/busy/);
    expect(msg(new SuiteApiError(422, "x"))).toMatch(/not accepted/);
    expect(msg(new SuiteApiError(400, "x"))).toMatch(/not accepted/);
    expect(msg(new SuiteApiError(404, "x"))).toMatch(/no longer available/);
    expect(msg(new SuiteApiError(503, "x"))).toMatch(/not available right now/);
    expect(msg(new SuiteApiError(500, "x"))).toMatch(/Something went wrong/);
    expect(msg("weird")).toMatch(/Something went wrong/);
  });
  it("keeps the raw text in details only", () => {
    const r = friendlyError(new SuiteApiError(422, "field x"));
    expect(r.message).not.toContain("422");
    expect(r.details).toContain("HTTP 422");
    expect(friendlyError(null).details).toBeNull();
  });
});

describe("friendlyError for a typed path that does not exist", () => {
  it("names the missing file case plainly and keeps other 404s as they are", () => {
    expect(friendlyError(new SuiteApiError(404, "path not found")).message)
      .toBe("One of the files could not be found. Check the paths and try again.");
    expect(friendlyError(new SuiteApiError(404, "Path not found")).message)
      .toBe("One of the files could not be found. Check the paths and try again.");
    expect(friendlyError(new SuiteApiError(404, "run not found")).message)
      .toBe("That item is no longer available. Start a new comparison.");
    expect(friendlyError(new SuiteApiError(404, "")).message)
      .toBe("That item is no longer available. Start a new comparison.");
  });
});

describe("plainReason and reasonSentence", () => {
  it("replaces the old and handles the new backend wording", () => {
    expect(reasonSentence("could not be read")).toBe("The app could not read this file.");
    expect(reasonSentence("could not be probed")).toBe("The app could not read this file's details. It may be damaged or still downloading.");
    expect(reasonSentence("The app could not read this file.")).toBe("The app could not read this file.");
    expect(reasonSentence("The file changed while it was being read.")).toBe("The file changed while it was being read.");
    expect(plainReason("could not be read.")).toBe("The app could not read this file.");
  });
  it("makes any other reason one proper sentence", () => {
    expect(reasonSentence("no one is sharing this torrent")).toBe("No one is sharing this torrent.");
    expect(reasonSentence("Already a sentence.")).toBe("Already a sentence.");
    expect(reasonSentence(null)).toBe("The app could not read this version.");
    expect(reasonSentence("  ")).toBe("The app could not read this version.");
  });
});
