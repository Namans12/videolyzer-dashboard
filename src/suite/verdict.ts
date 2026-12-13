// src/suite/verdict.ts — how a suite result is put into words. Pure; no React.
import supportedDevicesJson from "../compare/supported-devices.json";
import { EVIDENCE_WORDS } from "./types";
import type { BestPlayer, DevicesDocument, EvidenceWord, FormatCreditRemoved, Issue, PlaybackResult, ScoreRecord } from "./types";

export const VERDICT_LABEL: Record<string, string> = {
  PLAYS_WELL: "Plays well", PLAYS_DEGRADED: "Plays with a loss", RISKY: "May not play", WONT_PLAY: "Will not play",
};
export function verdictLabel(v: string): string { return Object.hasOwn(VERDICT_LABEL, v) ? VERDICT_LABEL[v] : v; }

export const EVIDENCE_MEANING: Record<EvidenceWord, string> = {
  official: "the maker's documentation", owner: "tested by you", reviewed: "a professional review",
  forum: "user reports", inferred: "our deduction", unknown: "no information",
};
/** Verbatim VIDEOSUITE.md line 70 (= videosuite/cli.py EVIDENCE_LEGEND). */
export const EVIDENCE_LEGEND_TEXT =
  "Evidence (weakest rule used): official = the maker's documentation; owner = tested by you; reviewed = a professional review; forum = user reports; inferred = our deduction; unknown = no information. A score range (for example 69-99) means the result is uncertain.";

export function evidenceWord(e: unknown): EvidenceWord {
  return typeof e === "string" && (EVIDENCE_WORDS as readonly string[]).includes(e) ? (e as EvidenceWord) : "unknown";
}
export function evidenceLabel(e: unknown): string { return `evidence: ${evidenceWord(e)}`; }

const NOTICE: Partial<Record<EvidenceWord, string>> = {
  forum: "Unverified rules: this result rests on user reports (forum evidence). Confirm it with your own playback test.",
  inferred: "Unverified rules: this result rests on our deduction (inferred evidence). Confirm it with your own playback test.",
  unknown: "Unverified rules: at least one rule used has no information behind it (unknown evidence). Confirm it with your own playback test.",
};
export function unverifiedNotice(e: unknown): string | null {
  const word = evidenceWord(e);
  return Object.hasOwn(NOTICE, word) ? NOTICE[word] ?? null : null;
}

export const SEVERITY_ORDER = ["veto", "warn", "risk", "info"] as const;
function sevRank(s: string): number {
  const i = (SEVERITY_ORDER as readonly string[]).indexOf(s);
  return i === -1 ? SEVERITY_ORDER.length : i;
}
/** Fusion's order (veto, warn, risk, info), stable within a severity; unknown severities last. */
export function sortIssues(issues: Issue[]): Issue[] {
  return (Array.isArray(issues) ? issues : [])
    .map((issue, i) => [issue, i] as const)
    .sort((a, b) => sevRank(a[0].severity) - sevRank(b[0].severity) || a[1] - b[1])
    .map(([issue]) => issue);
}

export const HDR_NOT_VERIFIED = "HDR path not verified";
/** Sorted issues without the INFO-level hdr_uncertain lines; those become ONE note naming the weakest confidence.
 *  A higher-severity hdr_uncertain (none exists today, playback.py:284) stays in the list (R28). */
export function foldIssues(issues: Issue[]): { issues: Issue[]; hdrNote: string | null } {
  const sorted = sortIssues(issues);
  const isFoldable = (i: Issue) => i.code === "hdr_uncertain" && i.severity === "info";
  const folded = sorted.filter(isFoldable);
  const rest = sorted.filter((i) => !isFoldable(i));
  if (folded.length === 0) return { issues: rest, hdrNote: null };
  const weakest = folded
    .map((i) => evidenceWord(i.confidence))
    .sort((a, b) => EVIDENCE_WORDS.indexOf(b) - EVIDENCE_WORDS.indexOf(a))[0];
  return { issues: rest, hdrNote: `${HDR_NOT_VERIFIED} (${weakest})` };
}
/** The CLI's own issue line format: "[severity/confidence] message". */
export function issueLine(i: Issue): string { return `[${i.severity}/${i.confidence}] ${i.message}`; }

export function scoreText(score: number, range: number[] | undefined): string {
  const s = Math.round(score);
  if (!Array.isArray(range) || range.length !== 2 || typeof range[0] !== "number" || typeof range[1] !== "number") return `${s}`;
  const lo = Math.round(range[0]);
  const hi = Math.round(range[1]);
  return lo === hi ? `${s}` : `${s} (range ${lo}-${hi})`;
}

export function bestPlayerHeadline(bp: BestPlayer): string {
  if (bp.verdict === "WONT_PLAY") return "No player on this device will play it";
  return bp.switch ? `Better player: ${bp.label}` : `Keep the default player: ${bp.label}`;
}

export const DEVICE_NAMES: Record<string, string> = {
  sony_bravia_8_ii: "Sony Bravia 8 II", galaxy_tab_s9_ultra: "Galaxy Tab S9 Ultra", vivobook_pro_16x: "Vivobook Pro 16X",
};
/** The fixed device order used everywhere: TV, laptop, tablet. Others come after, in their own order. */
const FIXED_DEVICES: readonly string[] = supportedDevicesJson.devices.map((d) => d.id);
export function deviceOrder(id: string): number {
  const i = FIXED_DEVICES.indexOf(id);
  return i === -1 ? FIXED_DEVICES.length : i;
}
export function deviceName(id: string): string { return Object.hasOwn(DEVICE_NAMES, id) ? DEVICE_NAMES[id] : id; }

export const SHOWN_AS: Record<string, string> = {
  dolby_vision: "Dolby Vision", hdr10plus: "HDR10+", hdr10: "HDR10", hlg: "HLG", sdr: "SDR", broken: "a broken picture",
};
export function formatCreditText(d: FormatCreditRemoved): string {
  const shown = Object.hasOwn(SHOWN_AS, d.shown_as) ? SHOWN_AS[d.shown_as] : String(d.shown_as);
  const [m1, m2] = Array.isArray(d.measured) ? d.measured : [null, null];
  const tail = typeof m1 !== "number" || typeof m2 !== "number"
    ? "no measured scores, so a tie"
    : d.winner == null
      ? `measured picture ${m1.toFixed(1)} vs ${m2.toFixed(1)}, a tie`
      : `measured picture ${m1.toFixed(1)} vs ${m2.toFixed(1)}, ${d.winner} is ahead`;
  return `Format credit not counted on this player: ${d.a} vs ${d.b} (${d.rule}; the winning format is shown as ${shown}; ${tail})`;
}

export const FS_NAMES: Record<string, string> = { fat32: "FAT32", exfat: "exFAT", ntfs: "NTFS" };
export const AUDIO_NAMES: Record<string, string> = { tv_speakers: "TV speakers", soundbar: "Soundbar", avr: "AV receiver" };

export function usbLine(r: PlaybackResult): string | null {
  if (!r.usb_filesystem) return null;
  const name = Object.hasOwn(FS_NAMES, r.usb_filesystem) ? FS_NAMES[r.usb_filesystem] : r.usb_filesystem;
  const from = r.usb_filesystem_source === "settings" ? " (from your settings)"
    : r.usb_filesystem_source === "cli" ? " (chosen for this run)" : "";
  return `USB file system: ${name}${from}`;
}

export const PARTIAL_TEXT = "Partial download: only part of the file was probed, so some facts are not verified.";

export function basename(path: string): string {
  const parts = String(path).split(/[\\/]/);
  return parts[parts.length - 1] || String(path);
}
export function recordName(rec: ScoreRecord): string {
  return rec.source?.real_name || (rec.source?.path ? basename(rec.source.path) : "") || rec.id;
}

export interface PlayerRow { key: string; playerId: string; playerLabel: string; isDefault: boolean; result: PlaybackResult; }
export interface DeviceGroup { deviceId: string; deviceLabel: string; players: PlayerRow[]; best: BestPlayer | null; }

/** Playback rows grouped per device: the fixed device order (TV, laptop, tablet), then the devices-document order (unknown devices/players after, in key order). */
export function groupPlayback(record: ScoreRecord, devices: DevicesDocument | null): DeviceGroup[] {
  const groups = new Map<string, DeviceGroup>();
  const order = (devices?.devices ?? []).map((d) => d.id);
  for (const [key, result] of Object.entries(record.playback ?? {})) {
    const cut = key.indexOf("/");
    const deviceId = cut === -1 ? key : key.slice(0, cut);
    const playerId = cut === -1 ? "" : key.slice(cut + 1);
    const dev = devices?.devices.find((d) => d.id === deviceId);
    const pl = dev?.players.find((p) => p.id === playerId);
    if (!groups.has(deviceId)) {
      groups.set(deviceId, { deviceId, deviceLabel: dev?.label ?? deviceName(deviceId), players: [],
                             best: record.best_player && Object.hasOwn(record.best_player, deviceId)
                               ? record.best_player[deviceId] ?? null : null });
    }
    groups.get(deviceId)!.players.push({ key, playerId, playerLabel: pl?.label ?? playerId, isDefault: pl?.default ?? false, result });
  }
  const rank = (id: string) => { const i = order.indexOf(id); return i === -1 ? order.length : i; };
  const out = [...groups.values()].sort((a, b) => deviceOrder(a.deviceId) - deviceOrder(b.deviceId) || rank(a.deviceId) - rank(b.deviceId));
  for (const g of out) {
    const pOrder = devices?.devices.find((d) => d.id === g.deviceId)?.players.map((p) => p.id) ?? [];
    const pr = (id: string) => { const i = pOrder.indexOf(id); return i === -1 ? pOrder.length : i; };
    g.players.sort((a, b) => pr(a.playerId) - pr(b.playerId));
  }
  return out;
}

// ── plain-language helpers for the answer card (Compare result) ────────────────────────────────────────────

export function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
}

/** The word for how far first place is ahead of second, from the two quality scores. For two versions the scores
 *  always add up to 100, so the numbers themselves are never a headline. */
export function confidenceWord(first: number | null, second: number | null): string | null {
  if (first === null || second === null) return null;
  const diff = first - second;
  if (diff < 15) return "near tie";
  if (diff <= 40) return "slight edge";
  return "clear win";
}

/** Dashes are never shown on screen: any long dash in backend text becomes a comma. */
export function noLongDashes(text: string): string {
  return text.replace(/\s*[\u2013\u2014]\s*/g, ", ");
}

/** The first sentence of a text, ending with a full stop. */
export function firstSentence(text: string): string {
  const clean = noLongDashes(String(text)).replace(/\s+/g, " ").trim();
  const cut = /^(.*?[a-z0-9)"'][.!?])(\s|$)/i.exec(clean);
  const one = (cut ? cut[1] : clean).trim();
  return /[.!?]$/.test(one) ? one : `${one}.`;
}

const HDR_WORDS: Record<string, string> = {
  dolbyvision: "Dolby Vision", hdr10plus: "HDR10+", hdr10: "HDR10", hlg: "HLG", sdr: "SDR",
};
/** "dolby_vision" or "HDR10+" as the name a person knows. Unknown words are shown as they came. */
export function hdrWord(value: string): string {
  const key = String(value).toLowerCase().replace(/\+/g, "plus").replace(/[^a-z0-9]/g, "");
  return Object.hasOwn(HDR_WORDS, key) ? HDR_WORDS[key] : String(value);
}

const tokensOf = (name: string): string[] => name.split(/[\s._-]+/).filter(Boolean);

/** The part of two names that tells them apart. Short names stay whole; long release names lose the words they
 *  share ("Obsession 2025 UHD ..."), and fall back to the whole name when nothing would be left. */
export function distinguishingNames(a: string, b: string): [string, string] {
  const ta = tokensOf(a);
  const tb = tokensOf(b);
  if (ta.length < 4 || tb.length < 4) return [a, b];
  const seenA = new Set(ta.map((t) => t.toLowerCase()));
  const seenB = new Set(tb.map((t) => t.toLowerCase()));
  const restA = ta.filter((t) => !seenB.has(t.toLowerCase())).slice(0, 6);
  const restB = tb.filter((t) => !seenA.has(t.toLowerCase())).slice(0, 6);
  return [restA.length ? restA.join(" ") : a, restB.length ? restB.join(" ") : b];
}

const alnum = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const dropExtension = (s: string): string => s.replace(/\.[A-Za-z0-9]{2,4}$/, "");

/** The visible title of a report. Files on disk are named "<one>_vs_<two>_accurate_<id>.<ext>" from shortened
 *  names; the title is built from the distinguishing part of the two real version names. The file name itself
 *  never changes. */
export function reportTitle(fileName: string, versions: string[]): string {
  const m = /^(.+?)_vs_(.+)_accurate_[0-9a-f]+\.[A-Za-z0-9]+$/.exec(fileName);
  if (!m) return fileName;
  const find = (part: string): string => {
    const p = alnum(part);
    const pool = versions.filter((v) => alnum(v) !== "");
    const exact = pool.find((v) => alnum(dropExtension(v)) === p || alnum(v) === p);
    const near = exact ?? pool.find((v) => p !== "" && (alnum(v).startsWith(p) || p.startsWith(alnum(dropExtension(v)))));
    return near ?? part.replace(/_+/g, " ").trim();
  };
  const [x, y] = distinguishingNames(find(m[1]), find(m[2]));
  return `${x} vs ${y}`;
}

// ── facts read from one media record (used by the Compare result) ───────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (v: unknown, k: string): unknown => (isObj(v) && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const NOT_KNOWN = "not known";

export function partial(record: unknown): boolean {
  const coverage = own(own(record, "source"), "probe_coverage");
  return own(own(record, "source"), "partial") === true || (typeof coverage === "string" && coverage !== "full");
}

/** "3840 x 2160", or null when the size is not known. */
export function sizeLabel(record: unknown): string | null {
  const video = own(record, "video");
  const w = num(own(video, "width")), h = num(own(video, "height"));
  return w !== null && h !== null ? `${w} x ${h}` : null;
}

/** The name people use for a picture size ("4K", "1080p"), or null. */
export function resolutionLabel(record: unknown): string | null {
  const video = own(record, "video");
  const w = num(own(video, "width")), h = num(own(video, "height"));
  if (w === null && h === null) return null;
  if ((w ?? 0) >= 3400 || (h ?? 0) >= 2000) return "4K";
  if ((w ?? 0) >= 2400 || (h ?? 0) >= 1300) return "1440p";
  if ((w ?? 0) >= 1700 || (h ?? 0) >= 1000) return "1080p";
  if ((w ?? 0) >= 1200 || (h ?? 0) >= 700) return "720p";
  return sizeLabel(record);
}

/** HDR formats found in the file, as words ("Dolby Vision, HDR10"), or null when none were found. */
export function hdrFormatsOf(record: unknown): string | null {
  const formats = own(own(record, "hdr"), "formats");
  return Array.isArray(formats) && formats.length > 0 ? formats.map((f) => hdrWord(String(f))).join(", ") : null;
}

/** Observed HDR: formats when found; SDR only when the whole file was read and nothing undecided remains. */
export function hdrSummary(record: unknown): string {
  const found = hdrFormatsOf(record);
  if (found !== null) return found;
  const hdr = own(record, "hdr");
  if (partial(record) || !Array.isArray(own(hdr, "formats"))) return NOT_KNOWN;
  const codec = str(own(own(record, "video"), "codec"));
  const dv = str(own(own(hdr, "dolby_vision"), "status"));
  if ((codec === "hevc" || codec === "h265") && (dv === null || dv === "unknown")) return "no HDR found (Dolby Vision not checked)";
  return "SDR";
}

/** "SDR" or the HDR formats, for a badge; null when this is not known. */
export function hdrBadge(record: unknown): string | null {
  const text = hdrSummary(record);
  return text === NOT_KNOWN || text.startsWith("no HDR found") ? null : text;
}

const OBJECT_WORDS: Record<string, string> = { atmos: "Atmos", dtsx: "DTS:X" };

/** Atmos and DTS:X from the audio tracks' object_audio facts (or one on the record itself). */
export function objectAudioOf(record: unknown): string[] {
  const tracks = own(record, "audio");
  const values = [own(record, "object_audio"), ...(Array.isArray(tracks) ? tracks.map((t) => own(t, "object_audio")) : [])];
  const words = values.map((v) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z]/g, "") : ""))
    .filter((v) => Object.prototype.hasOwnProperty.call(OBJECT_WORDS, v)).map((v) => OBJECT_WORDS[v]);
  return [...new Set(words)];
}

