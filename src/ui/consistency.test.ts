// Enforces docs/UI_RULES.md section 7. Files that are not converted yet are listed in ALLOW_LIST;
// a later task removes its own files from the list. Do not add files to it.
// @ts-expect-error Node APIs are used only by this test, outside browser types.
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error Node APIs are used only by this test, outside browser types.
import { join } from "node:path";
// @ts-expect-error Node APIs are used only by this test, outside browser types.
import process from "node:process";
import { describe, expect, it } from "vitest";

export const ALLOW_LIST: {
  buttons: string[];
  dashes: string[];
  css: string[];
  inlineStyle: string[];
} = {
  buttons: [],
  dashes: [],
  css: [],
  inlineStyle: [],
};

const SRC = join(process.cwd(), "src") + "/";

// ── checkers (pure, tested below with inline strings) ──────────────────────

// "theme-switch" is the dark-mode toggle (Switch.tsx): its own look, not a text button.
const BUTTON_CLASSES = ["primary-button", "secondary-button", "ui-quiet", "pill", "theme-switch"];

/** Source with comments removed; string and template contents are kept. */
export function stripComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
    } else if (c === '"' || c === "'") {
      // A string ends at its quote or at the line end (a lone apostrophe in JSX text).
      out += c; i++;
      while (i < src.length && src[i] !== c && src[i] !== "\n") {
        if (src[i] === "\\") { out += src[i++]; }
        out += src[i++] ?? "";
      }
      if (src[i] === c) { out += c; i++; }
    } else if (c === "`") {
      out += c; i++;
      while (i < src.length && src[i] !== "`") {
        if (src[i] === "\\") { out += src[i++]; }
        out += src[i++] ?? "";
      }
      out += "`"; i++;
    } else {
      out += c; i++;
    }
  }
  return out;
}

/** Opening `<button ...>` tags whose className holds no kit button class. */
export function badButtons(src: string): string[] {
  const code = stripComments(src);
  const bad: string[] = [];
  const re = /<button(?=[\s>])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    // The tag ends at the first `>` outside braces and quotes.
    let depth = 0;
    let quote = "";
    let j = m.index + 7;
    for (; j < code.length; j++) {
      const ch = code[j];
      if (quote) { if (ch === quote) quote = ""; continue; }
      if (ch === '"' || ch === "'" || (ch === "`" && depth > 0)) quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) break;
    }
    const tag = code.slice(m.index, j + 1);
    const cls = /className\s*=\s*(\{[^]*?\}|"[^"]*"|'[^']*')/.exec(tag)?.[1] ?? "";
    if (!BUTTON_CLASSES.some((k) => cls.includes(k))) bad.push(tag.replace(/\s+/g, " ").slice(0, 80));
  }
  return bad;
}

/** Em or en dashes outside comments. */
export function dashHits(src: string): string[] {
  return stripComments(src).split("\n").filter((l) => /[\u2014\u2013]/.test(l)).map((l) => l.trim().slice(0, 80));
}

export function hasInlineStyle(src: string): boolean {
  return /style=\{\{/.test(stripComments(src));
}

const BARE = /^(button|h[1-4]|select|input|textarea|p|\*)(?![\w-])/;

/** Selectors like `.x button`, `.x > h2`, `.x *`. */
export function bareElementSelectors(css: string): string[] {
  const code = css.replace(/\/\*[^]*?\*\//g, "");
  const found: string[] = [];
  const re = /([^{}]+)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    const prelude = m[1].trim();
    if (prelude.startsWith("@")) continue;
    for (const sel of prelude.split(",")) {
      const parts = sel.trim().split(/\s*[\s>+~]\s*/).filter(Boolean);
      if (parts.length >= 2 && BARE.test(parts[parts.length - 1])) found.push(sel.trim());
    }
  }
  return found;
}

// ── file walking ────────────────────────────────────────────────────────────

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "testing" || e.name === "test" || e.name === "assets") continue;
      walk(p, out);
    } else out.push(p);
  }
  return out;
}

const rel = (p: string) => p.replace(/\\/g, "/").slice(SRC.length);
const ALL = walk(SRC).map(rel);
const isTest = (f: string) => /\.test\.tsx?$/.test(f);
const CODE = ALL.filter((f) => /\.tsx?$/.test(f) && !isTest(f));
const read = (f: string) => readFileSync(join(SRC, f), "utf8");
const AREAS = ["compare/", "suite/", "devices/", "app/"];

const offenders = (files: string[], pred: (src: string) => boolean) => files.filter((f) => pred(read(f))).sort();

describe("UI consistency (docs/UI_RULES.md section 7)", () => {
  it("every button uses a kit class", () => {
    const files = CODE.filter((f) => f.endsWith(".tsx") && f !== "App.tsx");
    const fresh = offenders(files, (s) => badButtons(s).length > 0).filter((f) => !ALLOW_LIST.buttons.includes(f));
    expect(fresh).toEqual([]);
  });

  it("no em or en dashes in code strings or text", () => {
    const fresh = offenders(CODE, (s) => dashHits(s).length > 0).filter((f) => !ALLOW_LIST.dashes.includes(f));
    expect(fresh).toEqual([]);
  });

  it("the screen stylesheets do not style bare elements through a parent", () => {
    const sheets = ALL.filter((f) => /(^|\/)(compare|suite|calibration)\.css$/.test(f));
    expect(sheets.length).toBe(3);
    const fresh = offenders(sheets, (s) => bareElementSelectors(s).length > 0).filter((f) => !ALLOW_LIST.css.includes(f));
    expect(fresh).toEqual([]);
  });

  it("no inline style in the screen folders", () => {
    const files = CODE.filter((f) => f.endsWith(".tsx") && AREAS.some((a) => f.startsWith(a)));
    const fresh = offenders(files, hasInlineStyle).filter((f) => !ALLOW_LIST.inlineStyle.includes(f));
    expect(fresh).toEqual([]);
  });

  it("compare.css uses tokens only, and the green exists once per theme in App.css", () => {
    const css = read("compare/compare.css").replace(/\/\*[^]*?\*\//g, "");
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) ?? []).toEqual([]);
    expect(read("welcome/welcome.css")).not.toMatch(/var\(--ok,/);
    expect((read("App.css").match(/^\s*--ok:/gm) ?? []).length).toBe(2);
  });

  it("the allow-list only names files that are still to be converted", () => {
    const all = [...ALLOW_LIST.buttons, ...ALLOW_LIST.dashes, ...ALLOW_LIST.css, ...ALLOW_LIST.inlineStyle];
    for (const f of all) expect(AREAS.some((a) => f.startsWith(a)) || ["App.tsx", "Switch.tsx", "types.ts"].includes(f)).toBe(true);
  });
});

describe("the checkers themselves", () => {
  it("badButtons flags a plain button and accepts kit classes", () => {
    expect(badButtons("<button onClick={f}>x</button>")).toHaveLength(1);
    expect(badButtons('<button className="fancy">x</button>')).toHaveLength(1);
    expect(badButtons('<button type="button" className="secondary-button">x</button>')).toHaveLength(0);
    expect(badButtons('<button className={`primary-button ${a > b ? "x" : ""}`} onClick={() => go(a > 1)}>x</button>')).toHaveLength(0);
    expect(badButtons('<button\n  className="ui-quiet"\n>x</button>')).toHaveLength(0);
    expect(badButtons('// <button>\nconst a = 1;')).toHaveLength(0);
  });

  it("dashHits ignores comments and finds strings and JSX text", () => {
    expect(dashHits("// a \u2014 b\nconst a = 1;")).toHaveLength(0);
    expect(dashHits("/* a \u2013 b */ const a = 1;")).toHaveLength(0);
    expect(dashHits('const a = "x \u2014 y";')).toHaveLength(1);
    expect(dashHits("<p>2\u20138</p>")).toHaveLength(1);
    expect(dashHits("<p>Don't // stop \u2014 now</p>")).toHaveLength(1);
  });

  it("hasInlineStyle sees style={{ but not comments", () => {
    expect(hasInlineStyle("<div style={{ color: 'red' }} />")).toBe(true);
    expect(hasInlineStyle("// style={{ a }}\n<div />")).toBe(false);
  });

  it("bareElementSelectors finds parent-scoped bare elements only", () => {
    expect(bareElementSelectors(".a button { x: y }")).toEqual([".a button"]);
    expect(bareElementSelectors(".a > h2, .b { x: y }")).toEqual([".a > h2"]);
    expect(bareElementSelectors(".a select:focus { x: y }")).toHaveLength(1);
    expect(bareElementSelectors(".a * { x: y }")).toHaveLength(1);
    expect(bareElementSelectors(".a .b, button.c, .p-x, .a .input-label { x: y }")).toEqual([]);
    expect(bareElementSelectors("/* .a button { } */ @media (x) { .a .b { y: z } }")).toEqual([]);
  });
});
