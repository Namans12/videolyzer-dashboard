import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Welcome } from "./Welcome";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Welcome", () => {
  it("shows the exact title, line and three cards", () => {
    render(<Welcome onStart={() => {}} onOpen={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Which version should I keep?" })).toBeTruthy();
    expect(screen.getByText("Compare versions of one movie and keep the best one for your TV, laptop or tablet.")).toBeTruthy();
    for (const t of ["Files or magnet links", "Made for your devices", "A clear answer"]) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText("Paste links or pick files. Up to 8 versions.")).toBeTruthy();
    expect(screen.getByText("Sony Bravia 8 II first, then laptop and tablet.")).toBeTruthy();
    expect(screen.getByText("Keep this one, and why, in one line.")).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("aria-labelledby")).toBe("welcome-title");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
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
