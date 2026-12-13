import { describe, expect, it } from "vitest";
import { shortNames } from "./names";

describe("shortNames", () => {
  it("keeps the part that tells local files apart and the file type", () => {
    expect(shortNames([
      "Spider-Man.Brand.New.Day.2026.2160p.WEB-DL.Ben.The.Men.mp4",
      "Spider-Man.Brand.New.Day.2026.2160p.WEB-DL.BYNDR.mkv",
    ])).toEqual(["Ben The Men (MP4)", "BYNDR (MKV)"]);
  });
  it("shows the release group of a magnet", () => {
    expect(shortNames(["Obsession 2025 UHD BluRay Remux BTM", "Obsession 2025 UHD BluRay Remux TRB"])).toEqual(["BTM", "TRB"]);
  });
  it("uses the release group of files", () => {
    expect(shortNames([
      "Spider-Man.Brand.New.Day.2026.2160p.iT.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265-BYNDR.mkv",
      "Spider-Man.Brand.New.Day.2026.2160p.iT.WEB-DL.DV.HDR10+[Ben The Men].mp4",
      "Spider-Man.Brand.New.Day.2026.2160p.WEB.h265-ETHEL.mkv",
    ])).toEqual(["BYNDR (MKV)", "Ben The Men (MP4)", "ETHEL (MKV)"]);
  });
  it("uses the release group of magnet titles", () => {
    expect(shortNames([
      "Obsession 2025 2026 2160p UHD BluRay Remux DV P7 HDR MULTi TrueHD Atmos H265-BTM",
      "Obsession 2025 iNTERNAL UHD BluRay 2160p TrueHD Atmos 7.1 DV HDR10 x265-TRB",
      "Obsesja / Obsession (2026) [MULTi] [2160p] [DV] [HDR10] [WEB-DL] [H.265-KiT]",
    ])).toEqual(["BTM", "TRB", "KiT"]);
  });
  it("falls back when two versions share a release group", () => {
    const out = shortNames(["Obsession 2025 UHD Remux DV H265-BTM", "Obsession 2025 UHD WEB HDR10 x265-BTM"]);
    expect(out).toEqual(["Remux DV H265", "WEB HDR10 x265"]);
  });
  it("keeps short names and a single name whole", () => {
    expect(shortNames(["A.mkv", "B.mkv"])).toEqual(["A.mkv", "B.mkv"]);
    expect(shortNames(["Spider-Man.Brand.New.Day.2026.mkv"])).toEqual(["Spider-Man.Brand.New.Day.2026.mkv"]);
  });
  it("falls back to the full name when nothing tells the names apart", () => {
    const same = "Same Long Name Here Again";
    expect(shortNames([same, same])).toEqual([same, same]);
  });
  it("never takes a source or format tag as a release group", () => {
    expect(shortNames([
      "Movie.Name.2160p.WEB-DL.mkv", "Movie.Name.2160p.BluRay.Remux.mkv",
    ])).toEqual(["WEB DL (MKV)", "BluRay Remux (MKV)"]);
    expect(shortNames(["Film.Title.2021.1080p.BD-Rip.mkv", "Film.Title.2021.1080p.WEB.mkv"]).join("|")).not.toMatch(/^Rip|\|Rip/);
  });
  it("never takes the second half of a hyphenated title word as a release group", () => {
    const out = shortNames(["Spider-Man.mkv", "Spider-Man.Extended.mkv"]);
    expect(out).toEqual(["Spider-Man.mkv", "Spider-Man.Extended.mkv"]);
    expect(out.some((n) => n.startsWith("Man"))).toBe(false);
  });
});
