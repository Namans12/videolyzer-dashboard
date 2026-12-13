import type { ReactElement } from "react";
import type { DevicesDocument, RankDocument } from "./types";
import { deviceOrder, formatCreditText, noLongDashes, scoreText } from "./verdict";
import { VerdictBadge } from "./VerdictBadge";

/** A real videosuite-rank/1 document. Defaults are the Advanced (all devices) view. In the unified result,
 *  `showOverall={false}` hides the neutral quality table (shown in its own Best overall panel), and
 *  `selectedPlayer` ("device/player" or a player id) puts the owner's chosen player first and labels the others as
 *  alternatives. Document-level notices (same picture, conflicts, stale/legacy/missing reports) always stay visible. */
export function RankResult({ doc, devices, showOverall = true, selectedPlayer, unified = false, showNotices = true }: {
  doc: RankDocument;
  devices: DevicesDocument | null;
  showOverall?: boolean;
  selectedPlayer?: string;
  /** The Compare screen's look: kit tables with the file name first. Off (Advanced) keeps the classic tables. */
  unified?: boolean;
  /** Document-level notices (same picture, conflicts, stale/legacy/missing reports). Always on in Advanced. */
  showNotices?: boolean;
}) {
  const table = unified ? "ui-table" : "suite-table";
  const wrap = (rows: ReactElement) => (unified ? <div className="ui-table-wrap">{rows}</div> : rows);
  const order = (devices?.devices ?? []).flatMap(d => d.players.map(p => `${d.id}/${p.id}`));
  const isSelected = (key: string) => selectedPlayer !== undefined
    && (key === selectedPlayer || (!selectedPlayer.includes("/") && key.endsWith(`/${selectedPlayer}`)));
  const keys = Object.keys(doc.devices).sort((a, b) => {
    if (isSelected(a) !== isSelected(b)) return isSelected(a) ? -1 : 1;
    const ai = order.indexOf(a);
    const bi = order.indexOf(b);
    return deviceOrder(a.split("/")[0]) - deviceOrder(b.split("/")[0])
      || (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || a.localeCompare(b);
  });
  return <div>
    {showOverall && <>
      <h3 className="suite-heading">Picture quality (device-neutral)</h3>
      {wrap(<table className={table}>
        <thead>
          <tr>
            {(unified ? ["File", "#", "Quality", "Pairs compared"] : ["#", "File", "Quality", "Pairs compared"]).map(h => <th key={h}>{h}</th>)}
          </tr>
        </thead>

        <tbody>
          {doc.quality.map(row => <tr key={row.id}>
            {unified ? <><td>{row.label}</td><td>{row.rank}</td></> : <><td>{row.rank}</td><td>{row.label}</td></>}
            <td>{row.quality_score?.toFixed(1) ?? "not compared"}</td>
            <td>{row.games}</td>
          </tr>)}
        </tbody>
      </table>)}
    </>}

    {showNotices && <>
    {doc.same_picture_groups?.filter(g => g.length > 1).map((g, i) => <p key={i}>
      Same picture: {g.join(" = ")}
    </p>)}

    {doc.head_to_head_conflicts?.map((c, i) => <p key={i}>
      Note: {c.winner} beat {c.ranked_above} head to head but ranks below it overall
      (quality scores are averages over all pairs of this set).
    </p>)}

    {!!doc.stale_reports?.length
      && <p>
        Ignored {doc.stale_reports.length} stale report(s) (made from files that have changed since,
        or by an older comparison engine): {doc.stale_reports.map(
          r => `${r.name1} vs ${r.name2} (${noLongDashes(r.reason)})`
        ).join(", ")}
      </p>}

    {!!doc.legacy_reports?.length
      && <p>
        {doc.legacy_reports.length} older report(s) could not be checked against the current files: {doc.legacy_reports.map(
          r => `${r.name1} vs ${r.name2}`
        ).join(", ")}
      </p>}

    {!!doc.missing_pairs?.length
      && <p>
        {doc.missing_pairs.length} pair(s) have no comparison report yet.</p>}
    </>}

    {keys.map(key => {
      const d = doc.devices[key];
      const [deviceId, playerId] = key.split("/");
      const device = devices?.devices.find(v => v.id === deviceId);
      const player = device?.players.find(v => v.id === playerId);
      const name = device && player ? `${device.label} - ${player.label}` : key;
      const heading = selectedPlayer === undefined ? name : `${isSelected(key) ? "Your player" : "Alternative player"}: ${name}`;
      const whys = [...new Set(d.ranking.map(r => r.why).filter((v): v is string => v != null))];
      return <section className="suite-rank" aria-label={heading} key={key}>
        <h4 className="suite-heading">{heading}</h4>

        <p>
          {d.quality_basis === "device"
            ? "Quality basis: adjusted for this player (format credit it cannot show was removed)."
            : "Quality basis: device-neutral."}</p>

        {wrap(<table className={table}>
          <thead>
            <tr>
              {(unified ? ["File", "#", "Device score", "Quality", "Playback", "Verdict", "You will see"]
                : ["#", "File", "Device score", "Quality", "Playback", "Verdict", "You will see"]).map(h => <th key={h}>
                {h}
              </th>)}
            </tr>
          </thead>
          <tbody>
            {d.ranking.map(row => <tr key={row.id}>
              {unified ? <><td>{row.label}</td><td>{row.device_rank}</td></> : <><td>{row.device_rank}</td><td>{row.label}</td></>}
              <td>{row.device_score?.toFixed(1) ?? "-"}</td>
              <td>{row.quality_score?.toFixed(1) ?? "not compared"}</td>
              <td>{scoreText(row.playback_score, row.score_range)}</td>
              <td>
                <VerdictBadge verdict={row.verdict} evidence={row.evidence} />
              </td>
              <td>{row.effective_hdr ?? "-"}</td>
            </tr>)}
          </tbody>
        </table>)}
        {whys.map(why => <p key={why}>Why: {noLongDashes(why)}</p>)}

        {d.will_not_play.map(row => <p key={row.id}>
          Will not play: {row.label}: {
            noLongDashes((Array.isArray(row.reasons) ? row.reasons[0] : undefined) ?? "see the issues list")
          } <VerdictBadge verdict={row.verdict} evidence={row.evidence} />
        </p>)}

        {d.format_credit_removed?.map((v, i) => <p key={`${i}-${v.a}-${v.b}`}>{formatCreditText(v)}</p>)}

        {d.crossing_note && <p>Crossing point: {noLongDashes(d.crossing_note)}</p>}

        {d.not_compared.map(row => <p key={row.id}>
          Not compared (no picture data): {row.label} (playback {
            Math.round(row.playback_score)
          }) <VerdictBadge verdict={row.verdict} evidence={row.evidence} />
        </p>)}
      </section>;
    })}
  </div>;
}
