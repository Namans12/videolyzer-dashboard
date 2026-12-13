# UI rules: one look for the whole app

Status: BINDING for all front-end work (written 2026-11-16). This is the visual design that the earlier plans never had. Reference look = the Advanced tab (`src/App.tsx` + `src/App.css`). The owner's words: aligned layout, good titles and buttons, pills, short text, friendly errors, no long dashes, "not 90s software".

Front end: React 19 + Vite, no UI library (keep it that way). All paths below are inside `D:\Videolyzer\videolyzer-dashboard`.

## 1. One rule above all

New screens must use the **shared classes** listed here. They must NOT style bare HTML elements through a parent selector (today: `.compare-screen button`, `.compare-screen h2`, `.compare-screen select` in `src/compare/compare.css:4-16`, and the same pattern in `src/suite/suite.css`). That pattern is why Compare, Calibration and Devices look different from Advanced.

## 2. Tokens (already exist, do not add a second set)

Defined on `.app-shell` in `src/App.css:1-80`, with light values under `[data-theme="light"]`: `--page-bg --page-text --muted-text --soft-text --panel-bg --panel-border --card-bg --accent --accent-bright --textarea-bg --textarea-border --textarea-text --textarea-placeholder --severity-error --severity-warn --severity-info --compare-cell-bg --compare-winner-bg --compare-winner-border --shadow`. No hard-coded colours in new CSS except the existing chip/error tints. Light and dark both come from these tokens (theme toggle in `src/theme-toggle.css`); every new element is checked in both.

## 3. Shared building blocks

Move these out of `App.tsx`/`App.css` into `src/ui/` (new folder: `src/ui/ui.css` plus small components) so every screen imports the same thing. Class names stay the same so Advanced does not change.

| Block | Source today | Rule |
|---|---|---|
| Primary button | `.primary-button` `App.css:424-431` (pill, accent fill) | exactly ONE per step: the action that moves forward (Check, Start, Apply). |
| Secondary button | `.secondary-button` `App.css:415-423` (pill, outline) | every other action (Choose files, Discard, Cancel, New comparison, Reconnect). |
| Quiet button | `.magnet-chip-clear` style `App.css:366-377` | tiny inline actions (Clear all, Details). |
| Pill / chip | `.magnet-chip*` `App.css:308-392` | magnets, files, devices, facts tags. Generalise to `.pill`, keep `.magnet-chip` as an alias. |
| Pill input | JSX in `App.tsx:1596-1690`, helpers `App.tsx:1321-1350` | extract to `src/ui/PillInput.tsx` (props: `items: string[]`, `onChange(items)`, `max`, `extract(text): string[]`, `label(item, index)`, `placeholder`). Paste one or many: each becomes a pill. Enter adds. X removes one. "Clear all" when more than one. |
| Error box | `.error-box` `App.css:437-446` | the only way to show an error. One plain sentence, then an optional closed "Details" disclosure. Light theme needs a readable text colour (today `#fecaca` is tuned for dark). |
| Notice | new `.ui-notice` (use `--severity-warn` border, normal text colour) | cautions. Never colour whole paragraphs or links orange. |
| Section card | `.compare-section` look (`compare.css:3`) renamed `.ui-card` | one card per step. |
| Headings | page title = `.dash-header h2` (`App.css:455-461`); card title = new `.ui-card-title` (20px, 600); sub = `.dash-sub` | no bare `h2/h3` styling through parents. No numbered titles written by hand ("1. What..."): use a step indicator. |
| Field label | `.input-label` `App.css:236` | all labels. |
| Select / text input | new `.ui-select`, `.ui-input` (same border/radius as `.magnet-chip-container`) | min-width 260px so option text is never cut ("Sony USB media player (bui"). |
| Table | new `.ui-table` | no `table-layout: fixed`; first (name) column `min-width: 280px`; wrap at word boundaries; horizontal scroll inside the card on narrow screens. Delete the global `overflow-wrap:anywhere; min-width:0` on `*` (`compare.css:2`). |
| Choice pills | new `.ui-choice` (a radio group drawn as selectable pills, real `<input type="radio">` inside for keyboard and screen readers) | Downloaded files / Magnet links; Best overall / Best for my device / Both; Quick / Full; the three devices. |

## 4. Text rules

1. No em dash or en dash anywhere on screen (about 50 today). Use a comma, a colon, "to" for ranges ("2 to 8"), or a new sentence. A test enforces this (section 7).
2. At most ONE short help sentence per card (under 110 characters). Longer explanations go behind a closed "Why?" / "Learn more" disclosure. Today Compare shows 7 to 9 paragraphs before Run.
3. Never show: raw backend `detail` text, "HTTP 422", field paths, stack text, hashes, install ids, digests, internal ids (`c0`, record ids), byte counts. Sizes are shown as GB/MB.
4. A magnet is shown as its title (decoded `dn=`), else "Magnet N" plus the first 8 characters of the hash. Never the whole link. The full link is available on hover/title only.
5. A file is shown by file name; the folder goes in the title attribute. If two names are equal, add the parent folder.
6. Plain words: "could not be read" not "unreadable/failed"; "estimate" not "metadata prior"; "your TV" when the device is the Bravia.
7. Keep the honest labels, shortened: Quick results say "Estimate from file details (picture not checked)". Keep the evidence words (official, owner, reviewed, forum, inferred, unknown) but only inside the details area, with the legend.

## 5. Screens

### Compare (home)
One column, max width 1100px, three cards plus the result.

1. **What to compare**: choice pills (Downloaded files | Magnet links). Files: "Choose files" (secondary) plus a pill list of chosen files (file name, X to remove) and a small "Paste paths" disclosure with the old textarea. Magnets: the pill input, max 8, counter "3 added". One help sentence. The peer-traffic notice becomes one short notice line with a "Why?" disclosure holding the full text (`TRANSFER_NOTICE`).
2. **What you want to know**: choice pills for results and for depth (Full is disabled for magnets with the hint "Download the files first"). Device = three device pills in fixed order TV, laptop, tablet. Device, player and conditions are HIDDEN (not just disabled) when "Best overall" is chosen. Player select and "also show other players" visible; USB file system, audio output and language sit behind a closed "Playback conditions" disclosure showing the current values in its summary.
3. **Check and start**: primary "Check" button. The plan appears in the same card: "3 of 3 can be read" with one pill per version (green tick or red mark plus one plain reason), the estimate in one line, then primary "Start". "Discard" is secondary.
4. **Progress**: one line of stage text, a progress bar or step dots, the current item, "Cancel" (secondary). The message log is behind a closed "Show progress messages" disclosure.
5. **Result card (answer first)**: big line "Keep: <name>" (or "Best of the 2 versions that could be read: <name>"), one reason line (for example "Dolby Vision plays on your TV with the built-in player; highest bitrate"), a confidence word (clear win / slight edge / near tie), and when another player does better: "Even better in Kodi". Then pills for the other versions with their place. Everything else (tables, facts, reports, how it was made, evidence legend) is in closed disclosures below.

### App controls strip (`src/app/AppControls.tsx`)
Today: unstyled paragraphs and five default buttons above the tabs, showing the install id. New: a slim bar at the top right: a green dot "Running", a secondary "Quit" button that opens a small menu (Quit now / Quit when the current job finishes / Keep running), and a quiet "More" (Reconnect, Open log). Install id only inside "More". Preflight warnings use the notice style.

### Tabs
Compare | Calibration (TV) | Advanced. "Devices info" is removed as a tab; its content becomes an "About my devices" disclosure under the device pills. Advanced keeps its current look (it is the reference); only dashes are removed there.

### Calibration (TV)
No layout redesign. Swap to shared buttons, error box, notice, labels, table and pills; remove the 3 inline styles; text rules apply.

## 6. Accessibility (keep what exists)

Real form controls inside pills, visible focus ring (`:focus-visible` outline with `--accent`), the polite status region and focus moves in `CompareScreen.tsx`, labels on every control, keyboard operation of the pill input (Enter adds, Backspace on empty input removes the last pill).

## 7. How consistency is enforced (cheap, automatic)

Add `src/ui/consistency.test.ts` (vitest), failing when:
- any non-test file under `src/` except `App.tsx` contains a `<button` without `className` containing `primary-button`, `secondary-button`, `ui-quiet`, or a pill class;
- any user-visible string in `src/` contains "—" or "–" (comments excluded);
- `compare.css`, `suite.css` or `calibration.css` contain a selector that styles a bare element through a parent (`.x button`, `.x h2`, `.x select`, `.x input`, `.x textarea`, `.x *`);
- any non-test file under `src/compare`, `src/suite`, `src/devices`, `src/app` uses `style={{`.

## 8. Definition of done for any UI task

Shared classes only; text rules met; both themes checked; width 380px and 1400px checked in the browser; no new CSS file outside `src/ui/`; `npm test`, `npm run lint`, `npm run build` pass; a screenshot of each changed screen (light and dark) saved for the owner.
