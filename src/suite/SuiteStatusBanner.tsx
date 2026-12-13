import { SUITE_DISABLED_TEXT, suiteReady, versionBanner } from "./messages";
import type { VersionState } from "./messages";

export function SuiteStatusBanner({ state, checking, onRecheck }: { state: VersionState; checking: boolean; onRecheck: () => void }) {
  const { tone, text, detail } = versionBanner(state);
  return <div role="status" className={"suite-banner suite-banner-" + tone}>
    <p className="suite-text">{text}</p>{detail && <p className="suite-text suite-muted">{detail}</p>}
    {state.kind !== "loading" && !suiteReady(state) && <p className="suite-text">{SUITE_DISABLED_TEXT}</p>}
    <button type="button" className="secondary-button suite-btn" disabled={checking} onClick={onRecheck}>Check again</button>
  </div>;
}
