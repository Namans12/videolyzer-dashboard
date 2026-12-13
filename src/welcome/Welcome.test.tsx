import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Welcome } from "./Welcome";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Welcome", () => {
  it("introduces the comparison with one heading and one primary action", () => {
    const { container } = render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Which version should I keep?" })).toBeTruthy();
    expect(screen.getByText("Compare up to 8 files or magnet links to find the best version of a movie for your TV, laptop or tablet.")).toBeTruthy();
    expect(container.querySelectorAll(".primary-button")).toHaveLength(1);
    expect(screen.getByRole("main").getAttribute("aria-labelledby")).toBe("welcome-title");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("puts the wordmark in the welcome nav and leaves the switch in place", () => {
    render(
      <div className="welcome-shell">
        <nav className="top-nav"><div className="nav-links" /><span>Theme switch</span></nav>
        <Welcome onStart={() => {}} onOpen={() => {}} />
      </div>,
    );
    expect(screen.getByRole("navigation")).toHaveTextContent("Videolyzer - Video ComparizerTheme switch");
  });

  it("prints A through F in order and pauses without navigating", () => {
    const onStart = vi.fn();
    const { container } = render(<Welcome onStart={onStart} onOpen={() => {}} />);
    const prints = container.querySelectorAll(".welcome-frame");
    expect(Array.from(prints, frame => frame.textContent)).toEqual(["A", "B", "C", "D", "E", "F"]);
    fireEvent.click(screen.getByRole("button", { name: "Pause filmstrip" }));
    expect(container.querySelector(".welcome-art")).toHaveClass("welcome-paused");
    fireEvent.click(screen.getByRole("button", { name: "Play filmstrip" }));
    expect(container.querySelector(".welcome-art")).not.toHaveClass("welcome-paused");
    expect(onStart).not.toHaveBeenCalled();
  });

  it("uses the swap mark itself as the pause control, with no icon drawn over it", () => {
    const { container } = render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    const control = within(container.querySelector(".welcome-art") as HTMLElement).getByRole("button", { name: "Pause filmstrip" });
    expect(control.childElementCount).toBe(0);
    expect(control).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: /animation/ })).toBeNull();
  });

  it("shows no footer on the welcome page in the dev build", () => {
    render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });

  it("keeps both halves of the animated arrow out of the button name", () => {
    render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    const start = screen.getByRole("button", { name: "Start comparing" });
    expect(start.querySelectorAll(".welcome-pass[aria-hidden=true] .welcome-arrow")).toHaveLength(2);
  });

  it("opens Compare immediately when motion is reduced", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
    const onStart = vi.fn();
    render(<Welcome onStart={onStart} onOpen={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Start comparing" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("calls onStart once, after the exit transition", () => {
    const onStart = vi.fn();
    render(<Welcome onStart={onStart} onOpen={() => {}} />);
    const btn = screen.getByRole("button", { name: "Start comparing" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onStart).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(400); });
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("opens calibration and advanced from the quiet links", () => {
    const onOpen = vi.fn();
    render(<Welcome onStart={() => {}} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Calibrate my TV" }));
    fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
    expect(onOpen).toHaveBeenNthCalledWith(1, "calibration");
    expect(onOpen).toHaveBeenNthCalledWith(2, "advanced");
  });

  it("focuses the start button on mount", () => {
    render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start comparing" }));
  });

  it("has no long dashes in the text", () => {
    const { container } = render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    expect(container.textContent ?? "").not.toMatch(/[—–]/);
  });
});
