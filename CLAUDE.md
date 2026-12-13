# Video Dashboard: rules for every agent

This repo is the screens and web backend of a personal Windows app for one non-technical owner (Naman, they/them): compare versions of one movie (downloaded files or magnet links) and say which to keep, for the Sony Bravia 8 II TV first, then the laptop, then the tablet. The engine lives in a second repo, `D:\Video Comparizer` (package `videosuite`); this repo calls it as a separate program and never imports it.

**Read first:** `D:\Video Comparizer\docs\superpowers\START-HERE.md` (project entry point and the current plan). Then, for any front-end work, `docs/UI_RULES.md` in this repo. The first idea document that used to be in this file is now `docs/history/ORIGINAL_PRODUCT_SPEC.md`: history only, do not follow it.

## Hard rules
- The owner commits and pushes. Never run `git add / commit / stash / checkout / reset / restore / clean / push`.
- No `npm install`, `npm ci`, `pip install` or downloads without the owner's explicit yes. Use the installed `node_modules` and `.venv`.
- Never read or touch `E:\`, `D:\New folder (2)` (exception: read-only `D:\New folder (2)\Done` when a task says so), `%LOCALAPPDATA%\VideoComparator\`, or `D:\VideoComparatorPro` (the installed app).
- No public torrent traffic except the test links named in the current plan.
- Change only the files your task lists. If the code differs from your brief, stop and report.
- Do not start servers unless the task says so; never use `--reload` for real use; never kill a process you did not start.
- Every task must be something the owner can see or use. Do not add guards, validation layers, packaging features or process documents.

## Map
| Area | Where | Notes |
|---|---|---|
| App shell, tabs, Advanced ("Classic view": Analyze + Suite) | `src/App.tsx`, `src/App.css` | Advanced is the look reference; behaviour frozen |
| Shared UI kit (buttons, pills, pill input, error box, tables) | `src/ui/` | the ONLY place for shared styles and components (created by the final plan, task T2) |
| Compare (home screen) | `src/compare/` | plan, confirm, progress, result |
| Calibration (TV) | `src/suite/calibration/` | logic frozen |
| Suite pieces reused by Compare | `src/suite/` | `RankResult`, `VerdictBadge`, messages |
| App controls strip (Quit, status) | `src/app/AppControls.tsx` | |
| Comparison backend | `comparison_routes.py`, `comparison_runs.py`, `comparison_contracts.py`, `comparison_reports.py` | contracts are strict: no shape change without a plan task |
| Magnets | `magnet.py`, `magnet_suite.py` | start and end slices only, never a full download |
| Engine bridge | `suite_client.py`, `suite_routes.py`, `calibration_routes.py` | frozen |
| Packaged app host, lifecycle, guards | `app_host.py`, `app_lifecycle.py`, `app_preflight.py`, `app_routes.py`, `proc_guard.py`, `request_guard.py`, `path_guard.py` | frozen |
| Legacy analyzer and scoring | `main.py` (legacy routes), `analysis.py`, `comparison.py`, `verification.py`, `filename_intel.py` | frozen: do not tune `BRAVIA_8_II`, `score_for_tv`, `composite_score` |

More detail: `docs/ARCHITECTURE.md` (modules), `docs/SUITE_INTEGRATION.md` (engine calls), `docs/TESTING.md` (tests), `docs/CLAUDE_DEV_GUIDE.md` (backend code style).

## Front-end conventions (short form of `docs/UI_RULES.md`)
- Use the shared classes and components from `src/ui/`. Never style bare elements through a parent selector (`.x button`, `.x h2`, `.x select`). No inline `style={{...}}` outside `App.tsx`. No new colour values: use the tokens on `.app-shell` in `src/App.css`.
- One primary button per step; everything else secondary. Lists of things (magnets, files, devices, choices) are pills.
- Text: one short help sentence per card, the rest behind a closed disclosure. No em or en dashes on screen. Never show raw backend text, HTTP codes, hashes, ids or whole magnet links; errors go through `friendlyError` and the error box, with details closed.
- Answer first: results start with "Keep: <name>" and one reason; tables and technical facts sit in closed disclosures.
- Keep accessibility: real form controls, labels, focus ring, the polite status region.
- `src/ui/consistency.test.ts` enforces the above; do not weaken it or add files to its allow-list.

## Backend conventions
- Python 3.10+ style; logging not print; external tools only through the shared wrappers with timeouts; temp files cleaned in `finally`.
- `tests/test_contract_shapes.py` freezes response shapes (only ADD keys). `tests/test_docs_contract.py` requires every route and environment variable to be named in `README.md` and the suite routes in `docs/SUITE_INTEGRATION.md`.
- User-facing failure reasons are one plain sentence (no exception names, paths or URLs); details go to the log.

## Tests (always in a scratch environment so the owner's real settings never leak in)
PowerShell, from this folder:
1. `$s = Join-Path $env:TEMP ("vc-" + [guid]::NewGuid().ToString("N")); New-Item -ItemType Directory $s | Out-Null`
2. `$env:VIDEOSUITE_SETTINGS = "$s\settings.json"; $env:VIDEOLYZER_DATA_ROOT = "$s\data"; $env:VIDEOLYZER_SUITE_STARTUP_CHECK = "0"; $env:VIDEOSUITE_ROOT = "D:\Video Comparizer"; $env:VIDEOSUITE_PYTHON = "C:\Users\naman\AppData\Local\Programs\Python\Python310\python.exe"; $env:VIDEOSUITE_CALIBRATION = "$s\calibration.json"; $env:VC_CACHE_DIR = "$s\cache"; $env:PYTHONDONTWRITEBYTECODE = "1"`
3. Backend (the data folder must NOT exist yet): `.\.venv\Scripts\python.exe -m pytest -q`
4. Front end (the data folder MUST exist): `New-Item -ItemType Directory "$s\data" | Out-Null; npm test; npm run lint; npm run build`
Full variable list and the reasons: `docs/TESTING.md`, top section.

## Talking to the owner
Plain language, short, answer first, no jargon. Ask when unsure instead of guessing. Report what was done, what was not, and what is still open.
