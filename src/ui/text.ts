import { SuiteApiError } from "../suite/api";

const TITLE_MAX = 80;

/** Dots that belong to the name: between digits ("7.1", "DDP5.1") and in H.264 / H.265. All other dots and underscores
 *  become spaces. */
const KEEP_DOT = /(?<=(?<!\d)\d)\.(?=\d{1,2}(?!\d))|(?<=\b[Hh])\.(?=26[45]\b)/g;

/** Cut at a word boundary and add an ellipsis, staying within `max` characters. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const space = room.lastIndexOf(" ");
  const cut = space >= Math.floor(max / 2) ? room.slice(0, space) : room;
  return `${cut.trimEnd()}\u2026`;
}

/** A magnet shown as its name (decoded dn=), else "Magnet N (first 8 hash chars)". Never the whole link. */
export function magnetTitle(uri: string, index: number): string {
  const dn = /[?&]dn=([^&]*)/i.exec(uri)?.[1];
  if (dn) {
    let name = dn.replace(/\+/g, " ");
    try { name = decodeURIComponent(name); } catch { /* keep the raw text */ }
    name = name.replace(KEEP_DOT, "\uE000").replace(/[._]/g, " ").replace(/\uE000/g, ".").replace(/\s+/g, " ").trim();
    if (name) return shorten(name, TITLE_MAX);
  }
  const hash = /btih:([0-9a-z]+)/i.exec(uri)?.[1];
  return hash ? `Magnet ${index + 1} (${hash.slice(0, 8)})` : `Magnet ${index + 1}`;
}

/** A language code as its name ("eng" becomes "English"); the code itself when the name is not known. */
export function languageName(code: string): string {
  const parts = code.split(/[,\s]+/).filter(Boolean);
  if (parts.length === 0) return code;
  let names: Intl.DisplayNames | null = null;
  try { names = new Intl.DisplayNames(["en"], { type: "language" }); } catch { names = null; }
  return parts.map((part) => {
    try { return names?.of(part) ?? part; } catch { return part; }
  }).join(", ");
}

const splitPath = (p: string): string[] => p.split(/[\\/]+/).filter(Boolean);

/** A file shown by its name; when another path has the same name, add the parent folder. */
export function fileTitle(path: string, allPaths: string[]): string {
  const parts = splitPath(path);
  const name = parts[parts.length - 1] ?? path;
  const clash = allPaths.some((p) => {
    if (p === path) return false;
    const o = splitPath(p);
    return o[o.length - 1] === name;
  });
  const parent = parts[parts.length - 2];
  return clash && parent ? `${name} (in ${parent})` : name;
}

export function sizeText(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "unknown size";
  const GB = 1024 ** 3;
  const MB = 1024 ** 2;
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  return `${Math.round(bytes / MB)} MB`;
}

export function friendlyError(err: unknown): { message: string; details: string | null } {
  const details = err instanceof Error ? err.message : typeof err === "string" ? err : null;
  const status = err instanceof SuiteApiError ? err.status : err instanceof TypeError ? 0 : -1;
  let message: string;
  switch (status) {
    case 0: message = "The app is not answering. Check that it is still running, then try again."; break;
    case 409: message = "The app is busy with another job. Wait for it to finish, then try again."; break;
    case 422:
    case 400: message = "Something in the request was not accepted. Check your choices and try again."; break;
    case 404:
      message = err instanceof SuiteApiError && /path not found/i.test(err.detail)
        ? "One of the files could not be found. Check the paths and try again."
        : "That item is no longer available. Start a new comparison.";
      break;
    case 503: message = "The comparison engine is not available right now. Restart the app and try again."; break;
    default: message = "Something went wrong. Try again; if it keeps happening, open the app log.";
  }
  return { message, details: details || null };
}

/** Backend reasons for a version that could not be read, in the older and the newer wording, as one plain sentence. */
const REASONS: Record<string, string> = {
  "could not be read": "The app could not read this file.",
  "could not be probed": "The app could not read this file's details. It may be damaged or still downloading.",
};

const asKey = (reason: string) => reason.trim().replace(/\.$/, "").toLowerCase();

/** One plain sentence for a backend reason (a known one is replaced; anything else is shown as it is). */
export function plainReason(reason: string): string {
  const known = REASONS[asKey(reason)];
  return known ?? reason.trim();
}

/** The same, always starting with a capital letter and ending with a full stop (for a line that stands alone). */
export function reasonSentence(reason: string | null, fallback = "The app could not read this version."): string {
  const text = plainReason(reason && reason.trim() !== "" ? reason : fallback);
  const capital = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}
