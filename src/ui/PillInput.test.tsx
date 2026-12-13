import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PillInput } from "./PillInput";
import type { PillInputProps } from "./PillInput";

const extract = (t: string) => t.split(/\s+/).filter((s) => s.startsWith("m:"));

function Harness({ start = [], max = 3, extra = {} }: { start?: string[]; max?: number; extra?: Partial<PillInputProps> }) {
  const [items, setItems] = useState<string[]>(start);
  return (
    <PillInput
      id="p" label="Add things" items={items} onChange={setItems} max={max} extract={extract}
      itemLabel={(_, i) => `Thing ${i + 1}`}
      emptyPlaceholder="empty" placeholder="more" fullPlaceholder="full"
      renderIcon={() => <i data-testid="icon" />}
      {...extra}
    />
  );
}
const box = () => screen.getByLabelText(/Add things/) as HTMLInputElement;

describe("PillInput", () => {
  it("turns a paste of many items into pills and ignores duplicates", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "m:a m:b m:a" } });
    expect(screen.getByText("Thing 1")).toBeTruthy();
    expect(screen.getByText("Thing 2")).toBeTruthy();
    expect(screen.queryByText("Thing 3")).toBeNull();
    expect(screen.getByText("2 added")).toBeTruthy();
    expect(screen.getAllByTestId("icon")).toHaveLength(2);
    expect(screen.getByText("Thing 1").parentElement?.getAttribute("title")).toBe("m:a");
    expect(box().value).toBe("");
  });

  it("never goes over max and then disables the box", () => {
    render(<Harness max={2} />);
    fireEvent.change(box(), { target: { value: "m:a m:b m:c" } });
    expect(screen.queryByText("Thing 3")).toBeNull();
    expect(box().disabled).toBe(true);
    expect(box().placeholder).toBe("full");
  });

  it("Enter adds typed text, plain text stays in the box", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "hello" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(screen.queryByText("Thing 1")).toBeNull();
    expect(box().value).toBe("hello");
    fireEvent.change(box(), { target: { value: "xm:z" } });
    expect(box().value).toBe("xm:z");
    // typing a link by hand never makes a pill by itself; Enter does
    fireEvent.change(box(), { target: { value: "m:z" } });
    expect(screen.queryByText("Thing 1")).toBeNull();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(screen.getByText("Thing 1")).toBeTruthy();
    expect(box().value).toBe("");
  });

  it("says why when Enter or a paste adds nothing", () => {
    render(<Harness start={["m:a"]} />);
    fireEvent.change(box(), { target: { value: "hello" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("That was not recognised.");
    fireEvent.change(box(), { target: { value: "m:a" } });
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Already added.");
    expect(box().value).toBe("");
    fireEvent.paste(box(), { clipboardData: { getData: () => "just words" } });
    expect(screen.getByRole("status")).toHaveTextContent("That was not recognised.");
  });

  it("removes one pill with its X button", () => {
    render(<Harness start={["m:a", "m:b"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Thing 1" }));
    expect(screen.getAllByText(/Thing/)).toHaveLength(1);
    expect(screen.queryByText("Clear all")).toBeNull();
  });

  it("Clear all appears with more than one pill and empties the list", () => {
    render(<Harness start={["m:a", "m:b"]} />);
    fireEvent.click(screen.getByText("Clear all"));
    expect(screen.queryByText(/Thing/)).toBeNull();
    expect(box().placeholder).toBe("empty");
  });

  it("Backspace on an empty box removes the last pill", () => {
    render(<Harness start={["m:a", "m:b"]} />);
    fireEvent.keyDown(box(), { key: "Backspace" });
    expect(screen.getAllByText(/Thing/)).toHaveLength(1);
    expect(box().placeholder).toBe("more");
  });

  it("the paste handler absorbs clipboard text", () => {
    render(<Harness />);
    fireEvent.paste(box(), { clipboardData: { getData: () => "m:a m:b" } });
    expect(screen.getByText("2 added")).toBeTruthy();
  });

  it("reports how many pasted items did not fit", () => {
    const seen: number[] = [];
    render(<Harness max={2} extra={{ onOverflow: (n) => seen.push(n) }} />);
    fireEvent.change(box(), { target: { value: "m:a m:b m:c m:d m:e" } });
    expect(screen.getAllByText(/Thing/)).toHaveLength(2);
    expect(seen).toEqual([3]);
  });

  it("does not report an overflow when everything fits or the extra items are repeats", () => {
    const seen: number[] = [];
    render(<Harness max={3} extra={{ onOverflow: (n) => seen.push(n) }} />);
    fireEvent.change(box(), { target: { value: "m:a m:b m:a" } });
    expect(seen).toEqual([]);
  });

  it("keeps Backspace from removing a pill when backspaceRemoves is false", () => {
    render(<Harness start={["m:a", "m:b"]} extra={{ backspaceRemoves: false }} />);
    fireEvent.keyDown(box(), { key: "Backspace" });
    expect(screen.getAllByText(/Thing/)).toHaveLength(2);
  });

  it("moves the keyboard focus to Clear all when the list fills up", () => {
    render(<Harness max={2} />);
    box().focus();
    fireEvent.change(box(), { target: { value: "m:a m:b" } });
    expect(box().disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Clear all" })).toHaveFocus();
  });

  it("does not steal the focus when it was elsewhere", () => {
    render(<><button type="button">other</button><Harness max={2} /></>);
    screen.getByRole("button", { name: "other" }).focus();
    fireEvent.change(box(), { target: { value: "m:a m:b" } });
    expect(screen.getByRole("button", { name: "other" })).toHaveFocus();
  });
});
