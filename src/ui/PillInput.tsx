import { useEffect, useRef, useState, type ReactNode } from "react";

export interface PillInputProps {
  id: string;
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  max: number;
  /** Finds the items inside pasted or typed text (for example every magnet link). */
  extract: (text: string) => string[];
  /** The short text shown on a pill. The full item is the pill's title. */
  itemLabel: (item: string, index: number) => string;
  placeholder: string;
  emptyPlaceholder: string;
  fullPlaceholder: string;
  renderIcon?: (item: string, index: number) => ReactNode;
  disabled?: boolean;
  /** Called with how many new items did not fit (more than `max`). */
  onOverflow?: (count: number) => void;
  /** Backspace in the empty box removes the last pill (default true). */
  backspaceRemoves?: boolean;
  /** One short hint when pasted or entered text holds nothing this box recognises. */
  notRecognisedText?: string;
  /** One short hint when everything pasted or entered was already in the list. */
  duplicateText?: string;
}

export function PillInput({
  id, label, items, onChange, max, extract, itemLabel,
  placeholder, emptyPlaceholder, fullPlaceholder, renderIcon, disabled, onOverflow, backspaceRemoves = true,
  notRecognisedText = "That was not recognised.", duplicateText = "Already added.",
}: PillInputProps) {
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const full = items.length >= max;
  const box = useRef<HTMLDivElement>(null);
  const focused = useRef(false);

  // When the list fills up the box is disabled; keep the keyboard focus on something that still works.
  const wasFull = useRef(full);
  useEffect(() => {
    const filledNow = full && !wasFull.current;
    wasFull.current = full;
    if (!filledNow || !focused.current) return;
    focused.current = false;
    const target = box.current?.querySelector<HTMLElement>(".ui-quiet:not(:disabled)")
      ?? Array.from(box.current?.querySelectorAll<HTMLElement>(".pill-remove:not(:disabled)") ?? []).pop();
    target?.focus();
  }, [full]);

  /** Adds what `extract` finds. Returns true when at least one new pill appeared; otherwise says why in a short hint. */
  const addFrom = (source: string): boolean => {
    const incoming = extract(source);
    if (!incoming.length) { setHint(notRecognisedText); return false; }
    const seen = new Set(items);
    const merged = [...items];
    let dropped = 0;
    for (const it of incoming) {
      if (seen.has(it)) continue;
      seen.add(it);
      if (merged.length >= max) dropped += 1;
      else merged.push(it);
    }
    const added = merged.length !== items.length;
    setHint(added || dropped > 0 ? "" : duplicateText);
    if (added) onChange(merged);
    if (dropped > 0) onOverflow?.(dropped);
    return added;
  };

  const removeAt = (i: number) => onChange(items.filter((_, idx) => idx !== i));

  return (
    <div>
      <label className="input-label" htmlFor={id}>
        {label}
        {items.length > 0 && <span className="pill-count">{items.length} added</span>}
      </label>
      <div className="magnet-chip-container" ref={box}>
        {items.length > 0 && (
          <div className="magnet-chip-list">
            {items.map((item, i) => {
              const name = itemLabel(item, i);
              return (
                <span key={`${i}-${item.slice(-20)}`} className="pill" title={item}>
                  {renderIcon?.(item, i)}
                  <span className="pill-label">{name}</span>
                  <button
                    type="button"
                    className="pill-remove"
                    aria-label={`Remove ${name}`}
                    disabled={disabled}
                    onClick={() => removeAt(i)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
            {items.length > 1 && (
              <button type="button" className="ui-quiet" disabled={disabled} onClick={() => onChange([])}>
                Clear all
              </button>
            )}
          </div>
        )}
        <input
          id={id}
          className="magnet-chip-input"
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder={items.length === 0 ? emptyPlaceholder : full ? fullPlaceholder : placeholder}
          value={text}
          disabled={disabled || full}
          onFocus={() => { focused.current = true; }}
          onBlur={() => { focused.current = false; }}
          onChange={(e) => {
            const v = e.target.value;
            const fromPaste = (e.nativeEvent as InputEvent).inputType === "insertFromPaste";
            if (!fromPaste) setHint("");
            // Typing never adds a pill (half a link would become a junk one). A paste that this browser reports only
            // here arrives as a big jump in one change.
            const pasted = v.length - text.length > 1 && extract(v).length > 0;
            if (pasted) {
              addFrom(v);
              setText("");
            } else {
              setText(v);
            }
          }}
          onPaste={(e) => {
            // Safety net: some browsers fire paste before onChange sees the new value.
            const pasted = e.clipboardData?.getData("text") ?? "";
            if (pasted.trim() === "") return;
            if (extract(pasted).length > 0) {
              e.preventDefault();
              addFrom(pasted);
              setText("");
            } else {
              setHint(notRecognisedText);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) {
              e.preventDefault();
              if (addFrom(text) || extract(text).length > 0) setText("");
            } else if (backspaceRemoves && e.key === "Backspace" && text === "" && items.length > 0) {
              e.preventDefault();
              removeAt(items.length - 1);
            }
          }}
        />
      </div>
      {hint !== "" && <p role="status" className="pill-hint">{hint}</p>}
    </div>
  );
}
