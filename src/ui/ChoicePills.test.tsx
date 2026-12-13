import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChoicePills } from "./ChoicePills";

function Harness() {
  const [v, setV] = useState<"files" | "magnets" | "x">("files");
  return (
    <ChoicePills
      name="src" legend="What to compare" value={v} onChange={setV}
      options={[
        { value: "files", label: "Downloaded files" },
        { value: "magnets", label: "Magnet links", hint: "Quick only" },
        { value: "x", label: "Off", disabled: true },
      ]}
    />
  );
}

describe("ChoicePills", () => {
  it("is a labelled radio group with real radios", () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup", { name: "What to compare" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect((screen.getByRole("radio", { name: /Downloaded files/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Quick only")).toBeTruthy();
  });

  it("changing the choice calls onChange and moves the checked pill", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /Magnet links/ }));
    expect((screen.getByRole("radio", { name: /Magnet links/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: /Downloaded files/ }) as HTMLInputElement).checked).toBe(false);
  });

  it("a disabled option cannot be picked", () => {
    render(<Harness />);
    expect((screen.getByRole("radio", { name: "Off" }) as HTMLInputElement).disabled).toBe(true);
  });
});
