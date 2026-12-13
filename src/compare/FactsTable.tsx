import { languageName, sizeText } from "../ui";
import type { ScoreRecord } from "../suite/types";
import { hdrSummary, objectAudioOf, partial, recordName, sizeLabel } from "../suite/verdict";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
/** Prototype-safe field lookup on backend data. */
const own = (v: unknown, k: string): unknown => (isObj(v) && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const NOT_KNOWN = "not known";

function coverageText(record: unknown): string {
  const coverage = str(own(own(record, "source"), "probe_coverage"));
  if (coverage === "full") return "whole file";
  if (coverage === null) return NOT_KNOWN;
  return "only part of the file";
}

function videoText(record: unknown): string | null {
  const video = own(record, "video");
  const codec = str(own(video, "codec"));
  if (codec === null) return null;
  const depth = num(own(video, "bit_depth"));
  return depth !== null ? `${codec}, ${depth}-bit` : codec;
}

function bitrateText(record: unknown): string | null {
  const kbps = num(own(own(record, "video"), "bitrate_kbps"));
  return kbps !== null && kbps > 0 ? `${Math.round(kbps)} kb/s` : null;
}

function soundLines(record: unknown): string[] {
  const tracks = own(record, "audio");
  if (!Array.isArray(tracks)) return [NOT_KNOWN];
  if (tracks.length === 0) return [partial(record) ? "none found in the part read" : "none found"];
  const kinds = tracks.map((t) => {
    const kind = [str(own(t, "codec")), str(own(t, "channels_label"))
      ?? (num(own(t, "channels")) ? `${num(own(t, "channels"))} ch` : null)].filter((x) => x !== null).join(" ");
    const lang = str(own(t, "lang"));
    return [kind, own(t, "lossless") === true ? "lossless" : null, lang !== null ? languageName(lang) : null]
      .filter((x) => x !== null && x !== "").join(", ");
  }).filter(Boolean);
  const objects = objectAudioOf(record);
  const unknown = tracks.some((t) => str(own(t, "object_audio"))?.toLowerCase() === "unknown");
  return [
    `${tracks.length} audio track${tracks.length === 1 ? "" : "s"}`,
    ...kinds,
    objects.length ? objects.join(" and ") : unknown ? "Atmos / DTS:X: not known" : "Atmos / DTS:X: not found",
  ];
}

function sizeCell(record: unknown): string {
  const size = num(own(own(record, "container"), "size_bytes"));
  const seconds = num(own(own(record, "container"), "duration_s"));
  const parts = [size !== null ? sizeText(size) : NOT_KNOWN];
  if (seconds !== null && seconds > 0) {
    parts.push(`${Math.round(seconds / 6) / 10} min${partial(record) ? " (from the header, not verified)" : ""}`);
  }
  return parts.join(", ");
}

function checksText(record: unknown): string {
  const verification = own(record, "verification");
  const vetoes = own(verification, "vetoes"), flags = own(verification, "flags");
  const parts: string[] = [];
  if (Array.isArray(vetoes) && vetoes.length) parts.push(`${vetoes.length} problem(s) that block playback`);
  if (Array.isArray(flags) && flags.length) parts.push(`${flags.length} warning(s)`);
  return parts.length ? parts.join(", ") : Array.isArray(vetoes) ? "no problems found" : NOT_KNOWN;
}

/** The run's frozen facts, one row per version. Missing observations read "not known"; partial magnet reads are
 *  marked. `names` maps a version id to the title shown for it. */
export function FactsTable({ records, names }: { records: ScoreRecord[]; names?: ReadonlyMap<string, string> }) {
  if (!Array.isArray(records) || records.length === 0) return <p className="compare-muted">No file facts were recorded for this run.</p>;
  const title = (r: ScoreRecord) => names?.get(r.id) ?? recordName(r);
  return <div className="ui-table-wrap">
    <table className="ui-table" aria-label="File details of every version">
      <thead>
        <tr>
          <th scope="col">Version</th><th scope="col">Picture</th><th scope="col">Sound</th><th scope="col">Size and length</th>
          <th scope="col">How much was read</th><th scope="col">File checks</th>
        </tr>
      </thead>
      <tbody>
        {records.map((r) => {
          const picture = [sizeLabel(r), videoText(r), hdrSummary(r), bitrateText(r)].filter((x) => x !== null) as string[];
          const caveats = own(own(r, "source"), "caveats");
          const notes = Array.isArray(caveats) ? caveats.filter((c): c is string => typeof c === "string") : [];
          return <tr key={r.id}>
            <th scope="row" className="compare-name">{title(r)}</th>
            <td>{picture.length ? picture.join(", ") : NOT_KNOWN}</td>
            <td>{soundLines(r).map((line, i) => <div key={i}>{line}</div>)}</td>
            <td>{sizeCell(r)}</td>
            <td>{coverageText(r)}{notes.length > 0 && <ul className="compare-limits">{notes.map((c, j) => <li key={j}>{c}</li>)}</ul>}</td>
            <td>{checksText(r)}</td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}
