import { useState } from "react";
import { chooseFiles } from "./api";
import { SuiteApiError } from "../suite/api";
import { pathIdentity } from "../suite/paths";
import { ChoicePills, Disclosure, ErrorBox, Notice, PillInput, fileTitle, friendlyError, magnetTitle } from "../ui";
import { checkCandidates, ONE_TITLE_TEXT, switchInput, TRANSFER_NOTICE } from "./types";
import type { CompareForm, InputKind } from "./types";
import "./compare.css";

const KINDS: { value: InputKind; label: string }[] = [
  { value: "files", label: "Downloaded files" },
  { value: "magnets", label: "Magnet links" },
];

/** One entry per line, without the quotes Explorer's "Copy as path" adds. */
const lineList = (text: string): string[] => text.split(/\r?\n/)
  .map((l) => l.trim().replace(/^"(.*)"$/, "$1").trim()).filter((l) => l !== "");
/** Magnet links inside pasted text, also when they are wrapped in quotes or angle brackets. */
const extractMagnets = (text: string): string[] =>
  text.split(/[\s,;]+/).map((s) => s.trim().replace(/^["'<(]+|[>"')]+$/g, ""))
    .filter((s) => s.toLowerCase().startsWith("magnet:?"));

type ChooserState = { busy: boolean; message: string | null; error: { message: string; details: string | null } | null };

/** Card 1: what to compare. Candidates are kept exactly as listed: no title detection, grouping or sorting. */
export function InputPanel({ form, onChange, disabled }: {
  form: CompareForm;
  onChange: (next: CompareForm) => void;
  disabled: boolean;
}) {
  const [chooser, setChooser] = useState<ChooserState>({ busy: false, message: null, error: null });
  const [overflow, setOverflow] = useState(0);
  const files = form.inputKind === "files";
  const text = files ? form.pathsText : form.magnetsText;
  const check = checkCandidates(form.inputKind, text);
  const showProblems = text.trim() !== "" && check.problems.length > 0;
  const paths = lineList(form.pathsText);
  const magnets = lineList(form.magnetsText);

  const choose = () => {
    if (chooser.busy) return;
    setChooser({ busy: true, message: null, error: null });
    chooseFiles().then(({ paths: picked, cancelled }) => {
      if (cancelled || picked.length === 0) { setChooser({ busy: false, message: "No files were chosen.", error: null }); return; }
      const lines = lineList(form.pathsText);
      const known = new Set(lines.map(pathIdentity));
      const added = picked.filter((p) => !known.has(pathIdentity(p)));
      onChange({ ...form, pathsText: [...lines, ...added].join("\n") });
      setChooser({
        busy: false, error: null,
        message: added.length === 0 ? "Those files were already added." : `${added.length} ${added.length === 1 ? "file" : "files"} added.`,
      });
    }).catch((err: unknown) => {
      const unavailable = err instanceof SuiteApiError && (err.status === 503 || err.status === 0);
      setChooser({
        busy: false, message: null,
        error: unavailable
          ? { message: "The Windows file dialog is not available here. Paste the full paths instead.", details: null }
          : friendlyError(err),
      });
    });
  };
  const removePath = (index: number) => {
    setChooser((c) => (c.message === null ? c : { ...c, message: null }));
    onChange({ ...form, pathsText: paths.filter((_, i) => i !== index).join("\n") });
  };

  return <section className="ui-card" aria-labelledby="compare-input-title">
    <h2 id="compare-input-title" className="ui-card-title" tabIndex={-1}>What are you comparing?</h2>
    <p className="compare-help">{ONE_TITLE_TEXT}</p>
    <ChoicePills
      name="compare-input" legend="What are you comparing?" options={KINDS} value={form.inputKind} disabled={disabled}
      onChange={(kind) => onChange(switchInput(form, kind))}
    />

    {files
      ? <>
        <div className="compare-row">
          <button type="button" className="secondary-button" onClick={choose} disabled={disabled || chooser.busy}>
            {chooser.busy ? "Waiting for the file dialog…" : "Choose files"}
          </button>
          {paths.length > 0 && <span className="pill-count">{paths.length} added</span>}
        </div>
        {chooser.message !== null && <p role="status" className="compare-help">{chooser.message}</p>}
        {chooser.error !== null && <ErrorBox message={chooser.error.message} details={chooser.error.details} />}
        {paths.length > 0 && <ul className="compare-pills" aria-label="Chosen files">
          {paths.map((p, i) => <li key={`${i}-${p}`} className="pill" title={p}>
            <span className="pill-label">{fileTitle(p, paths)}</span>
            <button type="button" className="pill-remove" aria-label={`Remove ${fileTitle(p, paths)}`} disabled={disabled}
                    onClick={() => removePath(i)}>×</button>
          </li>)}
        </ul>}
        <Disclosure summary="Paste paths">
          <label className="input-label" htmlFor="compare-paths">Video files on this computer (one full path per line, 2 to 50)</label>
          <p className="compare-help" id="compare-paths-help">
            In Explorer, Shift + right-click a file and choose Copy as path. Files are read where they are; nothing is
            uploaded or copied.
          </p>
          <textarea
            id="compare-paths" className="ui-input compare-textarea" rows={6} spellCheck={false} value={form.pathsText}
            disabled={disabled} aria-invalid={showProblems}
            aria-describedby={showProblems ? "compare-input-problems" : "compare-paths-help"}
            placeholder={"D:\\Movies\\Film (2021) 2160p.mkv"}
            onChange={(e) => onChange({ ...form, pathsText: e.target.value })}
          />
        </Disclosure>
      </>
      : <>
        <PillInput
          id="compare-magnets" label="Magnet links (2 to 8)" items={magnets} max={8} disabled={disabled}
          extract={extractMagnets} itemLabel={(uri, i) => magnetTitle(uri, i)}
          emptyPlaceholder="Paste magnet links, one or many at once" placeholder="Paste another magnet link"
          fullPlaceholder="That is the most (8). Remove one to add another."
          onOverflow={setOverflow} notRecognisedText="That is not a magnet link." duplicateText="Already added."
          onChange={(items) => { setOverflow(0); onChange({ ...form, magnetsText: items.join("\n"), fileChoices: {} }); }}
        />
        {overflow > 0 && <Notice>Only 8 links can be compared. {overflow} extra {overflow === 1 ? "was" : "were"} left out.</Notice>}
        <Notice more={TRANSFER_NOTICE}>Reading magnets downloads a small part of each movie.</Notice>
      </>}

    {showProblems && <div className="ui-notice">
      <ul id="compare-input-problems" className="compare-problems" aria-label="Problems with the list">
        {check.problems.map((p, i) => <li key={i}>{p}</li>)}
      </ul>
    </div>}
  </section>;
}
