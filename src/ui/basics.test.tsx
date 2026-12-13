import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Disclosure, ErrorBox, Notice } from "./index";

describe("ErrorBox", () => {
  it("is an alert with one sentence and closed details", () => {
    const { container } = render(<ErrorBox message="Nope." details="HTTP 500: boom" />);
    expect(screen.getByRole("alert").className).toContain("error-box");
    expect(screen.getByText("Nope.")).toBeTruthy();
    const d = container.querySelector("details")!;
    expect(d.open).toBe(false);
    expect(d.textContent).toContain("HTTP 500: boom");
  });
  it("has no details area without details", () => {
    const { container } = render(<ErrorBox message="Nope." />);
    expect(container.querySelector("details")).toBeNull();
  });
});

describe("Notice", () => {
  it("shows the text and a closed Why? only when given more", () => {
    const { container, rerender } = render(<Notice>Careful.</Notice>);
    expect(container.querySelector(".ui-notice")).toBeTruthy();
    expect(container.querySelector("details")).toBeNull();
    rerender(<Notice more="Long reason.">Careful.</Notice>);
    expect(screen.getByText("Why?")).toBeTruthy();
    expect((container.querySelector("details") as HTMLDetailsElement).open).toBe(false);
  });
});

describe("Disclosure", () => {
  it("is closed by default and open on request", () => {
    const { container, rerender } = render(<Disclosure summary="More">Body</Disclosure>);
    const d = () => container.querySelector("details.ui-disclosure") as HTMLDetailsElement;
    expect(d().open).toBe(false);
    rerender(<Disclosure summary="More" open>Body</Disclosure>);
    expect(d().open).toBe(true);
  });
});
