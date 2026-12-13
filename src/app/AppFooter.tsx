import type { ReactNode } from "react";
import { AppConnection } from "./AppControls";
import "../compare/compare.css";

/** The slim bar at the bottom of every screen: the app status on the right, an optional control on the left. */
export function AppFooter({ left = null, enabled = import.meta.env.PROD }: { left?: ReactNode; enabled?: boolean }) {
  if (!enabled && !left) return null;
  return (
    <footer className="app-footer">
      <div className="app-footer-left">{left}</div>
      <AppConnection enabled={enabled} />
    </footer>
  );
}
