import type { SettingsBlock, SuiteSettings } from "./types";
import { friendlyApiSentence } from "./messages";
import { AUDIO_NAMES, FS_NAMES, noLongDashes } from "./verdict";
import { Disclosure, ErrorBox } from "../ui";

export function SettingsPanel({ settings, block, loadError }: {
  settings: SuiteSettings | null;
  block: SettingsBlock | null;
  loadError: string | null
}) {
  const b = block ?? settings;
  const errors = Array.isArray(b?.errors) ? b.errors : [];
  return <section className="suite-settings" aria-label="Owner settings">
    <h3 className="suite-heading">Owner settings (read-only)</h3>

    <p className="suite-text suite-muted">
      {block !== null
        ? "Settings used by the latest completed run:"
        : "Settings at the last settings check:"}</p>

    {loadError && <ErrorBox {...friendlyApiSentence(loadError)} />}

    {settings && !settings.supported
      && <p className="suite-text">This comparison engine version does not report owner settings (needs 0.4.0).</p>}

    {b
      && <>
        {b.path === null
          ? <p className="suite-text">No settings file path reported by the comparison engine.</p>
          : <>
            <p className="suite-text">{b.loaded
              ? "Your settings file was loaded."
              : errors.length ? "Your settings file could not be used, so the defaults are in use." : "No settings file was found, so the defaults are in use."}</p>
            <Disclosure summary="Details"><p className="suite-text">Settings file: {b.path}</p></Disclosure>
          </>}

        {errors.length > 0 && <ul>
          {errors.map((e, i) => <li key={i}>{noLongDashes(e)}</li>)}
        </ul>}
        <p className="suite-text">
          {b.applied_count} rule override(s) applied.</p>
      </>}

    {settings
      && <>
        <p className="suite-text suite-muted">Device facts are from the last settings check.</p>
        <div className="ui-table-wrap">
        <table className="ui-table">
          <thead>
            <tr>
              {["Device", "USB file system", "Audio output", "Overrides"].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>

          <tbody>
            {Object.entries(settings.devices).map(([id, d]) => <tr key={id}>
              <td>{d.label}</td>

              <td>
                {d.usb_filesystem
                  ? Object.hasOwn(FS_NAMES, d.usb_filesystem) ? FS_NAMES[d.usb_filesystem] : d.usb_filesystem
                  : "not set"}
              </td>

              <td>
                {d.audio_output
                  ? Object.hasOwn(AUDIO_NAMES, d.audio_output) ? AUDIO_NAMES[d.audio_output] : d.audio_output
                  : "not set"}
              </td>

              <td>
                {d.overrides.length
                  ? d.overrides.map(v => `${v.player}: ${v.rule} (${v.confidence}; ${noLongDashes(v.reason ?? "")})`).join("; ")
                  : "none"}
              </td>
            </tr>)}
          </tbody>
        </table>
        </div>
      </>}

    {settings === null && block === null && !loadError && <p className="suite-text">Loading settings…</p>}

    <p className="suite-text suite-muted">
      Read-only. Device facts are from the last settings check. Use Check again to reload;
      the app may reuse its cached document for up to 60 seconds.
    </p>
  </section>;
}
