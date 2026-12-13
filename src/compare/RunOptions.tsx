import { ChoicePills, Disclosure, languageName } from "../ui";
import { DevicesInfo } from "../devices/DevicesInfo";
import {
  AUDIO_LABELS, chooseDevice, FS_LABELS, FULL_NEEDS_FILES_TEXT, RESULTS_LABELS, supportedDevices,
} from "./types";
import type { AudioOutput, CompareForm, Depth, FsChoice, ResultsChoice } from "./types";
import type { DevicesDocument } from "../suite/types";
import "./compare.css";

const RESULTS: { value: ResultsChoice; hint: string }[] = [
  { value: "overall", hint: "Best picture and sound, no device" },
  { value: "device", hint: "What plays best where you watch" },
  { value: "both", hint: "Shown side by side" },
];

/** Card 2: results, depth, device, player and conditions. Only the three fixed devices, in release order. */
export function RunOptions({ form, onChange, devices, disabled }: {
  form: CompareForm;
  onChange: (next: CompareForm) => void;
  devices: DevicesDocument | null;
  disabled: boolean;
}) {
  const overall = form.results === "overall";
  const magnets = form.inputKind === "magnets";
  const options = supportedDevices(devices);
  const current = options.find((d) => d.id === form.device) ?? null;
  const primary = form.primaryPlayer || current?.defaultPlayer || "";
  const now = `USB: ${form.fs ? FS_LABELS[form.fs] : "saved setting"}, Audio: ${form.audioOutput ? AUDIO_LABELS[form.audioOutput] : "saved setting"}, Language: ${languageName(form.lang)}`;

  return <section className="ui-card" aria-labelledby="compare-options-title">
    <h2 id="compare-options-title" className="ui-card-title">What do you want to know?</h2>
    <p className="compare-help">Pick one. You can run it again with another choice.</p>
    <ChoicePills
      name="compare-results" legend="Results" disabled={disabled} value={form.results}
      options={RESULTS.map(({ value, hint }) => ({ value, label: RESULTS_LABELS[value], hint }))}
      onChange={(value) => onChange({ ...form, results: value })}
    />

    <div>
      <span className="input-label">How deep?</span>
      <ChoicePills<Depth>
        name="compare-depth" legend="Depth" disabled={disabled} value={form.depth}
        options={[
          { value: "quick", label: "Quick", hint: "Fast. Picture not measured." },
          { value: "full", label: "Full", hint: magnets ? FULL_NEEDS_FILES_TEXT : "Measures the picture. Can take long.", disabled: magnets },
        ]}
        onChange={(value) => onChange({ ...form, depth: value })}
      />
    </div>

    {!overall && <>
      <div>
        <span className="input-label">Device</span>
        {options.length === 0
          ? <p className="compare-help">The device list is not available yet.</p>
          : <ChoicePills
            name="compare-device" legend="Device" disabled={disabled} value={form.device}
            options={options.map((d) => ({ value: d.id, label: d.label }))}
            onChange={(id) => onChange(chooseDevice(form, id, devices))}
          />}
      </div>

      <div className="compare-grid">
        <div>
          <label className="input-label" htmlFor="compare-player">Player</label>
          <select id="compare-player" className="ui-select" value={primary} disabled={disabled || current === null}
                  onChange={(e) => onChange({ ...form, primaryPlayer: e.target.value })}>
            {current?.players.map((p) => <option key={p.id} value={p.id}>{p.label}{p.default ? " (default)" : ""}</option>)}
          </select>
        </div>
        <div className="compare-check">
          <input id="compare-alternatives" type="checkbox" checked={form.includeAlternatives} disabled={disabled}
                 onChange={(e) => onChange({ ...form, includeAlternatives: e.target.checked })} />
          <label htmlFor="compare-alternatives">Also show the other players on this device as alternatives</label>
        </div>
      </div>

      <Disclosure summary={<>Playback conditions <span className="compare-now">{now}</span></>}>
        <div className="compare-grid">
          <div>
            <label className="input-label" htmlFor="compare-fs">USB file system</label>
            <select id="compare-fs" className="ui-select" value={form.fs ?? ""} disabled={disabled}
                    onChange={(e) => onChange({ ...form, fs: e.target.value === "" ? null : e.target.value as FsChoice })}>
              <option value="">Your saved setting</option>
              {(Object.keys(FS_LABELS) as FsChoice[]).map((k) => <option key={k} value={k}>{FS_LABELS[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="input-label" htmlFor="compare-audio">Audio output</label>
            <select id="compare-audio" className="ui-select" value={form.audioOutput ?? ""} disabled={disabled}
                    onChange={(e) => onChange({ ...form, audioOutput: e.target.value === "" ? null : e.target.value as AudioOutput })}>
              <option value="">Your saved setting</option>
              {(Object.keys(AUDIO_LABELS) as AudioOutput[]).map((k) => <option key={k} value={k}>{AUDIO_LABELS[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="input-label" htmlFor="compare-lang">Audio and subtitle language</label>
            <input id="compare-lang" className="ui-input" value={form.lang} disabled={disabled} spellCheck={false}
                   onChange={(e) => onChange({ ...form, lang: e.target.value })} />
          </div>
        </div>
        <p className="compare-help">A choice here applies to this run only. It does not change your saved settings.</p>
      </Disclosure>

      <Disclosure summary="About my devices">
        <DevicesInfo devices={devices} />
      </Disclosure>
    </>}
  </section>;
}
