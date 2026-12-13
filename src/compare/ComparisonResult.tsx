import type { ReactNode } from "react";
import { RankResult } from "../suite/RankResult";
import { VerdictBadge } from "../suite/VerdictBadge";
import { estimateText } from "../suite/messages";
import {
  confidenceWord, EVIDENCE_LEGEND_TEXT, firstSentence, foldIssues, hdrBadge, hdrWord, issueLine, objectAudioOf, ordinal, recordName,
  resolutionLabel, scoreText, verdictLabel,
} from "../suite/verdict";
import type { DevicesDocument, Issue, RankDevice, RankRow, ScoreRecord } from "../suite/types";
import { Disclosure, Notice, fileTitle, magnetTitle, plainReason } from "../ui";
import { shortNames } from "./names";
import { FactsTable } from "./FactsTable";
import { ReportPanel } from "./ReportPanel";
import { deviceLabel, playerLabel } from "./types";
import type { QuickDocument, QuickGroup, QuickOrder, RankAnswer, RunResult } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
/** Prototype-safe lookup: backend keys never reach Object.prototype. */
const own = (v: unknown, k: string): unknown => (isObj(v) && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** "HDR10 (Dolby Vision layer ignored)" becomes "HDR10": engine remarks in brackets are not for this screen. */
const hdrPlain = (v: string): string => hdrWord(v.replace(/\s*\([^)]*\)/g, "").trim() || v);

const STAGE_NAMES: Record<string, string> = {
  planning: "planning", selection: "file choice", facts: "reading facts", quick: "quick estimate", pixels: "picture comparison",
  rank: "ranking", report: "reports",
};
const STATUS_TEXT: Record<QuickGroup["status"], string> = { estimated: "estimate", tie: "tie", insufficient: "not enough information" };
const SETTINGS_TEXT = "The device answer was withheld because your settings or the device rules changed during the run. "
  + "Run it again to get the device answer with the new rules.";
const VERDICT_ORDER = ["PLAYS_WELL", "PLAYS_DEGRADED", "RISKY", "WONT_PLAY"];

// ── names ─────────────────────────────────────────────────────────────────────

/** Short device word for sentences: "TV", "laptop", "tablet". */
function deviceWord(id: string | null): string {
  if (id === "sony_bravia_8_ii") return "TV";
  if (id === "vivobook_pro_16x") return "laptop";
  if (id === "galaxy_tab_s9_ultra") return "tablet";
  return deviceLabel(id);
}

/** "Just Player on the TV (ExoPlayer based)" becomes "Just Player". */
function shortPlayer(label: string): string {
  return label.replace(/\s*\([^)]*\)/g, "").replace(/\s+on the TV\b/i, "").trim() || label;
}

interface Version { id: string | null; title: string; short: string; reason: string | null; readable: boolean }

/** One entry per submitted version, in the order they were added, named with the shared name helpers. */
function versionsOf(result: RunResult): { list: Version[]; names: Map<string, string>; shorts: Map<string, string> } {
  const candidates = result.snapshot.candidates;
  const paths = candidates.filter((c) => c.kind === "file" && c.path !== null).map((c) => c.path as string);
  const names = new Map<string, string>();
  const shorts = new Map<string, string>();
  const titles = candidates.map((c) => c.kind === "file" ? fileTitle(c.path ?? "", paths) : "");
  let n = 0;
  candidates.forEach((c, i) => { if (c.kind !== "file") titles[i] = magnetTitle(c.uri ?? "", n++); });
  const shortList = shortNames(titles);
  const list = candidates.map((c, i): Version => {
    const title = titles[i];
    const failure = result.failures.find((f) => f.candidate_id === c.candidate_id);
    if (c.record_id !== null) { names.set(c.record_id, title); shorts.set(c.record_id, shortList[i]); }
    return {
      id: c.record_id, title, short: shortList[i], readable: c.record_id !== null && c.status === "ready",
      reason: c.record_id !== null && c.status === "ready" ? null
        : plainReason(c.reason ?? failure?.message ?? "This version could not be read."),
    };
  });
  for (const f of result.facts) if (!names.has(f.id)) names.set(f.id, recordName(f as unknown as ScoreRecord));
  return { list, names, shorts };
}

// ── picking the answer ──────────────────────────────────────────────────────────

interface Choice {
  state: "winner" | "tie" | "none";
  ids: string[];
  /** id to the place shown for it ("2nd") and its number (for sorting). */
  places: Map<string, { text: string; n: number }>;
  confidence: string | null;
  noneReason: string | null;
  /** Why the winner leads, from file details (Quick only). */
  edge: string | null;
}

const place = (n: number | null | undefined, index: number): { text: string; n: number } => {
  const k = typeof n === "number" ? n : index + 1;
  return { text: ordinal(k), n: k };
};
const empty = (reason: string, places = new Map<string, { text: string; n: number }>()): Choice =>
  ({ state: "none", ids: [], places, confidence: null, noneReason: reason, edge: null });

/** Why no winner can be named from the coverage alone, or null when the readable versions can be ordered. */
function gateReason(result: RunResult, stageOk: boolean, needsPairs: boolean): string | null {
  const c = result.coverage;
  if (result.snapshot.stage === "cancelled") return "This run was cancelled before the versions were put in order.";
  if (c.readable === 0) return "None of the versions could be read.";
  if (c.readable < 2) return "Only one version could be read, so there is nothing to compare it with.";
  if (needsPairs && c.completed_pairs < (c.readable * (c.readable - 1)) / 2) {
    return `Only ${c.completed_pairs} of ${(c.readable * (c.readable - 1)) / 2} picture comparisons finished, so the versions that could be read are not fully in order.`;
  }
  if (!stageOk) return "This run stopped with a problem before the versions were put in order.";
  return null;
}

const observed = (basis: unknown, id: string): { o: unknown; k: unknown } => ({ o: own(own(basis, id), "observed"), k: own(own(basis, id), "known") });

/** What the first version has over the next one, from the file details a Quick estimate uses. */
function quickEdge(order: QuickOrder, winner: string): string | null {
  const top = order.groups.find((g) => g.ids.includes(winner));
  const next = order.groups.filter((g) => g.rank !== null && top !== undefined && g.rank > (top.rank ?? 0))
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
  const other = next?.ids[0];
  if (top === undefined || other === undefined) return null;
  const a = observed(top.basis, winner), b = observed(next.basis, other);
  const both = (key: string) => own(a.k, key) === true && own(b.k, key) === true;
  const list = (v: unknown, key: string) => { const x = own(v, key); return Array.isArray(x) ? x.length : 0; };
  const phrases: string[] = [];
  if (both("hdr") && list(a.o, "hdr") > list(b.o, "hdr")) phrases.push("better HDR");
  const wa = num(own(a.o, "width")), wb = num(own(b.o, "width"));
  if (both("width") && wa !== null && wb !== null && wa > wb) phrases.push("the higher resolution");
  const lossless = (v: unknown) => { const x = own(v, "lossless_audio"); return Array.isArray(x) && x.some((t) => t === true); };
  if (both("lossless_audio") && lossless(a.o) && !lossless(b.o)) phrases.push("lossless audio");
  const ba = num(own(a.o, "bitrate")), bb = num(own(b.o, "bitrate"));
  if (both("bitrate") && ba !== null && bb !== null && ba > bb) phrases.push("the highest bitrate");
  return phrases.length ? phrases.slice(0, 2).join(" and ") : null;
}

/** Quick: the winner among the readable versions is the single id of the rank 1 group, unless that group could not
 *  be ordered (insufficient) or holds a tie. `winner_ids` is empty whenever coverage is incomplete, so it is not used. */
function quickPick(order: QuickOrder | undefined, gate: string | null, word: string | null = null): Choice {
  if (order === undefined) return empty("The run did not make an estimate for this question.");
  const places = new Map<string, { text: string; n: number }>();
  order.groups.forEach((g) => {
    for (const id of g.ids) {
      if (g.status === "insufficient" || g.rank === null) {
        const wont = str(own(own(own(g.basis, id), "playback"), "verdict")) === "WONT_PLAY";
        places.set(id, wont ? { text: "Will not play", n: 97 } : { text: "Not enough information", n: 90 });
      }
      else places.set(id, { text: g.ids.length > 1 ? `Tie for ${ordinal(g.rank)}` : ordinal(g.rank), n: g.rank });
    }
  });
  const top = order.groups.find((g) => g.rank === 1);
  if (gate !== null) return empty(gate, places);
  if (top === undefined || top.status === "insufficient") {
    const ids = order.groups.flatMap((g) => g.ids);
    const nonePlay = word !== null && ids.length > 0 && !order.groups.some((g) => g.rank !== null)
      && ids.every((id) => str(own(own(own(order.groups.find((g) => g.ids.includes(id))?.basis, id), "playback"), "verdict")) === "WONT_PLAY");
    if (nonePlay) return empty(`None of the versions that could be read will play on your ${word}.`, places);
    return empty("The file details are not enough to put the versions that could be read in order.", places);
  }
  const confidence = "estimate from file details";
  if (top.status === "tie" || top.ids.length > 1) return { state: "tie", ids: top.ids, places, confidence, noneReason: null, edge: null };
  return { state: "winner", ids: [top.ids[0]], places, confidence, noneReason: null, edge: quickEdge(order, top.ids[0]) };
}

const inGroup = (g: string[], row: { id: string; label: string }) => g.includes(row.label) || g.includes(row.id);

/** Full overall (device-neutral): first place by measured picture quality. */
function fullOverallPick(doc: RankAnswer, gate: string | null): Choice {
  const rows = [...doc.quality].sort((a, b) => a.rank - b.rank);
  const places = new Map<string, { text: string; n: number }>();
  rows.forEach((r, i) => places.set(r.id, r.quality_score === null ? { text: "Not compared", n: 95 } : place(r.rank, i)));
  if (gate !== null) return empty(gate, places);
  const top = rows.filter((r) => r.rank === 1 && r.quality_score !== null);
  if (top.length === 0) return empty("The measured order has no clear first place.", places);
  if (top.length > 1) return { state: "tie", ids: top.map((r) => r.id), places, confidence: null, noneReason: null, edge: null };
  const second = rows.find((r) => r.rank > 1 && r.quality_score !== null);
  const same = second !== undefined && (doc.same_picture_groups ?? []).some((g) => g.length > 1 && inGroup(g, top[0]) && inGroup(g, second));
  const confidence = same ? "same picture" : confidenceWord(top[0].quality_score, second?.quality_score ?? null);
  return { state: "winner", ids: [top[0].id], places, confidence, noneReason: null, edge: null };
}

/** Full for one player on the chosen device: first place by device ranking (picture and playback together). */
function fullDevicePick(d: RankDevice | undefined, doc: RankAnswer, gate: string | null, word: string): Choice {
  if (d === undefined) return empty("The run did not rank this device.");
  const rows = [...d.ranking].sort((a, b) => (a.device_rank ?? 99) - (b.device_rank ?? 99));
  const places = new Map<string, { text: string; n: number }>();
  rows.forEach((r, i) => places.set(r.id, place(r.device_rank, i)));
  for (const r of d.will_not_play ?? []) places.set(r.id, { text: "Will not play", n: 97 });
  for (const r of d.not_compared ?? []) places.set(r.id, { text: "Not compared", n: 95 });
  if (gate !== null) return empty(gate, places);
  if (rows.length === 0) return empty(`None of the versions that could be read will play on your ${word}.`, places);
  const top = rows.filter((r, i) => (r.device_rank ?? i + 1) === 1);
  if (top.length > 1) return { state: "tie", ids: top.map((r) => r.id), places, confidence: null, noneReason: null, edge: null };
  const second = rows.find((r, i) => (r.device_rank ?? i + 1) > 1 && r.quality_score != null);
  const first = top[0];
  const same = second !== undefined && (doc.same_picture_groups ?? []).some((g) => g.length > 1 && inGroup(g, first) && inGroup(g, second));
  const behind = first.quality_score != null && second?.quality_score != null && first.quality_score < second.quality_score;
  const confidence = same ? "same picture" : behind ? `better playback on your ${word}`
    : confidenceWord(first.quality_score ?? null, second?.quality_score ?? null);
  return { state: "winner", ids: [first.id], places, confidence, noneReason: null, edge: null };
}

// ── players ──────────────────────────────────────────────────────────────────────

interface PRow { verdict: string; score: number | null; hdr: string | null; audio: string | null }
interface PlayerView { key: string; label: string; rows: Map<string, PRow>; top: string[] }

function quickView(order: QuickOrder, key: string, label: string): PlayerView {
  const rows = new Map<string, PRow>();
  for (const g of order.groups) {
    for (const id of g.ids) {
      const pb = own(own(g.basis, id), "playback");
      if (!isObj(pb)) continue;
      rows.set(id, { verdict: str(pb.verdict) ?? "unknown", score: num(pb.score), hdr: str(pb.effective_hdr), audio: str(pb.effective_audio) });
    }
  }
  const top = order.groups.find((g) => g.rank === 1 && g.status !== "insufficient");
  return { key, label, rows, top: top?.ids ?? [] };
}

function fullView(d: RankDevice, key: string, label: string): PlayerView {
  const rows = new Map<string, PRow>();
  const all: RankRow[] = [...d.ranking, ...(d.will_not_play ?? []), ...(d.not_compared ?? [])];
  for (const r of all) rows.set(r.id, { verdict: String(r.verdict), score: num(r.playback_score), hdr: r.effective_hdr ?? null, audio: r.effective_audio ?? null });
  return { key, label, rows, top: d.ranking.filter((r, i) => (r.device_rank ?? i + 1) === 1).map((r) => r.id) };
}

/** "A", "A and B", "A, B and C". */
function joinNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const verdictIndex = (v: string) => { const i = VERDICT_ORDER.indexOf(v); return i === -1 ? VERDICT_ORDER.length : i; };

/** One highlighted line when another player does better than the chosen one, or null. */
function betterPlayerLine(primary: PlayerView, alternatives: PlayerView[], winner: string, nameOf: (id: string) => string): string | null {
  let best: { gain: number; line: string } | null = null;
  for (const alt of alternatives) {
    const before = primary.rows.get(winner), after = alt.rows.get(winner);
    let gain = 0, why = "", instead = false;
    if (before !== undefined && after !== undefined) {
      const verdictGain = verdictIndex(before.verdict) - verdictIndex(after.verdict);
      const scoreGain = (after.score ?? 0) - (before.score ?? 0);
      if (verdictGain > 0 || (verdictGain === 0 && scoreGain >= 5)) {
        gain = verdictGain * 100 + scoreGain;
        const mine = shortPlayer(primary.label);
        why = after.hdr !== null && before.hdr !== null && hdrPlain(after.hdr) !== hdrPlain(before.hdr)
          ? `${hdrPlain(after.hdr)} plays there. ${mine} shows only ${hdrPlain(before.hdr)}.`
          : after.audio !== null && after.audio !== before.audio
            ? `${after.audio} sound plays there. ${mine} ${before.audio ? `plays ${before.audio} sound instead` : "does not play that sound"}.`
            : `It plays with fewer problems there. ${mine} has more problems with it.`;
      }
    }
    if (gain === 0 && alt.top.length === 1 && alt.top[0] !== winner) {
      gain = 1;
      instead = true;
      why = `${nameOf(alt.top[0])} comes first instead.`;
    }
    if (gain > 0 && (best === null || gain > best.gain)) best = { gain, line: instead ? `In ${shortPlayer(alt.label)}, ${why}` : `Even better in ${shortPlayer(alt.label)}: ${why}` };
  }
  return best?.line ?? null;
}

// ── answer card ──────────────────────────────────────────────────────────────────

interface CardModel {
  id: string;
  question: string;
  pick: Choice;
  label: string;
  headline: string;
  /** Full names under the short headline (only those that differ from it). */
  fullNames: string[];
  reason: string;
  badges: string[];
  better: string | null;
  others: Array<{ key: string; name: string; short: string; readable: boolean; place: string; note: string; n: number }>;
  otherNote: string;
  word: string | null;
  pills: boolean;
  good: boolean;
}

function verdictBadge(verdict: string, word: string): string {
  if (verdict === "PLAYS_WELL") return `Plays well on your ${word}`;
  if (verdict === "PLAYS_DEGRADED") return `Plays with a loss on your ${word}`;
  if (verdict === "RISKY") return `May not play on your ${word}`;
  if (verdict === "WONT_PLAY") return `Will not play on your ${word}`;
  return `${verdictLabel(verdict)} on your ${word}`;
}

function playSentence(row: PRow | undefined, word: string, player: string): string {
  const shown = row?.hdr != null && hdrPlain(row.hdr) !== "SDR" ? hdrPlain(row.hdr) : null;
  if (row === undefined) return "";
  if (row.verdict === "PLAYS_WELL") return shown !== null ? `${shown} plays on your ${word} with ${player}` : `It plays well on your ${word} with ${player}`;
  if (row.verdict === "PLAYS_DEGRADED") return `It plays on your ${word} with ${player}, but with some loss`;
  if (row.verdict === "RISKY") return `It may not play well on your ${word} with ${player}`;
  return `It will not play on your ${word} with ${player}`;
}

function detailsNote(record: unknown): string {
  const parts = [resolutionLabel(record), hdrBadge(record), ...objectAudioOf(record)].filter((x): x is string => x !== null && x !== "");
  return parts.length ? parts.join(", ") : "not known";
}

function QuickPlayback({ playback }: { playback: unknown }) {
  const verdict = str(own(playback, "verdict")) ?? "unknown";
  const issues = own(playback, "issues");
  const { issues: list, hdrNote } = foldIssues(Array.isArray(issues) ? issues as Issue[] : []);
  const score = num(own(playback, "score"));
  const range = own(playback, "score_range");
  return <>
    <VerdictBadge verdict={verdict} evidence={str(own(playback, "evidence"))} />
    <p>You will see: {str(own(playback, "effective_hdr")) ?? "not known"}; audio: {str(own(playback, "effective_audio")) ?? "none"}</p>
    {score !== null && <p>Playback rule score: {scoreText(score, Array.isArray(range) ? range as number[] : undefined)}</p>}
    {(list.length > 0 || hdrNote) && <ul className="suite-issues">
      {list.map((issue, i) => <li key={`${i}-${issue.code}`} data-severity={issue.severity}>{issueLine(issue)}</li>)}
      {hdrNote && <li data-severity="info">{hdrNote}</li>}
    </ul>}
  </>;
}

function OverallFacts({ basis }: { basis: Obj | undefined }) {
  const known = own(basis, "known");
  const seen = own(basis, "observed");
  const k = (name: string) => own(known, name) === true;
  const width = num(own(seen, "width"));
  const bitrate = num(own(seen, "bitrate"));
  const hdr = own(seen, "hdr");
  const lossless = own(seen, "lossless_audio");
  const parts = [
    k("width") && width !== null ? `${width} px wide` : "width not known",
    k("hdr") ? (Array.isArray(hdr) && hdr.length ? `HDR: ${hdr.map((h) => hdrWord(String(h))).join(", ")}` : "SDR") : "HDR not known",
    k("bitrate") && bitrate !== null ? `${Math.round(bitrate)} kb/s` : "bitrate not known",
    k("lossless_audio") ? (Array.isArray(lossless) && lossless.length ? `lossless audio: ${lossless.map(String).join(", ")}`
      : "no lossless audio") : "lossless audio not known",
  ];
  return <>{parts.join("; ")}</>;
}

function QuickTable({ order, name, device, caption }: {
  order: QuickOrder; name: (id: string) => string; device: boolean; caption: string;
}) {
  const limitations = [...new Set(order.groups.flatMap((g) => g.limitations))];
  return <>
    <div className="ui-table-wrap">
      <table className="ui-table" aria-label={caption}>
        <thead>
          <tr>
            <th scope="col">Version</th><th scope="col">Place</th>
            <th scope="col">{device ? "Playback on this player" : "Facts behind the order"}</th>
          </tr>
        </thead>
        <tbody>
          {order.groups.flatMap((g, gi) => g.ids.map((id) => <tr key={`${gi}-${id}`}>
            <td className="compare-name">{name(id)}</td>
            <td>{g.rank !== null ? `${ordinal(g.rank)}, ${STATUS_TEXT[g.status] ?? g.status}${g.status === "tie" ? ` (${g.ids.length} versions)` : ""}`
              : str(own(own(own(g.basis, id), "playback"), "verdict")) === "WONT_PLAY" ? "will not play" : STATUS_TEXT[g.status] ?? g.status}</td>
            <td>{device ? <QuickPlayback playback={own(own(g.basis, id), "playback")} />
              : <OverallFacts basis={own(g.basis, id) as Obj | undefined} />}</td>
          </tr>))}
        </tbody>
      </table>
    </div>
    {limitations.length > 0 && <ul className="compare-limits" aria-label={`Limits of ${caption}`}>
      {limitations.map((l, i) => <li key={i}>{l}</li>)}
    </ul>}
  </>;
}

function SettingsLine({ doc }: { doc: unknown }) {
  // Only whether owner settings were used; the nested settings file path is never shown.
  const settings = own(doc, "settings");
  if (!isObj(settings)) return null;
  const applied = num(settings.applied_count) ?? 0;
  return <p className="compare-muted">{settings.loaded === true
    ? `Your owner settings were used for this run${applied ? ` (${applied} rule change(s) applied)` : ""}.`
    : "No owner settings file was loaded, so the device's standard rules were used."}</p>;
}

function AnswerCard({ model, first }: { model: CardModel; first: boolean }) {
  const { pick } = model;
  return <section className="compare-question" aria-label={model.question}>
    <p className="compare-question-title">{model.question}</p>
    <div className={`ui-card compare-card${model.good ? " compare-winner" : ""}`}>
      <div className="compare-kicker">{model.label}</div>
      <h2 className="ui-card-title compare-keep" id={first ? "compare-answer-title" : undefined} tabIndex={first ? -1 : undefined}>
        {model.headline}
      </h2>
      {model.fullNames.map((n) => <p key={n} className="compare-fullname">{n}</p>)}
      <p className="compare-reason">{model.reason}</p>
      {model.word !== null && <p className="compare-confidence">Confidence: {model.word}</p>}
      {model.badges.length > 0 && <ul className="compare-pills compare-badges" aria-label="Facts about this version">
        {model.badges.map((b) => <li key={b} className="pill compare-badge">{b}</li>)}
      </ul>}
      {model.better !== null && <div className="compare-better">{model.better}</div>}
      {model.pills && <ul className="compare-pills compare-places" aria-label="Order of the other versions">
        {model.others.filter((o) => o.readable).map((o) => <li key={o.key} className="pill compare-badge"><strong>{o.place}</strong>{" "}{o.short}</li>)}
      </ul>}
      {model.others.length > 0 && <div className="ui-table-wrap">
        <table className="ui-table" aria-label={`${model.question}: other versions`}>
          <thead>
            <tr><th scope="col">{pick.state === "winner" ? "Other versions" : "Versions"}</th><th scope="col">Place</th>
              <th scope="col">{model.otherNote}</th></tr>
          </thead>
          <tbody>
            {model.others.map((o) => <tr key={o.key}>
              <td className="compare-name">{o.name}</td><td>{o.place}</td><td className="compare-note">{o.note}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </div>
  </section>;
}

/** The answer-first view of one backend RunResult. Quick is never cast as a rank document: the discriminator is
 *  the result's measurement. Only the requested answers appear. When only unreadable versions are missing, the best
 *  of the readable ones is named and labelled as such; a winner is never claimed when the readable ones cannot be ordered. */
export function ComparisonResult({ result, devices }: { result: RunResult; devices: DevicesDocument | null }) {
  const r = result.request;
  const quick = result.measurement === "metadata";
  const { list: versions, names, shorts } = versionsOf(result);
  const nameOf = (id: string) => shorts.get(id) ?? names.get(id) ?? id;
  const fullOf = (id: string) => names.get(id) ?? id;
  const cov = result.coverage;
  const settingsChanged = result.failures.some((f) => f.kind === "settings_changed");
  const onlySettingsChanged = result.snapshot.stage === "error" && result.failures.length > 0
    && result.failures.every((f) => f.kind === "settings_changed");
  const stageOk = result.snapshot.stage === "done" || onlySettingsChanged;
  const word = deviceWord(r.device);
  const player = playerLabel(devices, r.device, r.primary_player);
  const key = `${r.device}/${r.primary_player}`;
  const wantsOverall = r.results !== "device";
  const wantsDevice = r.results !== "overall";
  const quickDoc = quick && result.device !== null ? result.device as QuickDocument : null;
  const rankDevice = !quick && result.device !== null ? result.device as RankAnswer : null;
  const quickPrimary = quickDoc !== null ? own(quickDoc.devices, key) as QuickOrder | undefined : undefined;
  const rankPrimary = rankDevice !== null ? own(rankDevice.devices, key) as RankDevice | undefined : undefined;
  const factsById = new Map(result.facts.map((f) => [f.id, f as unknown]));
  const gate = gateReason(result, stageOk, !quick);

  // Other players on the chosen device (for the "Even better in" line and the players list).
  const alternatives: PlayerView[] = [];
  let primaryView: PlayerView | null = null;
  if (quickDoc !== null) {
    if (quickPrimary !== undefined) primaryView = quickView(quickPrimary, key, player);
    for (const alt of quickDoc.alternatives) {
      if (alt.device === r.device && alt.player !== r.primary_player) {
        alternatives.push(quickView(alt.order, `${alt.device}/${alt.player}`, playerLabel(devices, alt.device, alt.player)));
      }
    }
  } else if (rankDevice !== null) {
    if (rankPrimary !== undefined) primaryView = fullView(rankPrimary, key, player);
    for (const [k, d] of Object.entries(rankDevice.devices)) {
      if (k !== key && k.startsWith(`${r.device}/`)) alternatives.push(fullView(d, k, playerLabel(devices, r.device, k.slice(k.indexOf("/") + 1))));
    }
  }

  function card(kind: "overall" | "device"): CardModel {
    const device = kind === "device";
    const question = device ? `Best for your ${word}` : "Best overall";
    const base = { id: kind, question, fullNames: [] as string[], others: [] as CardModel["others"], badges: [] as string[], better: null, word: null, pills: false, good: false, otherNote: device ? `On your ${word}` : "Details" };
    const missing = device ? result.device === null : result.overall === null;
    if (missing) {
      return { ...base, pick: empty(result.snapshot.stage === "cancelled" ? "You cancelled this run." : "The run stopped before this answer was ready."), label: "No answer yet", headline: "No winner",
        reason: device && settingsChanged ? SETTINGS_TEXT : result.snapshot.stage === "cancelled" ? "You cancelled this run." : "The run stopped before this answer was ready. Run it again to get one." };
    }
    let pick: Choice;
    if (!device) {
      pick = quick ? quickPick(result.overall as QuickOrder, gate) : fullOverallPick(result.overall as RankAnswer, gate);
    } else if (quickDoc !== null) {
      pick = quickPick(quickPrimary, gate, word);
    } else {
      pick = fullDevicePick(rankPrimary, rankDevice as RankAnswer, gate, word);
    }
    const view = device ? primaryView : null;
    const winner = pick.state === "winner" ? pick.ids[0] : null;
    const record = winner !== null ? factsById.get(winner) : undefined;
    const readableCount = cov.readable;
    const bestOf = cov.readable < cov.submitted;
    const label = pick.state === "winner" ? (bestOf ? `Best of the ${readableCount} versions that could be read` : "Keep this one")
      : pick.state === "tie" ? "No single winner" : "No answer yet";
    const headline = pick.state === "winner" ? nameOf(pick.ids[0])
      : pick.state === "tie" ? `Tie: ${joinNames(pick.ids.map(nameOf))}` : "No winner";
    const fullNames = pick.state === "none" ? [] : pick.ids.filter((id) => fullOf(id) !== nameOf(id)).map(fullOf);

    // One reason sentence.
    let reason: string;
    if (pick.state === "none") reason = pick.noneReason ?? "";
    else if (pick.state === "tie") reason = device ? `These versions rank equally on your ${word}.` : "These versions rank equally, so any of them is fine.";
    else {
      const second = [...pick.places.entries()].find(([, p]) => p.n === 2)?.[0];
      const edge = quick ? pick.edge
        : pick.confidence === "same picture" ? `its picture looks the same as ${second !== undefined ? nameOf(second) : "the next one"}`
          : device && view !== null && rankPrimary?.ranking.find((x) => x.id === winner)?.quality_rank !== 1
            ? `it plays better on your ${word}` : "it has the best picture in the comparison";
      const play = device && view !== null ? playSentence(view.rows.get(pick.ids[0]), word, shortPlayer(player)) : "";
      if (play !== "") reason = `${play}${edge ? `, and ${quick ? `it has ${edge}` : edge}` : ""}.`;
      else if (quick) reason = edge ? `It ranks first on the file details: it has ${edge}.` : "It ranks first on the file details.";
      else reason = pick.confidence === "same picture" ? `Its picture looks the same as ${second !== undefined ? nameOf(second) : "the next one"}, so either is fine.`
        : "It has the best picture in the measured comparison.";
      reason = firstSentence(reason);
    }

    const badges: string[] = [];
    if (record !== undefined) {
      const row = view?.rows.get(pick.ids[0]);
      if (row !== undefined) badges.push(verdictBadge(row.verdict, word));
      const hdr = hdrBadge(record); if (hdr !== null) badges.push(hdr);
      badges.push(...objectAudioOf(record));
      const res = resolutionLabel(record); if (res !== null) badges.push(res);
    }
    if (quick && pick.state === "winner") badges.push("Estimate from file details");

    // The other versions, in order.
    const winnerSet = new Set(pick.state === "none" ? [] : pick.ids);
    const others = versions.filter((v) => v.id === null || !winnerSet.has(v.id)).map((v, i) => {
      const p = v.id !== null ? pick.places.get(v.id) : undefined;
      const row = v.id !== null ? view?.rows.get(v.id) : undefined;
      const note = !v.readable ? (v.reason ?? "")
        : device ? (row !== undefined ? `${verdictLabel(row.verdict)}${row.hdr ? `, ${hdrPlain(row.hdr)}` : ""}` : "not known")
          : detailsNote(v.id !== null ? factsById.get(v.id) : undefined);
      return { key: `${v.id ?? "x"}-${i}`, name: v.title, short: v.short, readable: v.readable, place: v.readable ? (p?.text ?? "Not compared") : "Not compared", note, n: v.readable ? (p?.n ?? 95) : 99 };
    }).sort((a, b) => a.n - b.n);

    const better = device && winner !== null && view !== null ? betterPlayerLine(view, alternatives, winner, nameOf) : null;
    const word2 = pick.state === "winner" || pick.state === "tie" ? pick.confidence : null;
    return {
      ...base, pick, label, headline, fullNames, reason, badges, better, others, word: word2,
      pills: pick.state === "winner" && others.filter((o) => o.readable).length >= 2,
      good: pick.state === "winner",
    };
  }

  const cards: CardModel[] = [];
  if (wantsOverall) cards.push(card("overall"));
  if (wantsDevice) cards.push(card("device"));

  // Problems that are not about one unreadable version (those sit in the card).
  const problems: ReactNode[] = [];
  if (result.snapshot.stage === "cancelled") problems.push("This run was cancelled; anything shown is partial.");
  if (result.snapshot.stage === "error") {
    problems.push(onlySettingsChanged && result.overall !== null
      ? "The Best overall answer is complete; only the device answer was withheld."
      : "This run stopped with a problem; anything shown is partial.");
  }
  const said = new Set<string>(versions.filter((v) => !v.readable).map((v) => v.reason ?? ""));
  for (const f of result.failures) {
    if (f.kind !== "settings_changed" && f.candidate_id === null) {
      // The same failure can be recorded at two stages (reading facts, then the quick estimate): say it once.
      const text = plainReason(f.message);
      if (said.has(text)) continue;
      said.add(text);
      problems.push(`${text} (${STAGE_NAMES[f.stage] ?? f.stage})`);
      continue;
    }
    if (f.kind === "settings_changed") problems.push("Your settings or the device rules changed during the run, so no device ranking was made. The finished picture comparisons were kept. Run it again to use the new rules.");
  }

  const p = result.provenance;
  const rules = Object.entries(p.rules_versions);
  const versionTitles = versions.map((v) => v.title);
  const scoreDoc = !quick ? (result.overall ?? result.device) as RankAnswer | null : null;
  const players = [primaryView, ...alternatives].filter((v): v is PlayerView => v !== null);

  return <div className="compare-result">
    <section className="compare-cards" aria-label="Answer">
      {cards.map((m, i) => <AnswerCard key={m.id} model={m} first={i === 0} />)}
    </section>

    {problems.length > 0 && <section aria-label="What is missing" className="compare-problems-list">
      {problems.map((t, i) => <Notice key={i}>{t}</Notice>)}
    </section>}

    <div className="compare-details">
      <Disclosure summary="File details"><FactsTable records={result.facts as unknown as ScoreRecord[]} names={names} /></Disclosure>

      {wantsDevice && result.device !== null && <Disclosure summary={`Every player on your ${word}`}>
        {quickDoc !== null ? <>
          <SettingsLine doc={quickDoc} />
          {players.map((v, i) => {
            const order = i === 0 ? quickPrimary : quickDoc.alternatives.find((a) => `${a.device}/${a.player}` === v.key)?.order;
            return order === undefined ? null : <section key={v.key} aria-label={`${i === 0 ? "Your player" : "Alternative player"}: ${v.label}`} className="compare-player">
              <p className="compare-label">{i === 0 ? "Your player" : "Alternative player"}: {v.label}</p>
              <QuickTable order={order} name={nameOf} device caption={`Playback estimate for ${v.label}`} />
            </section>;
          })}
        </> : rankDevice !== null && <>
          <SettingsLine doc={rankDevice} />
          <RankResult doc={rankDevice} devices={devices} showOverall={false} showNotices={false} unified selectedPlayer={key} />
        </>}
      </Disclosure>}

      <Disclosure summary="Reports"><ReportPanel reports={result.reports} versions={versionTitles} /></Disclosure>

      <Disclosure summary="How this answer was made">
        <ul className="compare-plain-list">
          <li>{quick ? "File details only. The picture was not measured." : "Measured picture comparison of every pair of the versions that could be read."}</li>
          <li>{cov.readable} of {cov.submitted} versions could be read.</li>
          <li>{cov.expected_pairs > 0 && cov.readable > 1 ? `${cov.completed_pairs} of ${(cov.readable * (cov.readable - 1)) / 2} pairs compared`
            : "No picture pairs were needed (Quick reads file details only)."}</li>
          <li>Stages finished: {result.completed_stages.join(", ") || "none"}</li>
          <li>Made with comparison engine version {p.tool_version ?? "unknown"} (picture engine {p.engine_tag ?? "unknown"}, facts version {p.facts_version ?? "unknown"})</li>
          <li>Device rules: {rules.length ? rules.map(([k, v]) => `${k}: ${v}`).join(", ") : "none used"}</li>
          {result.estimate !== null && <li>{estimateText(result.estimate)}</li>}
          <li>Facts digest: {p.records_digest ?? "none"}</li>
          <li>Settings digest: {p.settings_digest ?? "none (no owner settings file)"}</li>
          <li>App build: {p.build_id ?? "not recorded"}</li>
        </ul>
        <p className="compare-label">Evidence</p>
        <p className="compare-muted">{EVIDENCE_LEGEND_TEXT}</p>
        {quick && result.overall !== null && <>
          <p className="compare-label">Facts behind the Best overall order</p>
          <QuickTable order={result.overall as QuickOrder} name={nameOf} device={false} caption="Best overall estimate" />
        </>}
        {scoreDoc !== null && <>
          <p className="compare-label">Raw picture scores</p>
          <p className="compare-muted">With two versions the scores always add up to 100, so read them as a share, not a grade.</p>
          <RankResult doc={{ ...scoreDoc, devices: {} }} devices={devices} unified />
        </>}
      </Disclosure>
    </div>
  </div>;
}
