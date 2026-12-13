import { useEffect, useRef, useState } from "react";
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

function IconFiles() {
  return (
    <svg className="welcome-card-icon" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
      <rect x="4" y="7" width="15" height="19" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M14 12h9a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
      <path d="M9 14h6M9 18h6M9 22h3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconDevices() {
  return (
    <svg className="welcome-card-icon" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
      <rect x="3" y="5" width="20" height="14" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9 23h8M13 19v4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="21" y="13" width="8" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" opacity="0.7" />
    </svg>
  );
}

function IconAnswer() {
  return (
    <svg className="welcome-card-icon" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.5 16.5l4 4 7-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HeroMark() {
  return (
    <svg className="welcome-mark" viewBox="0 0 120 84" width="120" height="84" aria-hidden="true" focusable="false">
      <g className="welcome-mark-back">
        <rect x="10" y="14" width="64" height="48" rx="10" className="welcome-mark-frame welcome-mark-frame-back" />
      </g>
      <g className="welcome-mark-front">
        <rect x="46" y="22" width="64" height="48" rx="10" className="welcome-mark-frame welcome-mark-frame-front" />
        <path d="M66 47l9 9 16-18" className="welcome-mark-tick" pathLength={1} />
      </g>
    </svg>
  );
}

export function Welcome({ onStart, onOpen }: Props) {
  const [leaving, setLeaving] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    startRef.current?.focus();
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
    <main className={`welcome${leaving ? " welcome-leaving" : ""}`} aria-labelledby="welcome-title">
      <div className="welcome-bg" aria-hidden="true">
        <span className="welcome-blob welcome-blob-a" />
        <span className="welcome-blob welcome-blob-b" />
        <span className="welcome-blob welcome-blob-c" />
        <span className="welcome-beam" />
        <span className="welcome-film welcome-film-top" />
        <span className="welcome-film welcome-film-bottom" />
      </div>

      <div className="welcome-inner">
        <div className="welcome-mark-wrap welcome-rise welcome-d0">
          <HeroMark />
        </div>
        <h1 id="welcome-title" className="welcome-title welcome-rise welcome-d1">Which version should I keep?</h1>
        <p className="welcome-lead welcome-rise welcome-d2">
          Compare versions of one movie and keep the best one for your TV, laptop or tablet.
        </p>
        <div className="welcome-rise welcome-d3">
          <button ref={startRef} type="button" className="primary-button welcome-start" onClick={start}>
            Start comparing
          </button>
        </div>

        <ul className="welcome-cards">
          <li className="welcome-card welcome-rise welcome-d4">
            <IconFiles />
            <h2 className="welcome-card-title">Files or magnet links</h2>
            <p className="welcome-card-text">Paste links or pick files. Up to 8 versions.</p>
          </li>
          <li className="welcome-card welcome-rise welcome-d5">
            <IconDevices />
            <h2 className="welcome-card-title">Made for your devices</h2>
            <p className="welcome-card-text">Sony Bravia 8 II first, then laptop and tablet.</p>
          </li>
          <li className="welcome-card welcome-rise welcome-d6">
            <IconAnswer />
            <h2 className="welcome-card-title">A clear answer</h2>
            <p className="welcome-card-text">Keep this one, and why, in one line.</p>
          </li>
        </ul>

        <div className="welcome-links welcome-rise welcome-d7">
          <button type="button" className="ui-quiet" onClick={() => onOpen("calibration")}>Calibrate my TV</button>
          <button type="button" className="ui-quiet" onClick={() => onOpen("advanced")}>Advanced</button>
        </div>
      </div>
    </main>
  );
}

export default Welcome;
