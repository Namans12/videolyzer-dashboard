import { EVIDENCE_LEGEND_TEXT } from "./verdict";

export function EvidenceLegend() {
  return <section className="suite-legend" aria-label="Evidence legend"><h3 className="suite-heading">Evidence legend</h3><p className="suite-text">{EVIDENCE_LEGEND_TEXT}</p></section>;
}
