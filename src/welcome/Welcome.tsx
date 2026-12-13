import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./welcome.css";

type Props = {
  onStart: () => void;
  onOpen: (tab: "calibration" | "advanced") => void;
};

const EXIT_MS = 350;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Wordmark() {
  return (
    <div className="welcome-brand">
      <svg className="welcome-logo" viewBox="0 0 96 96" aria-hidden="true">
        <defs>
          <linearGradient id="welcome-mark-blue" x1="0" y1="0" x2=".45" y2="1">
            <stop stopColor="color-mix(in srgb, var(--accent-bright) 70%, var(--section-light))" />
            <stop offset="1" stopColor="var(--accent)" />
          </linearGradient>
          <linearGradient id="welcome-mark-warm" x1="0" y1="0" x2=".45" y2="1">
            <stop stopColor="var(--severity-warn)" />
            <stop offset="1" stopColor="var(--severity-error)" />
          </linearGradient>
        </defs>
        <path fill="url(#welcome-mark-blue)" d="M6 49V33Q6 16 23 16H55V5Q55 0 60 4L91 26Q96 29.64 91 31.24L57.39 42 42 32.4Q38 30 38 35V48.2L10 57.16Q6 58.44 6 54.44Z" />
        <path fill="url(#welcome-mark-warm)" d="M90 47V63Q90 80 73 80H41V91Q41 96 36 92L5 70Q0 66.36 5 64.76L37 54.52Q38 54.2 38 55.2V61Q38 66 42 63.6L68 48L64.2 45.8L86 38.84Q90 37.56 90 47Z" />
      </svg>
      <span className="welcome-name">Videolyzer</span>
      <span className="welcome-descriptor"> - Video Comparizer</span>
    </div>
  );
}

// Each print uses the same scene so the difference in colour stays easy to see.
const prints = ["A", "B", "C", "D", "E", "F"] as const;
type Print = typeof prints[number];

function Landscape() {
  return (
    <g id="welcome-landscape">
      <rect width="320" height="180" fill="var(--welcome-sky)" />
      <circle cx="211" cy="73" r="102" fill="var(--welcome-halo)" />
      <circle cx="211" cy="73" r="23" fill="var(--welcome-sun)" />
      <path fill="var(--welcome-sun)" opacity=".52" d="m0 49 37-4 18 2 44-1-31 3-42-1Zm119 18 34-4 39 2-42 2Zm76 13 45-4 45 3-53 1Zm35-39 52-6 38 1v2Z" />
      <g fill="var(--section-light)" opacity=".8">
        <path d="m58 21 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm104 9 .7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7Z" />
        <path stroke="var(--section-light)" strokeWidth="1.4" strokeLinecap="round" strokeDasharray=".1 14 .1 38 .1 54 .1 20 .1 45" d="M5 15 317 24M31 37 266 9M93 42l146 3" />
      </g>
      <path fill="var(--welcome-far)" d="m0 72 31-15 17 9 13-3 41 20 17-5 11 4 21-11 18 16 9-3 17 9 24-12 9 2 19-15 13 3 30-22 30 12v63H0Z" />
      <path fill="var(--welcome-rock)" d="M0 81 14 70l15 7 9-8 14 5 24-21 8-1 20-20 10 11 8 1 16 19 7 1 23 24 6-1 36 25 31-11 23-22 6 1 23-23 27 22v49H0Z" />
      <path fill="var(--welcome-snow)" d="m52 74 24-21 8-1 20-20 10 11 8 1 16 19 7 1 23 24-29-19-9-1-12-15-5-1-9-16-2 12-10 15 3-12-14 15 5-11-8 3Zm212 5 6 1 23-23 12 10-12-6-7 14 1-7-10 12-6 3-8 8Z" />
      <path fill="var(--welcome-shadow)" opacity=".75" d="m104 36 10 16 4 1 14 20 25 17-22-10-12-11 7 15-19-20 4 14-13-18 5-5Zm-46 46 22-20-6 12 8-4-21 22Zm235-21 27 22v22l-20-24 1 11-11-12Z" />
      <path fill="var(--welcome-ridge)" d="m0 58 18 7 30 23 12-1 14 8 22-6 25 9 15-2 44 15 37 3 33-15 17-3 53-25v58H0Z" />
      <path fill="var(--welcome-shadow)" d="M0 86q21 0 51 16l51 5 23 6 25 3 26 5 45-2 48-15 51-17v49H0Z" />
      <path fill="var(--welcome-lake)" d="M0 122h320v58H0z" />
      <path fill="var(--welcome-sun)" opacity=".78" d="M188 123h47l-26 2Zm6 5h30l-14 1Zm-15 5 58-1-14 2Zm15 6 36-1-18 3Zm-41 7 78-1-21 2Zm40 6 40 1-55 2Zm-42-23h-37l20 1Zm97 5h36l-30 1Z" />
      <path fill="var(--welcome-ink)" d="M0 93q28 7 62 22l62 9-48 3-76-1Zm320 12-64 17-28 2 92 3Zm0 22-30 14-38 7-27 18-17 14h112ZM0 135l20 1 31 10 23-1 22 5 31-2 19-4 17 1 7 4-16 6-4 10-18 5-3 10H0Z" />
      <g fill="var(--welcome-ink)">
        {[0, 7, 18, 28, 37, 49, 61, 72, 83, 96, 251, 268, 277, 286, 296, 306, 318].map((x, i) => (
          <use key={x} href="#welcome-pine" transform={`translate(${x} ${x < 100 ? 123 : 124}) scale(${(1 - Math.min(x, 320 - x) / 108) * (0.42 + (i % 3) * 0.19)})`} />
        ))}
        <use href="#welcome-pine" transform="translate(12 154) scale(1.25)" />
        <use href="#welcome-pine" transform="translate(41 159) scale(.89)" />
        <use href="#welcome-pine" transform="translate(64 161) scale(.55)" />
        <use href="#welcome-pine" transform="translate(282 163) scale(.69)" />
        <use href="#welcome-pine" transform="translate(308 160) scale(1.3)" />
        <circle cx="145" cy="120" r="2.6" />
        <path d="M141 125q2-4 7-2l2 10-2 1-1-5 1 16h-2l-2-10-2 11h-2l1-13-2-1v-6Z" />
      </g>
    </g>
  );
}

function Grade({ name }: { name: Print }) {
  return (
    <g className={`welcome-${name}`}>
      <linearGradient id={`welcome-${name}-sky`} x2="0" y2="1">
        <stop stopColor="var(--welcome-zenith)" />
        <stop offset=".33" stopColor="var(--welcome-mid)" />
        <stop offset=".61" stopColor="var(--welcome-snow)" />
      </linearGradient>
      <radialGradient id={`welcome-${name}-halo`}>
        <stop stopColor="var(--welcome-sun)" />
        <stop offset="1" stopColor="var(--welcome-sun)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`welcome-${name}-lake`} x2="0" y2="1">
        <stop stopColor="var(--welcome-snow)" />
        <stop offset="1" stopColor="var(--welcome-rock)" />
      </linearGradient>
    </g>
  );
}

function Frame({ name }: { name: Print }) {
  return (
    <g className={`welcome-frame welcome-${name}`}>
      <g transform="translate(-160 -90)">
        <use href="#welcome-landscape" clipPath="url(#welcome-crop)" />
        <rect x="12" y="12" width="28" height="25" rx="6" fill="var(--welcome-ink)" opacity=".8" />
        <text x="26" y="30" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--section-light)">{name}</text>
      </g>
    </g>
  );
}

function Filmstrip() {
  return (
    <svg className="welcome-film" viewBox="-960 -88 1920 408" aria-hidden="true" focusable="false">
      <defs>
        {prints.map(name => <Grade key={name} name={name} />)}
        <path id="welcome-pine" d="M0-84 6-61 3-62 10-45 6-47 15-29 9-32 20-10 2-13 2 0h-4v-13l-18 3 11-22-6 3 9-18-4 2 7-17-3 1Z" />
        <Landscape />
        <clipPath id="welcome-crop"><rect width="320" height="180" rx="5" /></clipPath>
        <linearGradient id="welcome-stock" x2="0" y2="1">
          <stop stopColor="var(--welcome-rim)" />
          <stop offset=".4" stopColor="var(--welcome-ink)" />
          <stop offset="1" stopColor="var(--welcome-rim)" />
        </linearGradient>
        <path id="welcome-edge" d="M-960 18C-704 138-585 0-338 0H338C585 0 704-138 960-18" />
        <clipPath id="welcome-print">
          <path d="M-960 44C-704 164-585 26-338 26H338C585 26 704-112 960 8v180C704 68 585 206 338 206H-338C-585 206-704 344-960 224Z" />
        </clipPath>
      </defs>

      <path fill="url(#welcome-stock)" d="M-960 18C-704 138-585 0-338 0H338C585 0 704-138 960-18v232C704 94 585 232 338 232H-338C-585 232-704 370-960 250Z" />
      <g fill="none">
        <use href="#welcome-edge" stroke="var(--welcome-metal)" strokeWidth="1.5" />
        <use href="#welcome-edge" y="232" stroke="var(--welcome-metal)" strokeWidth="1.5" />
        <g className="welcome-sprockets" stroke="var(--welcome-holes)" strokeWidth="10" strokeDasharray="15 11">
          <use href="#welcome-edge" y="13" />
          <use href="#welcome-edge" y="219" />
        </g>
      </g>
      <g clipPath="url(#welcome-print)">
        {prints.map(name => <Frame key={name} name={name} />)}
      </g>
      <g transform="translate(0 116)">
        <circle r="32" fill="var(--welcome-ink)" stroke="var(--welcome-metal)" strokeWidth="1.5" />
        <path d="M-13-6h26l-7-7M13 6h-26l7 7" fill="none" stroke="var(--section-light)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function Reel() {
  const [paused, setPaused] = useState(false);
  const label = paused ? "Play filmstrip" : "Pause filmstrip";
  return (
    <div className={`welcome-art${paused ? " welcome-paused" : ""}`}>
      <Filmstrip />
      <button type="button" className="ui-quiet welcome-reel-control" aria-label={label}
              title={label} onClick={() => setPaused(!paused)}>
        <svg className="welcome-playback" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={paused ? "M6 3.5v17L21 12Z" : "M5 4h5v16H5Zm9 0h5v16h-5Z"} />
        </svg>
      </button>
    </div>
  );
}

export function Welcome({ onStart, onOpen }: Props) {
  const [leaving, setLeaving] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [nav, setNav] = useState<Element | null>(null);
  const locateNav = useCallback((node: HTMLElement | null) => {
    setNav(node?.closest(".welcome-shell")?.querySelector(".top-nav .nav-links") ?? null);
  }, []);

  useEffect(() => {
    startRef.current?.focus({ preventScroll: true });
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function start() {
    if (leaving) return;
    if (prefersReducedMotion()) {
      onStart();
      return;
    }
    setLeaving(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      onStart();
    }, EXIT_MS);
  }

  return (
    <main ref={locateNav} className={`welcome${leaving ? " welcome-leaving" : ""}`} aria-labelledby="welcome-title">
      {nav && createPortal(<Wordmark />, nav)}
      <div className="welcome-inner">
        <Reel />
        <h1 id="welcome-title" className="welcome-title">Which version should I <em className="welcome-emphasis">keep?</em></h1>
        <p className="welcome-lead">
          Compare up to 8 files or magnet links to find the best version of a movie for your TV, laptop or tablet.
        </p>
        <button ref={startRef} type="button" className="primary-button welcome-start" onClick={start}>
          <span className="welcome-start-label">Start comparing</span>
          <span className="welcome-pass welcome-pass-a" aria-hidden="true">
            <svg className="welcome-arrow" viewBox="0 0 40 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 12h35m-9-9 9 9-9 9" />
            </svg>
          </span>
          <span className="welcome-pass welcome-pass-b" aria-hidden="true">
            <svg className="welcome-arrow" viewBox="0 0 40 24" fill="currentColor">
              <path d="M1 9.6h27L23.5 5l3.6-3.8L39 12 27.1 22.8 23.5 19l4.5-4.6H1Z" />
            </svg>
          </span>
        </button>
        <div className="welcome-links">
          <button type="button" className="ui-quiet welcome-link" onClick={() => onOpen("calibration")}>
            <svg className="welcome-icon" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="2" y="4" width="20" height="14" rx="2.5" />
              <path d="M8 21h8" />
            </svg>
            Calibrate my TV
          </button>
          <button type="button" className="ui-quiet welcome-link" onClick={() => onOpen("advanced")}>
            <svg className="welcome-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 7h3m5 0h10M3 17h10m5 0h3" />
              <circle cx="8.5" cy="7" r="2.5" /><circle cx="15.5" cy="17" r="2.5" />
            </svg>
            Advanced
          </button>
        </div>
      </div>
    </main>
  );
}

export default Welcome;
